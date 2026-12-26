"""Server-side appliance timer alert sweeper (Blueprint 1.4, Decision 3).

Fulfills INTENT.md §4.3-4.4 and openspec/specs/appliance-tracking/spec.md:66-83:
- Dispatches Web Push alerts when `timer_ends_at` elapses even when no browser tab is open.
- Strictly holds `current_state = 'running'` until a human confirms completion (never auto-advances).
- Marks `timer_notified_at` atomically so each cycle alerts idempotently once.

Deployment note:
    Designed for `--workers 1` (single-node self-hosted default per INTENT.md §3).
    If ever deployed with `--workers > 1` on PostgreSQL, replace the selection query
    with `SELECT ... FOR UPDATE SKIP LOCKED` or run this worker as a dedicated process.
"""

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import selectinload

from app.database import async_session_maker
from app.events import (
    EventPublisher,
    InMemoryWebSocketPublisher,
    PushTarget,
    dispatch_push_isolated,
)
from app.models import Appliance
from app.schemas import ApplianceOut

logger = logging.getLogger(__name__)

SWEEP_INTERVAL_SECONDS = 30


async def sweep_expired_timers(
    session_factory: Optional[async_sessionmaker[AsyncSession]] = None,
    *,
    now: Optional[datetime] = None,
    publisher: Optional[EventPublisher] = None,
) -> int:
    """Find elapsed running appliances, claim timer_notified_at idempotently, and emit alerts.

    Returns the number of appliances notified in this sweep.
    """
    factory = session_factory or async_session_maker
    event_publisher = publisher or InMemoryWebSocketPublisher(session_factory=factory)
    check_now = now or datetime.now(timezone.utc)

    ws_events: list[tuple] = []
    push_targets: list[PushTarget] = []

    async with factory() as session:
        stmt = (
            select(Appliance)
            .options(selectinload(Appliance.updated_by_member))
            .where(
                Appliance.current_state == "running",
                Appliance.timer_ends_at.is_not(None),
                Appliance.timer_ends_at <= check_now,
                Appliance.timer_notified_at.is_(None),
            )
        )
        candidates = list((await session.execute(stmt)).scalars().all())
        if not candidates:
            return 0

        for appliance in candidates:
            # Conditional update guarantees exactly-once notification per running cycle.
            claim_stmt = (
                update(Appliance)
                .where(
                    Appliance.id == appliance.id,
                    Appliance.current_state == "running",
                    Appliance.timer_notified_at.is_(None),
                )
                .values(timer_notified_at=check_now)
            )
            result = await session.execute(claim_stmt)
            if result.rowcount != 1:
                continue

            appliance.timer_notified_at = check_now
            ws_events.append(
                (
                    appliance.household_id,
                    "APPLIANCE_STATE_CHANGED",
                    ApplianceOut.model_validate(appliance).model_dump(mode="json"),
                )
            )
            push_targets.append(
                PushTarget(
                    kind="appliance_timer_complete",
                    household_id=appliance.household_id,
                    appliance_id=appliance.id,
                    appliance_name=appliance.name,
                    to_state=appliance.get_next_state(),
                )
            )

        if not ws_events:
            await session.rollback()
            return 0

        await session.commit()

    for household_id, event_name, payload in ws_events:
        await event_publisher.publish_ws(household_id, event_name, payload)

    if push_targets:
        await dispatch_push_isolated(tuple(push_targets), session_factory=factory)

    return len(ws_events)


async def run_timer_sweeper(
    interval_seconds: float = SWEEP_INTERVAL_SECONDS,
    session_factory: Optional[async_sessionmaker[AsyncSession]] = None,
) -> None:
    """Periodic background loop started in FastAPI lifespan and cancelled on shutdown."""
    logger.info("Starting appliance timer sweeper (interval=%ss)", interval_seconds)
    try:
        while True:
            try:
                count = await sweep_expired_timers(session_factory=session_factory)
                if count:
                    logger.info("Timer sweeper alerted %s expired appliance(s)", count)
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Appliance timer sweeper iteration failed")
            await asyncio.sleep(interval_seconds)
    except asyncio.CancelledError:
        logger.info("Appliance timer sweeper stopped")
        raise
