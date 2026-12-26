import uuid
from datetime import date, datetime, timezone
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.events import PushTarget, UnitOfWork
from app.exceptions import (
    ChoreNotFoundError,
    ChorePermissionError,
    ChoreValidationError,
)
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
from app.services.chores.queries import (
    attach_duty_counts,
    get_assignment_for_household,
    load_current_member_weights,
    load_rotation_context,
    load_week_assignments,
    reload_assignment,
)
from app.services.chores.rotation import (
    EPOCH_DATE,
    get_current_week_start,
    partition_chores_lpt,
    pick_lowest_bucket_member,
)

__all__ = [
    "EPOCH_DATE",
    "get_current_week_start",
    "partition_chores_lpt",
    "get_or_generate_weekly_assignments",
    "list_chores",
    "create_chore",
    "get_chore",
    "update_chore",
    "delete_chore",
    "get_weekly_assignments",
    "get_up_for_grabs_chores",
    "claim_chore",
    "unclaim_chore",
    "complete_chore",
    "uncomplete_chore",
    "reassign_chore",
    "swap_chore",
    "log_duty",
    "get_chore_logs",
    "activate_chore_rotation",
    "deactivate_chore_rotation",
    "reshuffle_chore_rotation",
]


def _apply_rotation_assignments(
    db: AsyncSession,
    active_chores: list[Chore],
    active_members: list[Member],
    existing_assignments: list[ChoreAssignment],
    week_start_date: date,
) -> tuple[PushTarget, ...]:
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
            db.add(
                ChoreAssignment(
                    chore_id=chore.id,
                    member_id=target_member_id,
                    week_start_date=week_start_date,
                    status="pending",
                )
            )
            if target_member_id:
                newly_assigned.append((target_member_id, chore.title))

    return tuple(
        PushTarget(kind="chore_assignment", member_id=mem_id, chore_title=title)
        for mem_id, title in newly_assigned
    )


async def get_or_generate_weekly_assignments(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    week_start_date: date,
) -> list[ChoreAssignment]:
    db = uow.session
    household = await db.get(Household, household_id)
    is_rotation_active = household.chore_rotation_active if household else False

    active_chores, active_members, existing_assignments = await load_rotation_context(
        db, household_id, week_start_date
    )
    assigned_chore_ids = {a.chore_id for a in existing_assignments}
    missing_chores = [c for c in active_chores if c.id not in assigned_chore_ids]

    if missing_chores:
        if not is_rotation_active or not active_members:
            for chore in missing_chores:
                db.add(
                    ChoreAssignment(
                        chore_id=chore.id,
                        member_id=None,
                        week_start_date=week_start_date,
                        status="pending",
                    )
                )
        else:
            chore_to_member = partition_chores_lpt(active_chores, active_members, week_start_date)
            push_targets: list[PushTarget] = []
            for chore in missing_chores:
                assigned_member_id = chore_to_member.get(chore.id)
                db.add(
                    ChoreAssignment(
                        chore_id=chore.id,
                        member_id=assigned_member_id,
                        week_start_date=week_start_date,
                        status="pending",
                    )
                )
                if assigned_member_id:
                    push_targets.append(
                        PushTarget(
                            kind="chore_assignment",
                            member_id=assigned_member_id,
                            chore_title=chore.title,
                        )
                    )
            uow.record_push(push_targets)
        await uow.commit()
        db.expire_all()

    return await load_week_assignments(db, household_id, week_start_date)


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
    return list((await db.execute(stmt)).scalars().all())


async def create_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    data: ChoreCreate,
) -> Chore:
    db = uow.session
    chore = Chore(
        household_id=household_id,
        title=data.title,
        description=data.description,
        effort_weight=data.effort_weight,
        completion_type=data.completion_type,
        is_active=True,
    )
    db.add(chore)
    await uow.flush()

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
            weights = await load_current_member_weights(
                db, household_id, week_start_date, [m.id for m in active_members]
            )
            assigned_member_id = pick_lowest_bucket_member(active_members, weights)

    db.add(
        ChoreAssignment(
            chore_id=chore.id,
            member_id=assigned_member_id,
            week_start_date=week_start_date,
            status="pending",
        )
    )
    await uow.flush()
    await db.refresh(chore)

    push_targets: tuple[PushTarget, ...] = ()
    if assigned_member_id is not None:
        push_targets = (
            PushTarget(
                kind="chore_assignment",
                member_id=assigned_member_id,
                chore_title=chore.title,
            ),
        )

    uow.record_ws(
        household_id=chore.household_id,
        event="CHORE_UPDATED",
        payload={"action": "created", "chore": ChoreOut.model_validate(chore).model_dump(mode="json")},
        push_targets=push_targets,
    )
    await uow.commit()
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
    chore = (await db.execute(stmt)).scalar_one_or_none()
    if not chore:
        raise ChoreNotFoundError("Chore not found in this household")
    return chore


async def update_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    chore_id: uuid.UUID,
    data: ChoreUpdate,
) -> Chore:
    db = uow.session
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

    await uow.flush()
    await db.refresh(chore)
    uow.record_ws(
        household_id=chore.household_id,
        event="CHORE_UPDATED",
        payload={"action": "updated", "chore": ChoreOut.model_validate(chore).model_dump(mode="json")},
    )
    await uow.commit()
    return chore


async def delete_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    chore_id: uuid.UUID,
) -> None:
    chore = await get_chore(uow.session, household_id, chore_id)
    await uow.session.delete(chore)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "deleted", "chore_id": str(chore_id)},
    )
    await uow.commit()


# --- Assignment Operations ---


async def get_weekly_assignments(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    week_start_date: Optional[date] = None,
) -> list[ChoreAssignment]:
    tz_name: Optional[str] = None
    if week_start_date is None:
        household = await uow.session.get(Household, household_id)
        tz_name = household.timezone if household else None
    target_date = get_current_week_start(week_start_date, tz_name=tz_name)
    return await get_or_generate_weekly_assignments(
        uow=uow,
        household_id=household_id,
        week_start_date=target_date,
    )


async def get_up_for_grabs_chores(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    week_start_date: Optional[date] = None,
) -> list[ChoreAssignment]:
    assignments = await get_weekly_assignments(uow, household_id, week_start_date)
    return [
        a
        for a in assignments
        if a.status == "pending"
        and (a.member_id is None or (a.member is not None and a.member.status == "away"))
    ]


async def claim_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    member_id: uuid.UUID,
) -> ChoreAssignment:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot claim a completed or non-pending chore")

    if assignment.member_id is not None and assignment.member_id != member_id:
        if assignment.member is not None and assignment.member.status == "active":
            raise ChoreValidationError("Cannot claim a chore assigned to an active member")

    assignment.member_id = member_id
    await uow.flush()
    assignment = await reload_assignment(db, assignment.id)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "claimed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    await uow.commit()
    return assignment


async def unclaim_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot unclaim a completed or non-pending chore")

    household = await db.get(Household, household_id)
    if not household:
        raise ChoreNotFoundError("Household not found")

    if household.chore_rotation_active:
        raise ChoreValidationError(
            "Cannot unclaim chores when cyclical chore rotation is active; use reassignment or swap instead"
        )

    if assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can unclaim this chore")

    assignment.member_id = None
    await uow.flush()
    assignment = await reload_assignment(db, assignment.id)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "unclaimed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    await uow.commit()
    return assignment


async def complete_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

    if assignment.member_id is None:
        raise ChoreValidationError("Cannot complete an unassigned chore; claim it first")

    if assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can complete this chore")

    assignment.status = "completed"
    assignment.completed_at = datetime.now(timezone.utc)
    assignment.completed_by_member_id = current_member.id

    await uow.flush()
    assignment = await reload_assignment(db, assignment.id)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "completed", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    await uow.commit()
    return assignment


async def uncomplete_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
) -> ChoreAssignment:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

    if assignment.member_id is not None and assignment.member_id != current_member.id and current_member.role != "admin":
        raise ChorePermissionError("Only assigned member or admin can uncomplete this chore")

    assignment.status = "pending"
    assignment.completed_at = None
    assignment.completed_by_member_id = None

    await uow.flush()
    assignment = await reload_assignment(db, assignment.id)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "uncompleted", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
    )
    await uow.commit()
    return assignment


async def reassign_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    target_member_id: uuid.UUID,
) -> ChoreAssignment:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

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

    await uow.flush()
    assignment = await reload_assignment(db, assignment.id)
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "reassigned", "assignment": ChoreAssignmentOut.model_validate(assignment).model_dump(mode="json")},
        push_targets=(
            PushTarget(
                kind="chore_assignment",
                member_id=target_member_id,
                chore_title=chore_title,
            ),
        ),
    )
    await uow.commit()
    return assignment


async def swap_chore(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
    data: ChoreSwapRequest,
) -> ChoreAssignment:
    db = uow.session
    if assignment_id == data.target_assignment_id:
        raise ChoreValidationError("Cannot swap an assignment with itself")

    assignment1 = await get_assignment_for_household(
        db,
        household_id,
        assignment_id,
        not_found_message="Source chore assignment not found in this household",
    )
    assignment2 = await get_assignment_for_household(
        db,
        household_id,
        data.target_assignment_id,
        not_found_message="Target chore assignment not found in this household",
    )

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

    owner1 = assignment1.member
    owner2 = assignment2.member
    if not owner2 or owner2.status != "active":
        raise ChoreValidationError("Cannot swap with an away member's chore")

    orig1_label = owner1.nickname if owner1 else str(assignment1.member_id)
    orig2_label = owner2.nickname if owner2 else str(assignment2.member_id)
    title1 = assignment1.chore.title if assignment1.chore else "Chore"
    title2 = assignment2.chore.title if assignment2.chore else "Chore"

    assignment1.member_id, assignment2.member_id = assignment2.member_id, assignment1.member_id

    db.add(
        ChoreLog(
            assignment_id=assignment1.id,
            actor_member_id=current_member.id,
            log_type="swap",
            note=f"Swapped '{title1}' ({orig1_label}) with '{title2}' ({orig2_label})",
        )
    )

    await uow.flush()
    assignment1 = await reload_assignment(db, assignment1.id)
    assignment2 = await reload_assignment(db, assignment2.id)

    a1_payload = ChoreAssignmentOut.model_validate(assignment1).model_dump(mode="json")
    a2_payload = ChoreAssignmentOut.model_validate(assignment2).model_dump(mode="json")
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={
            "action": "swapped",
            "assignment": a1_payload,
            "assignments": [a1_payload, a2_payload],
        },
    )
    await uow.commit()
    return assignment1


async def log_duty(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_member: Member,
    data: ChoreLogCreate,
) -> ChoreLog:
    db = uow.session
    assignment = await get_assignment_for_household(db, household_id, assignment_id)

    if assignment.status != "pending":
        raise ChoreValidationError("Cannot log a completed or non-pending chore")

    if not assignment.chore or assignment.chore.completion_type != "continuous_duty":
        raise ChoreValidationError("Only continuous_duty chores support instance logging")

    chore_log = ChoreLog(
        assignment_id=assignment.id,
        actor_member_id=current_member.id,
        log_type="duty_instance",
        note=data.note,
    )
    db.add(chore_log)
    await uow.flush()
    log_stmt = (
        select(ChoreLog)
        .options(selectinload(ChoreLog.actor_member))
        .execution_options(populate_existing=True)
        .where(ChoreLog.id == chore_log.id)
    )
    chore_log = (await db.execute(log_stmt)).scalar_one()
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "logged", "log": ChoreLogOut.model_validate(chore_log).model_dump(mode="json")},
    )
    await uow.commit()
    return chore_log


async def get_chore_logs(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
) -> list[ChoreLog]:
    assignment = await get_assignment_for_household(
        db, household_id, assignment_id, load_relations=False
    )
    log_stmt = (
        select(ChoreLog)
        .options(selectinload(ChoreLog.actor_member))
        .where(ChoreLog.assignment_id == assignment.id)
        .order_by(ChoreLog.logged_at.desc())
    )
    return list((await db.execute(log_stmt)).scalars().all())


# --- Rotation Operations ---


async def activate_chore_rotation(
    uow: UnitOfWork,
    household_id: uuid.UUID,
) -> list[ChoreAssignment]:
    db = uow.session
    household_obj = await db.get(Household, household_id)
    if not household_obj:
        raise ChoreNotFoundError("Household not found")
    household_obj.chore_rotation_active = True
    week_start_date = get_current_week_start(tz_name=household_obj.timezone)

    active_chores, active_members, existing_assignments = await load_rotation_context(
        db, household_id, week_start_date
    )
    push_targets = _apply_rotation_assignments(
        db, active_chores, active_members, existing_assignments, week_start_date
    )

    uow.record_ws(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        payload={"household_id": str(household_id), "chore_rotation_active": True},
    )
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "rotation_activated"},
        push_targets=push_targets,
    )
    await uow.commit()
    return await load_week_assignments(db, household_id, week_start_date)


async def deactivate_chore_rotation(
    uow: UnitOfWork,
    household_id: uuid.UUID,
) -> list[ChoreAssignment]:
    db = uow.session
    household_obj = await db.get(Household, household_id)
    if not household_obj:
        raise ChoreNotFoundError("Household not found")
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
    for assignment in (await db.execute(existing_stmt)).scalars().all():
        assignment.member_id = None

    uow.record_ws(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        payload={"household_id": str(household_id), "chore_rotation_active": False},
    )
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "rotation_deactivated"},
    )
    await uow.commit()
    return await load_week_assignments(db, household_id, week_start_date)


async def reshuffle_chore_rotation(
    uow: UnitOfWork,
    household_id: uuid.UUID,
) -> list[ChoreAssignment]:
    db = uow.session
    household_obj = await db.get(Household, household_id)
    if not household_obj:
        raise ChoreNotFoundError("Household not found")
    if not household_obj.chore_rotation_active:
        raise ChoreValidationError(
            "Chore rotation is not active; activate rotation before reshuffling"
        )
    week_start_date = get_current_week_start(tz_name=household_obj.timezone)

    active_chores, active_members, existing_assignments = await load_rotation_context(
        db, household_id, week_start_date
    )
    push_targets = _apply_rotation_assignments(
        db, active_chores, active_members, existing_assignments, week_start_date
    )

    uow.record_ws(
        household_id=household_id,
        event="CHORE_ROTATION_CHANGED",
        payload={"household_id": str(household_id), "chore_rotation_active": True},
    )
    uow.record_ws(
        household_id=household_id,
        event="CHORE_UPDATED",
        payload={"action": "rotation_reshuffled"},
        push_targets=push_targets,
    )
    await uow.commit()
    return await load_week_assignments(db, household_id, week_start_date)
