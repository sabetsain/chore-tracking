import uuid
from datetime import date
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.exceptions import ChoreNotFoundError
from app.models import Chore, ChoreAssignment, ChoreLog, Member


async def attach_duty_counts(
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


async def get_assignment_for_household(
    db: AsyncSession,
    household_id: uuid.UUID,
    assignment_id: uuid.UUID,
    *,
    not_found_message: str = "Chore assignment not found in this household",
    load_relations: bool = True,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            ChoreAssignment.id == assignment_id,
            Chore.household_id == household_id,
        )
    )
    if load_relations:
        stmt = stmt.options(
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.completed_by_member),
        )
    assignment = (await db.execute(stmt)).scalar_one_or_none()
    if not assignment:
        raise ChoreNotFoundError(not_found_message)
    return assignment


async def reload_assignment(
    db: AsyncSession,
    assignment_id: uuid.UUID,
) -> ChoreAssignment:
    stmt = (
        select(ChoreAssignment)
        .options(
            selectinload(ChoreAssignment.chore),
            selectinload(ChoreAssignment.member),
            selectinload(ChoreAssignment.completed_by_member),
        )
        .execution_options(populate_existing=True)
        .where(ChoreAssignment.id == assignment_id)
    )
    assignment = (await db.execute(stmt)).scalar_one()
    await attach_duty_counts(db, [assignment])
    return assignment


async def load_week_assignments(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: date,
) -> list[ChoreAssignment]:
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
    assignments = list((await db.execute(res_stmt)).scalars().all())
    await attach_duty_counts(db, assignments)
    return assignments


async def load_rotation_context(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: date,
) -> tuple[list[Chore], list[Member], list[ChoreAssignment]]:
    chore_stmt = (
        select(Chore)
        .where(Chore.household_id == household_id, Chore.is_active == True)
        .order_by(Chore.created_at.asc(), Chore.id.asc())
    )
    active_chores = list((await db.execute(chore_stmt)).scalars().all())

    member_stmt = (
        select(Member)
        .where(Member.household_id == household_id, Member.status == "active")
        .order_by(Member.created_at.asc(), Member.id.asc())
    )
    active_members = list((await db.execute(member_stmt)).scalars().all())

    existing_stmt = (
        select(ChoreAssignment)
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
        )
    )
    existing_assignments = list((await db.execute(existing_stmt)).scalars().all())
    return active_chores, active_members, existing_assignments


async def load_current_member_weights(
    db: AsyncSession,
    household_id: uuid.UUID,
    week_start_date: date,
    active_member_ids: list[uuid.UUID],
) -> dict[uuid.UUID, int]:
    bucket_weights: dict[uuid.UUID, int] = {mid: 0 for mid in active_member_ids}
    if not active_member_ids:
        return bucket_weights
    current_stmt = (
        select(ChoreAssignment.member_id, func.coalesce(func.sum(Chore.effort_weight), 0))
        .join(Chore, ChoreAssignment.chore_id == Chore.id)
        .where(
            Chore.household_id == household_id,
            ChoreAssignment.week_start_date == week_start_date,
            ChoreAssignment.member_id.in_(active_member_ids),
        )
        .group_by(ChoreAssignment.member_id)
    )
    for mem_id, weight in (await db.execute(current_stmt)).all():
        if mem_id in bucket_weights:
            bucket_weights[mem_id] = int(weight)
    return bucket_weights
