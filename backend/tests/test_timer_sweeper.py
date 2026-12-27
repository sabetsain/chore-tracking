"""Tests for the server-side appliance timer sweeper (Blueprint 1.4, Decision 3)."""

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import settings
from app.models import Appliance, Household, Member, PushSubscription
from app.workers.timer_sweeper import sweep_expired_timers


async def _seed_timer_household(db_session: AsyncSession):
    hh = Household(name="Timer House", invite_code="TMR001")
    db_session.add(hh)
    await db_session.flush()

    member = Member(household_id=hh.id, nickname="Alice", role="admin", status="active")
    db_session.add(member)
    await db_session.flush()

    sub = PushSubscription(
        member_id=member.id,
        household_id=hh.id,
        endpoint="https://push.test/timer-alice",
        p256dh_key="k",
        auth_key="a",
    )
    db_session.add(sub)
    await db_session.commit()
    return hh, member


@pytest.mark.asyncio
async def test_timer_sweeper_alerts_once_and_holds_running_state(db_session: AsyncSession):
    hh, member = await _seed_timer_household(db_session)
    now = datetime.now(timezone.utc)

    expired = Appliance(
        household_id=hh.id,
        name="Washer",
        type="washer",
        state_step_1="empty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="running",
        timer_enabled=True,
        default_timer_minutes=45,
        timer_duration_minutes=45,
        timer_started_at=now - timedelta(minutes=50),
        timer_ends_at=now - timedelta(minutes=5),
        updated_by_member_id=member.id,
    )
    future = Appliance(
        household_id=hh.id,
        name="Dryer",
        type="dryer",
        state_step_1="empty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="running",
        timer_enabled=True,
        default_timer_minutes=45,
        timer_duration_minutes=45,
        timer_started_at=now - timedelta(minutes=5),
        timer_ends_at=now + timedelta(minutes=40),
        updated_by_member_id=member.id,
    )
    not_running = Appliance(
        household_id=hh.id,
        name="Dishwasher",
        type="dishwasher",
        state_step_1="dirty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="dirty",
        timer_enabled=True,
        default_timer_minutes=60,
        timer_ends_at=now - timedelta(minutes=10),
        updated_by_member_id=member.id,
    )
    db_session.add_all([expired, future, not_running])
    await db_session.commit()

    expired_id = expired.id
    hh_id = hh.id

    factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )
    publisher = MagicMock()
    publisher.publish_ws = AsyncMock()

    with patch.object(settings, "VAPID_PRIVATE_KEY", "priv"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "pub"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        first_count = await sweep_expired_timers(
            session_factory=factory, now=now, publisher=publisher
        )
        assert first_count == 1
        assert mock_webpush.call_count == 1
        assert "Washer" in mock_webpush.call_args.kwargs["data"]
        assert str(expired_id) in mock_webpush.call_args.kwargs["data"]
        assert "needs_attention" in mock_webpush.call_args.kwargs["data"]

        publisher.publish_ws.assert_awaited_once()
        ws_args = publisher.publish_ws.call_args.args
        assert ws_args[0] == hh_id
        assert ws_args[1] == "APPLIANCE_STATE_CHANGED"
        # Strictly holds 'running' (human-in-the-loop confirmation)
        assert ws_args[2]["current_state"] == "running"

        # Repeated sweep is idempotent (0 notifications)
        second_count = await sweep_expired_timers(
            session_factory=factory, now=now + timedelta(seconds=30), publisher=publisher
        )
        assert second_count == 0
        assert mock_webpush.call_count == 1

    db_session.expire_all()
    db_expired = await db_session.get(Appliance, expired_id)
    assert db_expired.current_state == "running"
    assert db_expired.timer_notified_at is not None


@pytest.mark.asyncio
async def test_timer_sweeper_re_alerts_after_timer_notified_at_cleared(db_session: AsyncSession):
    hh, member = await _seed_timer_household(db_session)
    now = datetime.now(timezone.utc)

    app_obj = Appliance(
        household_id=hh.id,
        name="Washer",
        type="washer",
        state_step_1="empty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="running",
        timer_enabled=True,
        timer_duration_minutes=45,
        timer_started_at=now - timedelta(minutes=50),
        timer_ends_at=now - timedelta(minutes=5),
        timer_notified_at=now - timedelta(minutes=4),
        updated_by_member_id=member.id,
    )
    db_session.add(app_obj)
    await db_session.commit()
    app_id = app_obj.id

    factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )
    publisher = MagicMock()
    publisher.publish_ws = AsyncMock()

    with patch.object(settings, "VAPID_PRIVATE_KEY", "priv"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "pub"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        # Already notified -> skipped
        assert await sweep_expired_timers(session_factory=factory, now=now, publisher=publisher) == 0
        assert mock_webpush.call_count == 0

        # Clearing timer_notified_at (new cycle) allows alerting again
        db_obj = await db_session.get(Appliance, app_id)
        db_obj.timer_notified_at = None
        await db_session.commit()

        assert await sweep_expired_timers(session_factory=factory, now=now, publisher=publisher) == 1
        assert mock_webpush.call_count == 1


@pytest.mark.asyncio
async def test_run_timer_sweeper_detects_wake_gap_and_catches_up_immediately(
    db_session: AsyncSession,
):
    import asyncio
    from app.workers.daemon_runtime import DaemonRuntimeStatus
    from app.workers.timer_sweeper import run_timer_sweeper

    hh, member = await _seed_timer_household(db_session)
    base_wall = 1_760_000_000.0
    base_dt = datetime.fromtimestamp(base_wall, tz=timezone.utc)

    # Appliance timer finishes 30 minutes after start, during a 2-hour laptop sleep.
    appliance = Appliance(
        household_id=hh.id,
        name="Washer",
        type="washer",
        state_step_1="empty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="running",
        timer_enabled=True,
        default_timer_minutes=30,
        timer_duration_minutes=30,
        timer_started_at=base_dt,
        timer_ends_at=base_dt + timedelta(minutes=30),
        updated_by_member_id=member.id,
    )
    db_session.add(appliance)
    await db_session.commit()
    app_id = appliance.id

    factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )
    runtime = DaemonRuntimeStatus()
    runtime.mark_running()
    stop_event = asyncio.Event()

    # Initial init (tick 0), tick 1 (normal, timer not elapsed), tick 2 (wake +7200s wall, +30s mono)
    wall_values = iter([base_wall, base_wall + 10.0, base_wall + 7210.0])
    mono_values = iter([100.0, 110.0, 140.0])

    observed_timeouts: list[float] = []
    real_wait_for = asyncio.wait_for
    wait_calls = 0

    async def fake_wait_for(coro, timeout=None):
        nonlocal wait_calls
        wait_calls += 1
        observed_timeouts.append(timeout)
        if wait_calls >= 2:
            stop_event.set()
            return await real_wait_for(coro, timeout=0.05)
        coro.close()
        raise asyncio.TimeoutError

    with (
        patch.object(settings, "VAPID_PRIVATE_KEY", "priv"),
        patch.object(settings, "VAPID_PUBLIC_KEY", "pub"),
        patch("app.services.push_service.webpush") as mock_webpush,
        patch("app.workers.timer_sweeper.asyncio.wait_for", side_effect=fake_wait_for),
    ):
        await run_timer_sweeper(
            interval_seconds=30.0,
            session_factory=factory,
            stop_event=stop_event,
            wake_gap_threshold_seconds=90.0,
            wall_clock=lambda: next(wall_values),
            mono_clock=lambda: next(mono_values),
            runtime=runtime,
        )

    assert mock_webpush.call_count == 1
    snap = runtime.snapshot()
    assert snap["state"] == "running"
    assert snap["ready"] is True
    assert snap["last_wake_at"] == datetime.fromtimestamp(
        base_wall + 7210.0, tz=timezone.utc
    ).isoformat()
    assert snap["last_sweep_at"] == datetime.fromtimestamp(
        base_wall + 7210.0, tz=timezone.utc
    ).isoformat()
    assert observed_timeouts == [30.0, 30.0]

    db_session.expire_all()
    db_app = await db_session.get(Appliance, app_id)
    assert db_app.current_state == "running"
    assert db_app.timer_notified_at is not None


@pytest.mark.asyncio
async def test_run_timer_sweeper_skips_backward_clock_jump_safely(
    db_session: AsyncSession,
):
    import asyncio
    from app.workers.daemon_runtime import DaemonRuntimeStatus
    from app.workers.timer_sweeper import run_timer_sweeper

    hh, member = await _seed_timer_household(db_session)
    base_wall = 1_760_000_000.0
    base_dt = datetime.fromtimestamp(base_wall, tz=timezone.utc)

    appliance = Appliance(
        household_id=hh.id,
        name="Dryer",
        type="dryer",
        state_step_1="empty",
        state_step_2="running",
        state_step_3="needs_attention",
        current_state="running",
        timer_enabled=True,
        default_timer_minutes=10,
        timer_duration_minutes=10,
        timer_started_at=base_dt - timedelta(minutes=20),
        timer_ends_at=base_dt - timedelta(minutes=10),
        updated_by_member_id=member.id,
    )
    db_session.add(appliance)
    await db_session.commit()
    app_id = appliance.id

    factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )
    runtime = DaemonRuntimeStatus()
    runtime.mark_running()
    stop_event = asyncio.Event()

    # Init at base_wall, then clock jumps backward by 120s on tick 1 -> must skip sweep
    # Tick 2 advances forward normally from the new wall clock -> sweeper stays alive and runs.
    wall_values = iter([base_wall, base_wall - 120.0, base_wall - 90.0])
    mono_values = iter([100.0, 130.0, 160.0])
    real_wait_for = asyncio.wait_for
    wait_calls = 0

    async def fake_wait_for(coro, timeout=None):
        nonlocal wait_calls
        wait_calls += 1
        if wait_calls >= 2:
            stop_event.set()
            return await real_wait_for(coro, timeout=0.05)
        coro.close()
        raise asyncio.TimeoutError

    sweep_mock = AsyncMock(return_value=0)
    with (
        patch("app.workers.timer_sweeper.sweep_expired_timers", sweep_mock),
        patch("app.workers.timer_sweeper.asyncio.wait_for", side_effect=fake_wait_for),
    ):
        await run_timer_sweeper(
            interval_seconds=30.0,
            session_factory=factory,
            stop_event=stop_event,
            max_backward_skew_seconds=5.0,
            wall_clock=lambda: next(wall_values),
            mono_clock=lambda: next(mono_values),
            runtime=runtime,
        )

    # First tick (backward jump) skipped; second tick executed normally.
    assert sweep_mock.await_count == 1
    assert runtime.state == "running"
    db_session.expire_all()
    db_app = await db_session.get(Appliance, app_id)
    assert db_app.timer_notified_at is None


@pytest.mark.asyncio
async def test_run_timer_sweeper_degraded_backoff_and_auto_recovery():
    import asyncio
    from app.workers.daemon_runtime import DaemonRuntimeStatus
    from app.workers.timer_sweeper import run_timer_sweeper

    base_wall = 1_760_000_000.0
    runtime = DaemonRuntimeStatus()
    runtime.mark_running()
    stop_event = asyncio.Event()

    # Init + 6 ticks: 5 failures (5 -> 15 -> 30 -> 60 -> 60), then 1 success (30)
    wall_values = iter([base_wall + i * 10.0 for i in range(7)])
    mono_values = iter([100.0 + i * 10.0 for i in range(7)])

    observed_timeouts: list[float] = []
    states_after_wait: list[tuple[str, bool, bool]] = []
    real_wait_for = asyncio.wait_for

    async def fake_wait_for(coro, timeout=None):
        observed_timeouts.append(timeout)
        snap = runtime.snapshot()
        states_after_wait.append((snap["state"], snap["db_ok"], snap["ready"]))
        if len(observed_timeouts) >= 6:
            stop_event.set()
            return await real_wait_for(coro, timeout=0.05)
        coro.close()
        raise asyncio.TimeoutError

    side_effects = [
        ConnectionError("db offline 1"),
        ConnectionError("db offline 2"),
        ConnectionError("db offline 3"),
        ConnectionError("db offline 4"),
        ConnectionError("db offline 5"),
        0,
    ]
    sweep_mock = AsyncMock(side_effect=side_effects)

    with (
        patch("app.workers.timer_sweeper.sweep_expired_timers", sweep_mock),
        patch("app.workers.timer_sweeper.asyncio.wait_for", side_effect=fake_wait_for),
    ):
        await run_timer_sweeper(
            interval_seconds=30.0,
            stop_event=stop_event,
            wall_clock=lambda: next(wall_values),
            mono_clock=lambda: next(mono_values),
            runtime=runtime,
        )

    assert observed_timeouts == [5.0, 15.0, 30.0, 60.0, 60.0, 30.0]
    assert states_after_wait[:5] == [("degraded", False, False)] * 5
    assert states_after_wait[5] == ("running", True, True)
    final_snap = runtime.snapshot()
    assert final_snap["state"] == "running"
    assert final_snap["db_ok"] is True
    assert final_snap["ready"] is True
    assert final_snap["last_error"] is None
    assert final_snap["last_sweep_at"] is not None

