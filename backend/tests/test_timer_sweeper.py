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
