import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.events import PushTarget, UnitOfWork
from app.exceptions import (
    ApplianceNotFoundError,
    ApplianceTransitionError,
    ApplianceValidationError,
)
from app.models import Appliance, ApplianceStateLog
from app.schemas import ApplianceCreate, ApplianceOut, ApplianceUpdate, MAX_TIMER_MINUTES


async def list_appliances(
    db: AsyncSession,
    household_id: uuid.UUID,
) -> list[Appliance]:
    stmt = (
        select(Appliance)
        .where(Appliance.household_id == household_id)
        .order_by(Appliance.name.asc())
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def create_appliance(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    member_id: Optional[uuid.UUID],
    data: ApplianceCreate,
) -> Appliance:
    db = uow.session
    appliance = Appliance(
        household_id=household_id,
        name=data.name,
        type=data.type or data.icon or "custom",
        state_step_1=data.state_step_1 or "empty",
        state_step_2=data.state_step_2 or "running",
        state_step_3=data.state_step_3,
        state_step_4=data.state_step_4,
        state_step_5=data.state_step_5,
        current_state=data.state_step_1 or "empty",
        timer_enabled=data.timer_enabled,
        default_timer_minutes=data.default_timer_minutes,
        updated_by_member_id=member_id,
    )
    db.add(appliance)
    await uow.flush()
    await db.refresh(appliance)
    uow.record_ws(
        household_id=appliance.household_id,
        event="APPLIANCE_STATE_CHANGED",
        payload=ApplianceOut.model_validate(appliance).model_dump(mode="json"),
    )
    await uow.commit()
    return appliance


async def get_appliance(
    db: AsyncSession,
    household_id: uuid.UUID,
    appliance_id: uuid.UUID,
) -> Appliance:
    stmt = select(Appliance).where(
        Appliance.id == appliance_id,
        Appliance.household_id == household_id,
    )
    res = await db.execute(stmt)
    appliance = res.scalar_one_or_none()
    if not appliance:
        raise ApplianceNotFoundError("Appliance not found in this household")
    return appliance


async def transition_appliance_state(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    member_id: Optional[uuid.UUID],
    appliance_id: uuid.UUID,
    to_state: str,
    force: bool = False,
    timer_minutes: Optional[int] = None,
) -> Appliance:
    db = uow.session
    appliance = await get_appliance(db, household_id, appliance_id)
    ordered_steps = appliance.get_ordered_steps()

    # Normalize aliases: clean_needs_emptying -> needs_attention (even when force=True)
    target_to_state = "needs_attention" if to_state == "clean_needs_emptying" else to_state

    normalized_current = (
        "needs_attention"
        if appliance.current_state == "clean_needs_emptying"
        else appliance.current_state
    )

    if target_to_state not in ordered_steps:
        raise ApplianceTransitionError(
            f"Invalid state transition: '{to_state}' is not in appliance cycle {ordered_steps}."
        )

    if target_to_state == normalized_current:
        raise ApplianceTransitionError(f"Appliance is already in state '{to_state}'")

    expected_next = appliance.get_next_state(normalized_current)
    if not force:
        if target_to_state != expected_next:
            raise ApplianceTransitionError(
                f"Invalid state transition from '{appliance.current_state}' to '{to_state}'. "
                f"Expected next state: '{expected_next}'. Use force=true to override."
            )

    now = datetime.now(timezone.utc)

    # Timer validation when entering 'running'
    if target_to_state == "running" and appliance.timer_enabled:
        if timer_minutes is None or timer_minutes <= 0:
            raise ApplianceValidationError(
                "Timer duration in minutes is required when starting an appliance with timers enabled."
            )
        if timer_minutes > MAX_TIMER_MINUTES:
            raise ApplianceValidationError(
                f"Timer duration must be between 1 and {MAX_TIMER_MINUTES} minutes."
            )
        appliance.timer_duration_minutes = timer_minutes
        appliance.timer_started_at = now
        appliance.timer_ends_at = now + timedelta(minutes=timer_minutes)
        appliance.timer_notified_at = None
    else:
        appliance.timer_duration_minutes = None
        appliance.timer_started_at = None
        appliance.timer_ends_at = None
        appliance.timer_notified_at = None

    from_state = appliance.current_state
    appliance.current_state = target_to_state
    appliance.state_updated_at = now
    appliance.updated_by_member_id = member_id

    state_log = ApplianceStateLog(
        appliance_id=appliance.id,
        from_state=from_state,
        to_state=target_to_state,
        trigger_source="manual",
        actor_member_id=member_id,
        created_at=now,
    )
    db.add(state_log)

    await uow.flush()
    await db.refresh(appliance)

    push_targets: tuple[PushTarget, ...] = ()
    if appliance.current_state in ("clean_needs_emptying", "needs_attention"):
        push_targets = (
            PushTarget(
                kind="appliance_clean",
                household_id=appliance.household_id,
                appliance_id=appliance.id,
                appliance_name=appliance.name,
                to_state=appliance.get_next_state(),
            ),
        )

    uow.record_ws(
        household_id=appliance.household_id,
        event="APPLIANCE_STATE_CHANGED",
        payload=ApplianceOut.model_validate(appliance).model_dump(mode="json"),
        push_targets=push_targets,
    )
    await uow.commit()
    return appliance


async def reset_appliance(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    member_id: Optional[uuid.UUID],
    appliance_id: uuid.UUID,
) -> Appliance:
    db = uow.session
    appliance = await get_appliance(db, household_id, appliance_id)

    now = datetime.now(timezone.utc)
    from_state = appliance.current_state
    reset_state = appliance.state_step_1

    appliance.current_state = reset_state
    appliance.state_updated_at = now
    appliance.updated_by_member_id = member_id
    appliance.timer_started_at = None
    appliance.timer_ends_at = None
    appliance.timer_duration_minutes = None
    appliance.timer_notified_at = None

    state_log = ApplianceStateLog(
        appliance_id=appliance.id,
        from_state=from_state,
        to_state=reset_state,
        trigger_source="reset",
        actor_member_id=member_id,
        created_at=now,
    )
    db.add(state_log)

    await uow.flush()
    await db.refresh(appliance)
    uow.record_ws(
        household_id=appliance.household_id,
        event="APPLIANCE_STATE_CHANGED",
        payload=ApplianceOut.model_validate(appliance).model_dump(mode="json"),
    )
    await uow.commit()
    return appliance


async def update_appliance(
    uow: UnitOfWork,
    household_id: uuid.UUID,
    member_id: Optional[uuid.UUID],
    appliance_id: uuid.UUID,
    data: ApplianceUpdate,
) -> Appliance:
    db = uow.session
    appliance = await get_appliance(db, household_id, appliance_id)
    fields_set = data.model_fields_set

    now = datetime.now(timezone.utc)
    if data.name is not None:
        appliance.name = data.name
    if data.type is not None or data.icon is not None:
        appliance.type = data.type if data.type is not None else data.icon
    if data.timer_enabled is not None:
        appliance.timer_enabled = data.timer_enabled
    if "default_timer_minutes" in fields_set:
        appliance.default_timer_minutes = data.default_timer_minutes

    if data.cycle_steps is not None:
        new_step_1 = data.state_step_1
        new_step_2 = data.state_step_2
        new_step_3 = data.state_step_3
        new_step_4 = data.state_step_4
        new_step_5 = data.state_step_5
    else:
        new_step_1 = (
            data.state_step_1
            if "state_step_1" in fields_set and data.state_step_1 is not None
            else appliance.state_step_1
        )
        new_step_2 = (
            data.state_step_2
            if "state_step_2" in fields_set and data.state_step_2 is not None
            else appliance.state_step_2
        )
        new_step_3 = data.state_step_3 if "state_step_3" in fields_set else appliance.state_step_3
        new_step_4 = data.state_step_4 if "state_step_4" in fields_set else appliance.state_step_4
        new_step_5 = data.state_step_5 if "state_step_5" in fields_set else appliance.state_step_5

    step_fields_changed = data.cycle_steps is not None or any(
        f in fields_set
        for f in ("state_step_1", "state_step_2", "state_step_3", "state_step_4", "state_step_5")
    )

    if step_fields_changed:
        new_ordered = [s for s in [new_step_1, new_step_2, new_step_3, new_step_4, new_step_5] if s]
        if len(new_ordered) < 2 or len(new_ordered) > 5:
            raise ApplianceValidationError("Appliance must have between 2 and 5 configured steps")
        if len(set(new_ordered)) != len(new_ordered):
            raise ApplianceValidationError("Appliance cycle steps must not contain duplicate states")
        current_ordered = appliance.get_ordered_steps()
        if new_ordered != current_ordered:
            appliance.state_step_1 = new_step_1
            appliance.state_step_2 = new_step_2
            appliance.state_step_3 = new_step_3
            appliance.state_step_4 = new_step_4
            appliance.state_step_5 = new_step_5

            from_state = appliance.current_state
            appliance.current_state = new_step_1
            appliance.state_updated_at = now
            appliance.timer_started_at = None
            appliance.timer_ends_at = None
            appliance.timer_duration_minutes = None
            appliance.timer_notified_at = None

            state_log = ApplianceStateLog(
                appliance_id=appliance.id,
                from_state=from_state,
                to_state=new_step_1,
                trigger_source="config_reset",
                actor_member_id=member_id,
                created_at=now,
            )
            db.add(state_log)

    appliance.updated_by_member_id = member_id
    await uow.flush()
    await db.refresh(appliance)

    uow.record_ws(
        household_id=appliance.household_id,
        event="APPLIANCE_STATE_CHANGED",
        payload=ApplianceOut.model_validate(appliance).model_dump(mode="json"),
    )
    await uow.commit()
    return appliance


async def get_appliance_history(
    db: AsyncSession,
    household_id: uuid.UUID,
    appliance_id: uuid.UUID,
    limit: int = 50,
) -> list[ApplianceStateLog]:
    appliance = await get_appliance(db, household_id, appliance_id)
    stmt = (
        select(ApplianceStateLog)
        .where(ApplianceStateLog.appliance_id == appliance.id)
        .order_by(ApplianceStateLog.created_at.desc())
        .limit(limit)
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def seed_default_appliances(
    db: AsyncSession,
    household_id: uuid.UUID,
) -> list[Appliance]:
    default_appliances = [
        Appliance(
            household_id=household_id,
            name="Dishwasher",
            type="dishwasher",
            state_step_1="dirty",
            state_step_2="running",
            state_step_3="needs_attention",
            current_state="dirty",
            timer_enabled=True,
            default_timer_minutes=60,
        ),
        Appliance(
            household_id=household_id,
            name="Washer",
            type="washer",
            state_step_1="empty",
            state_step_2="running",
            state_step_3="needs_attention",
            current_state="empty",
            timer_enabled=True,
            default_timer_minutes=45,
        ),
        Appliance(
            household_id=household_id,
            name="Dryer",
            type="dryer",
            state_step_1="empty",
            state_step_2="running",
            state_step_3="needs_attention",
            current_state="empty",
            timer_enabled=True,
            default_timer_minutes=45,
        ),
    ]
    db.add_all(default_appliances)
    return default_appliances
