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
import time
from datetime import datetime, timezone
from typing import Callable, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import selectinload

from app.config import settings
from app.database import async_session_maker
from app.events import (
    EventPublisher,
    InMemoryWebSocketPublisher,
    PushTarget,
    dispatch_push_isolated,
)
from app.models import Appliance
from app.schemas import ApplianceOut
from app.workers.daemon_runtime import (
    DaemonRuntimeStatus,
    check_clock_sanity,
    compute_backoff_seconds,
    daemon_runtime,
    detect_wake_gap,
)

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
    *,
    stop_event: Optional[asyncio.Event] = None,
    wake_gap_threshold_seconds: Optional[float] = None,
    max_backward_skew_seconds: Optional[float] = None,
    wall_clock: Optional[Callable[[], float]] = None,
    mono_clock: Optional[Callable[[], float]] = None,
    runtime: Optional[DaemonRuntimeStatus] = None,
) -> None:
    """Periodic background loop with sleep/wake catch-up, clock guard, and backoff."""
    wall_fn = wall_clock or time.time
    mono_fn = mono_clock or time.monotonic
    status = runtime or daemon_runtime
    wake_threshold = (
        settings.WAKE_GAP_THRESHOLD_SECONDS
        if wake_gap_threshold_seconds is None
        else wake_gap_threshold_seconds
    )
    skew_tolerance = (
        settings.CLOCK_BACKWARD_SKEW_SECONDS
        if max_backward_skew_seconds is None
        else max_backward_skew_seconds
    )
    stopper = stop_event or asyncio.Event()

    prev_wall = wall_fn()
    prev_mono = mono_fn()
    consecutive_failures = 0

    logger.info(
        "Starting appliance timer sweeper (interval=%ss wake_threshold=%ss skew_tolerance=%ss)",
        interval_seconds,
        wake_threshold,
        skew_tolerance,
    )
    try:
        while not stopper.is_set():
            curr_wall = wall_fn()
            curr_mono = mono_fn()

            if not check_clock_sanity(
                prev_wall,
                curr_wall,
                max_backward_skew_seconds=skew_tolerance,
            ):
                logger.warning(
                    "Backward wall-clock jump detected (prev=%.3f curr=%.3f skew=%.3fs); skipping sweep tick safely",
                    prev_wall,
                    curr_wall,
                    prev_wall - curr_wall,
                )
                prev_wall = curr_wall
                prev_mono = curr_mono
                sleep_seconds = interval_seconds
            else:
                if detect_wake_gap(
                    prev_wall,
                    curr_wall,
                    prev_mono,
                    curr_mono,
                    threshold_seconds=wake_threshold,
                ):
                    wake_dt = datetime.fromtimestamp(curr_wall, tz=timezone.utc)
                    status.record_wake(now=wake_dt)
                    logger.info(
                        "System wake gap detected (wall_delta=%.1fs mono_delta=%.1fs threshold=%.1fs); running immediate catch-up sweep",
                        curr_wall - prev_wall,
                        curr_mono - prev_mono,
                        wake_threshold,
                    )

                prev_wall = curr_wall
                prev_mono = curr_mono
                sweep_dt = datetime.fromtimestamp(curr_wall, tz=timezone.utc)

                try:
                    count = await sweep_expired_timers(
                        session_factory=session_factory,
                        now=sweep_dt,
                    )
                    consecutive_failures = 0
                    status.record_sweep_success(now=sweep_dt)
                    if count:
                        logger.info("Timer sweeper alerted %s expired appliance(s)", count)
                    sleep_seconds = interval_seconds
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    consecutive_failures += 1
                    err_msg = f"{type(exc).__name__}: {exc}"
                    status.record_sweep_error(err_msg, db_ok=False)
                    sleep_seconds = compute_backoff_seconds(consecutive_failures)
                    logger.exception(
                        "Appliance timer sweeper iteration failed (failure #%s, backing off %.1fs)",
                        consecutive_failures,
                        sleep_seconds,
                    )

            try:
                await asyncio.wait_for(stopper.wait(), timeout=sleep_seconds)
                break
            except asyncio.TimeoutError:
                continue
    except asyncio.CancelledError:
        logger.info("Appliance timer sweeper cancelled")
        raise
    else:
        logger.info("Appliance timer sweeper stopped")
