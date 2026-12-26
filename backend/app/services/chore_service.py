import logging
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Union
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chore, ChoreAssignment, ChoreLog, Household, Member
from app.schemas import (
    ChoreAssignmentOut,
    ChoreCreate,
    ChoreLogCreate,
    ChoreLogOut,
    ChoreOut,
    ChoreSwapRequest,
    ChoreUpdate,
)
from app.websocket import ws_manager

logger = logging.getLogger(__name__)


class ChoreNotFoundError(Exception):
    pass


class ChoreValidationError(Exception):
    pass


class ChorePermissionError(Exception):
    pass


def get_current_week_start(d: Optional[date] = None, tz_name: Optional[str] = None) -> date:
    if d is None:
        if tz_name:
            try:
                tz = ZoneInfo(tz_name)
            except (ZoneInfoNotFoundError, KeyError, ValueError):
                logger.warning("Invalid household timezone '%s'; falling back to UTC", tz_name)
                tz = timezone.utc
            d = datetime.now(tz).date()
        else:
            d = datetime.now(timezone.utc).date()
    # Sunday is week start date: Sunday is weekday 6, Monday is 0
    days_since_sunday = (d.weekday() + 1) % 7
    return d - timedelta(days=days_since_sunday)


EPOCH_DATE = date(2026, 1, 4)


def partition_chores_lpt(
    active_chores: list[Chore],
    active_members: list[Member],
    week_start_date: date,
) -> dict[uuid.UUID, uuid.UUID]:
    N = len(active_members)
    if N == 0:
        return {}

    sorted_chores = sorted(
        active_chores,
        key=lambda c: (-c.effort_weight, c.created_at, c.id),
    )

    buckets: list[list[Chore]] = [[] for _ in range(N)]
    bucket_weights = [0 for _ in range(N)]

    for chore in sorted_chores:
        b = min(range(N), key=lambda idx: (bucket_weights[idx], idx))
        buckets[b].append(chore)
        bucket_weights[b] += chore.effort_weight

    week_index = (week_start_date - EPOCH_DATE).days // 7
    chore_to_member: dict[uuid.UUID, uuid.UUID] = {}

    for b in range(N):
        assignee = active_members[(b - week_index) % N]
        for chore in buckets[b]:
            chore_to_member[chore.id] = assignee.id

    return chore_to_member


async def _resolve_household(db: AsyncSession, household: Union[Household, uuid.UUID]) -> Household:
    if isinstance(household, Household):
        return household
    hh = await db.get(Household, household)
    if not hh:
        raise ChoreNotFoundError("Household not found")
    return hh


async def get_or_generate_weekly_assignments(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: date,
) -> list[ChoreAssignment]:
    household = await db.get(Household, household_id)
    is_rotation_active = household.chore_rotation_active if household else False

    chore_stmt = (
        select(Chore)
        .where(Chore.household_id == household_id, Chore.is_active == True)
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    chore_res = await db.execute(chore_stmt)
    active_chores = list(chore_res.scalars().all())

    member_stmt = (
        select(Member)
        .where(Member.household_id == household_id)
        .order_by(Member.created_at.asc(), Member.id.asc())
    )
    member_res = await db.execute(member_stmt)
    all_members = list(member_res.scalars().all())
    active_members = [m for m in all_members if m.status == "active"]
    N = len(active_members)

    existing_stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
    )
    existing_res = await db.execute(existing_stmt)
    existing_assignments = list(existing_res.scalars().all())
    assigned_chore_ids = {a.chore_id for a in existing_assignments}

    created_any = False
    newly_assigned: list[tuple[uuid.UUID, str]] = []

    if not is_rotation_active or N == 0:
        for chore in active_chores:
            if chore.id not in assigned_chore_ids:
                new_assignment = ChoreAssignment(
                    chore_id=chore.id,
                    member_id=None,
                    week_start_date=week_start_date,
                    status="pending",
                )
                db.add(new_assignment)
                created_any = True
    else:
        chore_to_member = partition_chores_lpt(active_chores, active_members, week_start_date)
        for chore in active_chores:
            if chore.id not in assigned_chore_ids:
                assigned_member_id = chore_to_member.get(chore.id)
                new_assignment = ChoreAssignment(
                    chore_id=chore.id,
                    member_id=assigned_member_id,
                    week_start_date=week_start_date,
                    status="pending",
                )
                db.add(new_assignment)
                created_any = True
                if assigned_member_id:
                    newly_assigned.append((assigned_member_id, chore.title))

    if created_any:
        await db.commit()
        db.expire_all()
        from app.services.push_service import notify_member_chore_assignment
        for mem_id, title in newly_assigned:
            await notify_member_chore_assignment(db=db, member_id=mem_id, chore_title=title)

    res_stmt = (
        select(ChoreAssignment)
        .options(
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.completed_by_member),
        )
        .execution_options(populate_existing=True)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    final_res = await db.execute(res_stmt)
    assignments = list(final_res.scalars().all())
    await _attach_duty_counts(db, assignments)
    return assignments


async def _attach_duty_counts(
    db: AsyncSession,
    assignments: list[ChoreAssignment],
) -> None:
    if not assignments:
        return
    ids = [a.id for a in assignments]
    stmt = (
        select(ChoreLog.assignment_id, func.count(ChoreLog.id))
        .where(
            ChoreLog.log_type == "duty_instance",
            ChoreLog.assignment_id.in_(ids),
        )
        .group_by(ChoreLog.assignment_id)
    )
    rows = (await db.execute(stmt)).all()
    counts = {assignment_id: count for assignment_id, count in rows}
    for assignment in assignments:
        assignment.duty_instances_count = counts.get(assignment.id, 0)


# --- Chore Template CRUD Operations ---


async def list_chores(
    db: AsyncSession,
    household_id: uuid.UUID,
    is_active: Optional[bool] = None,
) -> list[Chore]:
    stmt = select(Chore).where(Chore.household_id == household_id)
    if is_active is not None:
        stmt = stmt.where(Chore.is_active == is_active)
    stmt = stmt.order_by(Chore.created_at.asc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def create_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    data: ChoreCreate,
) -> Chore:
    chore = Chore(
        household_id=household_id,
        title=data.title,
        description=data.description,
        effort_weight=data.effort_weight,
        completion_type=data.completion_type,
        is_active=True,
    )
    db.add(chore)
    await db.commit()
    await db.refresh(chore)

    # Auto-provision assignment for the active current week using lowest current cumulative-weight bucket
    household = await db.get(Household, chore.household_id)
    tz_name = household.timezone if household else None
    week_start_date = get_current_week_start(tz_name=tz_name)
    is_rotation_active = household.chore_rotation_active if household else False

    assigned_member_id: Optional[uuid.UUID] = None
    if is_rotation_active:
        member_stmt = (
            select(Member)
            .where(Member.household_id == household_id, Member.status == "active")
            .order_by(Member.created_at.asc(), Member.id.asc())
        )
        active_members = list((await db.execute(member_stmt)).scalars().all())
        if active_members:
            bucket_weights: dict[uuid.UUID, int] = {m.id: 0 for m in active_members}
            current_stmt = (
                select(ChoreAssignment.member_id, func.coalesce(func.sum(Chore.effort_weight), 0))
                .join(Chore, ChoreAssignment.chore_id == Chore.id)
                .where(
                    Chore.household_id == household_id,
                    ChoreAssignment.week_start_date == week_start_date,
                    ChoreAssignment.member_id.in_(list(bucket_weights.keys())),
                )
                .group_by(ChoreAssignment.member_id)
            )
            for mem_id, weight in (await db.execute(current_stmt)).all():
                if mem_id in bucket_weights:
                    bucket_weights[mem_id] = int(weight)

            chosen_member = min(
                enumerate(active_members),
                key=lambda item: (bucket_weights[item[1].id], item[0]),
            )[1]
            assigned_member_id = chosen_member.id

    new_assignment = ChoreAssignment(
        chore_id=chore.id,
        member_id=assigned_member_id,
        week_start_date=week_start_date,
        status="pending",
    )
    db.add(new_assignment)
    await db.commit()

    if assigned_member_id is not None:
        from app.services.push_service import notify_member_chore_assignment
        await notify_member_chore_assignment(
            db=db, member_id=assigned_member_id, chore_title=chore.title
        )

    await ws_manager.broadcast(
        household_id=chore.household_id,
        event="CHORE_UPDATED",
        data={"action": "created", "chore": ChoreOut.model_validate(chore).model_dump(mode="json")},
    )
    return chore


async def get_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    chore_id: uuid.UUID,
) -> Chore:
    stmt = select(Chore).where(
        Chore.id == chore_id,
        Chore.household_id == household_id,
    )
    res = await db.execute(stmt)
    chore = res.scalar_one_or_none()
    if not chore:
        raise ChoreNotFoundError("Chore not found in this household")
    return chore


async def update_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    chore_id: uuid.UUID,
    data: ChoreUpdate,
) -> Chore:
    chore = await get_chore(db, household_id, chore_id)

    if data.title is not None:
        chore.title = data.title
    if "description" in data.model_fields_set:
        chore.description = data.description
    if data.effort_weight is not None:
        chore.effort_weight = data.effort_weight
    if data.completion_type is not None:
        chore.completion_type = data.completion_type
    if data.is_active is not None:
        chore.is_active = data.is_active

    await db.commit()
    await db.refresh(chore)
    await ws_manager.broadcast(
        household_id=chore.household_id,
        event="CHORE_UPDATED",
        data={"action": "updated", "chore": ChoreOut.model_validate(chore).model_dump(mode="json")},
    )
    return chore


async def delete_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    chore_id: uuid.UUID,
) -> None:
    chore = await get_chore(db, household_id, chore_id)
    await db.delete(chore)
    await db.commit()
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "deleted", "chore_id": str(chore_id)},
    )


# --- Assignment Operations ---


async def get_weekly_assignments(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: Optional[date] = None,
) -> list[ChoreAssignment]:
    tz_name: Optional[str] = None
    if week_start_date is None:
        household = await db.get(Household, household_id)
        tz_name = household.timezone if household else None
    target_date = get_current_week_start(week_start_date, tz_name=tz_name)
    return await get_or_generate_weekly_assignments(
        db=db,
        household_id=household_id,
        week_start_date=target_date,
    )


async def get_up_for_grabs_chores(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: Optional[date] = None,
) -> list[ChoreAssignment]:
    assignments = await get_weekly_assignments(db, household_id, week_start_date)
    up_for_grabs: list[ChoreAssignment] = []
    for a in assignments:
        if a.status == "pending":
            if a.member_id is None:
                up_for_grabs.append(a)
            elif a.member and a.member.status == "away":
                up_for_grabs.append(a)
    return up_for_grabs


async def claim_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    member_id: uuid.UUID,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot claim a completed or non-pending chore")

    if assignment.member_id is not None and assignment.member_id != member_id:
        current_owner = await db.get(Member, assignment.member_id)
        if current_owner is not None and current_owner.status == "active":
            raise ChoreValidationError("Cannot claim a chore assigned to an active member")

    assignment.member_id = member_id
    await db.commit()
    await db.refresh(assignment)
    await _attach_duty_counts(db, [assignment])
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "claimed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    return assignment


async def unclaim_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot unclaim a completed or non-pending chore")

    household = await db.get(Household, household_id)
    if not household:
        raise ChoreNotFoundError("Household not found")

    if household.chore_rotation_active:
        raise ChoreValidationError("Cannot unclaim chores when cyclical chore rotation is active; use reassignment or swap instead")

    if assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can unclaim this chore")

    assignment.member_id = None
    await db.commit()
    await db.refresh(assignment)
    await _attach_duty_counts(db, [assignment])
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "unclaimed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    return assignment


async def complete_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.member_id is None:
        raise ChoreValidationError("Cannot complete an unassigned chore; claim it first")

    if assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can complete this chore")

    assignment.status = "completed"
    assignment.completed_at = datetime.now(timezone.utc)
    assignment.completed_by_member_id = current_member.id

    await db.commit()
    await db.refresh(assignment)
    await _attach_duty_counts(db, [assignment])
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "completed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    return assignment


async def uncomplete_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.member_id is not None and assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can uncomplete this chore")

    assignment.status = "pending"
    assignment.completed_at = None
    assignment.completed_by_member_id = None

    await db.commit()
    await db.refresh(assignment)
    await _attach_duty_counts(db, [assignment])
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "uncompleted", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    return assignment


async def reassign_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
    target_member_id: uuid.UUID,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot reassign a completed or non-pending chore")

    target_member = await db.scalar(
        select(Member).where(
            Member.id == target_member_id,
            Member.household_id == household_id,
        )
    )
    if not target_member:
        raise ChoreNotFoundError("Target member not found in this household")

    if target_member.status != "active":
        raise ChoreValidationError("Cannot reassign a chore to an away member")

    chore_title = assignment.chore.title if assignment.chore else "Chore"
    assignment.member_id = target_member_id

    await db.commit()
    await db.refresh(assignment)
    await _attach_duty_counts(db, [assignment])
    from app.services.push_service import notify_member_chore_assignment
    await notify_member_chore_assignment(
        db=db, member_id=target_member_id, chore_title=chore_title
    )
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "reassigned", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    return assignment


async def swap_chore(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
    data: ChoreSwapRequest,
) -> ChoreAssignment:
    if assignment_id == data.target_assignment_id:
        raise ChoreValidationError("Cannot swap an assignment with itself")

    stmt1 = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res1 = await db.execute(stmt1)
    assignment1 = res1.scalar_one_or_none()
    if not assignment1:
        raise ChoreNotFoundError("Source chore assignment not found in this household")

    stmt2 = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == data.target_assignment_id,
            Chore.household_id == household_id,
        )
    )
    res2 = await db.execute(stmt2)
    assignment2 = res2.scalar_one_or_none()
    if not assignment2:
        raise ChoreNotFoundError("Target chore assignment not found in this household")

    if assignment1.week_start_date != assignment2.week_start_date:
        raise ChoreValidationError("Assignments must be in the same week to swap")

    if assignment1.status != "pending" or assignment2.status != "pending":
        raise ChoreValidationError("Cannot swap completed or non-pending chore assignments")

    if assignment1.member_id is None or assignment2.member_id is None:
        raise ChoreValidationError("Both assignments must be assigned to members to swap")

    if assignment1.member_id == assignment2.member_id:
        raise ChoreValidationError("Cannot swap assignments owned by the same member")

    if assignment1.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only the assigned member or an admin can swap this chore")

    owner1 = await db.get(Member, assignment1.member_id)
    owner2 = await db.get(Member, assignment2.member_id)
    if not owner2 or owner2.status != "active":
        raise ChoreValidationError("Cannot swap with an away member's chore")

    orig1_label = owner1.nickname if owner1 else str(assignment1.member_id)
    orig2_label = owner2.nickname if owner2 else str(assignment2.member_id)
    title1 = assignment1.chore.title if assignment1.chore else "Chore"
    title2 = assignment2.chore.title if assignment2.chore else "Chore"

    assignment1.member_id, assignment2.member_id = assignment2.member_id, assignment1.member_id

    swap_log = ChoreLog(
        assignment_id=assignment1.id,
        actor_member_id=current_member.id,
        log_type="swap",
        note=f"Swapped '{title1}' ({orig1_label}) with '{title2}' ({orig2_label})",
    )
    db.add(swap_log)

    await db.commit()
    await db.refresh(assignment1)
    await db.refresh(assignment2)
    await _attach_duty_counts(db, [assignment1, assignment2])

    a1_payload = ChoreAssignmentOut.model_validate(assignment1).model_dump(mode="json")
    a2_payload = ChoreAssignmentOut.model_validate(assignment2).model_dump(mode="json")
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={
            "action": "swapped",
            "assignment": a1_payload,
            "assignments": [a1_payload, a2_payload],
        },
    )
    return assignment1


async def log_duty(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
    data: ChoreLogCreate,
) -> ChoreLog:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot log a completed or non-pending chore")

    chore = await db.get(Chore, assignment.chore_id)
    if not chore or chore.completion_type != "continuous_duty":
        raise ChoreValidationError("Only continuous_duty chores support instance logging")

    chore_log = ChoreLog(
        assignment_id=assignment.id,
        actor_member_id=current_member.id,
        log_type="duty_instance",
        note=data.note,
    )
    db.add(chore_log)
    await db.commit()
    await db.refresh(chore_log)
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "logged", "log": ChoreLogOut.model_validate(chore_log).model_dump(mode="json")},
    )
    return chore_log


async def get_chore_logs(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
) -> list[ChoreLog]:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    res = await db.execute(stmt)
    assignment = res.scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError("Chore assignment not found in this household")

    log_stmt = (
        select(ChoreLog)
        .where(ChoreLog.assignment_id == assignment.id)
        .order_by(ChoreLog.logged_at.desc())
    )
    log_res = await db.execute(log_stmt)
    return list(log_res.scalars().all())


# --- Rotation Operations ---


async def activate_chore_rotation(
    db: AsyncSession,
    household: Union[Household, uuid.UUID],
) -> list[ChoreAssignment]:
    household_obj = await _resolve_household(db, household)
    household_id = household_obj.id
    household_obj.chore_rotation_active = True
    week_start_date = get_current_week_start(tz_name=household_obj.timezone)

    chore_stmt = (
        select(Chore)
        .where(Chore.household_id == household_id, Chore.is_active == True)
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    active_chores = list((await db.execute(chore_stmt)).scalars().all())

    member_stmt = (
        select(Member)
        .where(Member.household_id == household_id)
        .order_by(Member.created_at.asc(), Member.id.asc())
    )
    all_members = list((await db.execute(member_stmt)).scalars().all())
    active_members = [m for m in all_members if m.status == "active"]

    existing_stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
    )
    existing_assignments = list((await db.execute(existing_stmt)).scalars().all())
    assigned_chore_map = {a.chore_id: a for a in existing_assignments}

    chore_to_member = partition_chores_lpt(active_chores, active_members, week_start_date)
    newly_assigned: list[tuple[uuid.UUID, str]] = []

    for chore in active_chores:
        target_member_id = chore_to_member.get(chore.id)
        if chore.id in assigned_chore_map:
            assignment = assigned_chore_map[chore.id]
            if assignment.status == "pending":
                assignment.member_id = target_member_id
                if target_member_id:
                    newly_assigned.append((target_member_id, chore.title))
        else:
            new_assignment = ChoreAssignment(
                chore_id=chore.id,
                member_id=target_member_id,
                week_start_date=week_start_date,
                status="pending",
            )
            db.add(new_assignment)
            if target_member_id:
                newly_assigned.append((target_member_id, chore.title))

    await db.commit()

    from app.services.push_service import notify_member_chore_assignment
    for mem_id, title in newly_assigned:
        await notify_member_chore_assignment(db=db, member_id=mem_id, chore_title=title)

    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        data={"household_id": str(household_id), "chore_rotation_active": True},
    )
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "rotation_activated"},
    )

    res_stmt = (
        select(ChoreAssignment)
        .options(
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.completed_by_member),
        )
        .execution_options(populate_existing=True)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    final_res = await db.execute(res_stmt)
    assignments = list(final_res.scalars().all())
    await _attach_duty_counts(db, assignments)
    return assignments


async def deactivate_chore_rotation(
    db: AsyncSession,
    household: Union[Household, uuid.UUID],
) -> list[ChoreAssignment]:
    household_obj = await _resolve_household(db, household)
    household_id = household_obj.id
    household_obj.chore_rotation_active = False
    week_start_date = get_current_week_start(tz_name=household_obj.timezone)

    existing_stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
            ChoreAssignment.status == "pending",
        )
    )
    pending_assignments = list((await db.execute(existing_stmt)).scalars().all())
    for assignment in pending_assignments:
        assignment.member_id = None

    await db.commit()

    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        data={"household_id": str(household_id), "chore_rotation_active": False},
    )
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "rotation_deactivated"},
    )

    res_stmt = (
        select(ChoreAssignment)
        .options(
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.completed_by_member),
        )
        .execution_options(populate_existing=True)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    final_res = await db.execute(res_stmt)
    assignments = list(final_res.scalars().all())
    await _attach_duty_counts(db, assignments)
    return assignments


async def reshuffle_chore_rotation(
    db: AsyncSession,
    household: Union[Household, uuid.UUID],
) -> list[ChoreAssignment]:
    household_obj = await _resolve_household(db, household)
    household_id = household_obj.id
    if not household_obj.chore_rotation_active:
        raise ChoreValidationError(
            "Chore rotation is not active; activate rotation before reshuffling"
        )
    is_active = household_obj.chore_rotation_active
    week_start_date = get_current_week_start(tz_name=household_obj.timezone)

    chore_stmt = (
        select(Chore)
        .where(Chore.household_id == household_id, Chore.is_active == True)
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    active_chores = list((await db.execute(chore_stmt)).scalars().all())

    member_stmt = (
        select(Member)
        .where(Member.household_id == household_id)
        .order_by(Member.created_at.asc(), Member.id.asc())
    )
    all_members = list((await db.execute(member_stmt)).scalars().all())
    active_members = [m for m in all_members if m.status == "active"]

    existing_stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
    )
    existing_assignments = list((await db.execute(existing_stmt)).scalars().all())
    assigned_chore_map = {a.chore_id: a for a in existing_assignments}

    chore_to_member = partition_chores_lpt(active_chores, active_members, week_start_date)
    newly_assigned: list[tuple[uuid.UUID, str]] = []

    for chore in active_chores:
        target_member_id = chore_to_member.get(chore.id)
        if chore.id in assigned_chore_map:
            assignment = assigned_chore_map[chore.id]
            if assignment.status == "pending":
                previous_member_id = assignment.member_id
                assignment.member_id = target_member_id
                if target_member_id and target_member_id != previous_member_id:
                    newly_assigned.append((target_member_id, chore.title))
        else:
            new_assignment = ChoreAssignment(
                chore_id=chore.id,
                member_id=target_member_id,
                week_start_date=week_start_date,
                status="pending",
            )
            db.add(new_assignment)
            if target_member_id:
                newly_assigned.append((target_member_id, chore.title))

    await db.commit()

    from app.services.push_service import notify_member_chore_assignment
    for mem_id, title in newly_assigned:
        await notify_member_chore_assignment(db=db, member_id=mem_id, chore_title=title)

    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        data={"household_id": str(household_id), "chore_rotation_active": is_active},
    )
    await ws_manager.broadcast(
        household_id=household_id,
        event="CHORE_UPDATED",
        data={"action": "rotation_reshuffled"},
    )

    res_stmt = (
        select(ChoreAssignment)
        .options(
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.completed_by_member),
        )
        .execution_options(populate_existing=True)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    final_res = await db.execute(res_stmt)
    assignments = list(final_res.scalars().all())
    await _attach_duty_counts(db, assignments)
    return assignments
