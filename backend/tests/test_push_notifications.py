import uuid
from unittest.mock import MagicMock, patch
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Household, Member, PushSubscription
from app.services.push_service import (
    _build_vapid_sub_claim,
    notify_household_appliance_clean,
    notify_member_chore_assignment,
    send_push_notification,
)


async def create_test_member_and_household(db_session: AsyncSession) -> tuple[Household, Member]:
    hh = Household(name="Test House", invite_code="TEST99")
    db_session.add(hh)
    await db_session.flush()
    mem = Member(household_id=hh.id, nickname="TestMember", role="member", status="active")
    db_session.add(mem)
    await db_session.commit()
    await db_session.refresh(hh)
    await db_session.refresh(mem)
    return hh, mem


@pytest.mark.asyncio
async def test_get_vapid_public_key(client: AsyncClient):
    with patch.object(settings, "VAPID_PUBLIC_KEY", "test_public_vapid_key_123"), \
         patch.object(settings, "VAPID_PRIVATE_KEY", "test_private_vapid_key_456"):
        res = await client.get("/api/v1/push/vapid-public-key")
        assert res.status_code == 200
        assert res.json() == {"public_key": "test_public_vapid_key_123"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "public_key,private_key",
    [
        ("", ""),
        ("only_public", ""),
        ("", "only_private"),
        ("   ", "valid_private"),
        ("valid_public", "   "),
    ],
)
async def test_get_vapid_public_key_unconfigured_returns_503(
    client: AsyncClient,
    public_key: str,
    private_key: str,
):
    with patch.object(settings, "VAPID_PUBLIC_KEY", public_key), \
         patch.object(settings, "VAPID_PRIVATE_KEY", private_key):
        res = await client.get("/api/v1/push/vapid-public-key")
        assert res.status_code == 503
        body = res.json()
        assert body["code"] == "push_not_configured"
        assert "VAPID" in body["detail"]


@pytest.mark.asyncio
async def test_subscribe_unauthenticated(client: AsyncClient):
    res = await client.post(
        "/api/v1/push/subscribe",
        json={
            "endpoint": "https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB",
            "keys": {
                "p256dh": "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DKM",
                "auth": "tBHItJI5svbpez7KI4CCXg",
            },
        },
    )
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_subscribe_and_unsubscribe_push(client: AsyncClient, db_session: AsyncSession):
    # 1. Create household and member
    res = await client.post(
        "/api/v1/households",
        json={"name": "Push House", "nickname": "Alice"},
    )
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    member_id = uuid.UUID(res.json()["member"]["id"])
    household_id = uuid.UUID(res.json()["household"]["id"])

    endpoint = "https://fcm.googleapis.com/fcm/send/sample-token-12345"
    p256dh = "BFxO4u8qO9v3K6i_key"
    auth = "auth_secret_key_1"

    # 2. Subscribe with nested keys object
    sub_res = await client.post(
        "/api/v1/push/subscribe",
        json={
            "endpoint": endpoint,
            "keys": {
                "p256dh": p256dh,
                "auth": auth,
            },
        },
        headers=headers,
    )
    assert sub_res.status_code in [200, 201]

    # Verify stored in DB
    stmt = select(PushSubscription).where(PushSubscription.endpoint == endpoint)
    db_res = await db_session.execute(stmt)
    sub = db_res.scalar_one_or_none()
    assert sub is not None
    assert sub.member_id == member_id
    assert sub.household_id == household_id
    assert sub.p256dh_key == p256dh
    assert sub.auth_key == auth

    # 3. Subscribe again (updates existing subscription)
    sub_res2 = await client.post(
        "/api/v1/push/subscribe",
        json={
            "endpoint": endpoint,
            "p256dh_key": "updated_p256dh",
            "auth_key": "updated_auth",
        },
        headers=headers,
    )
    assert sub_res2.status_code in [200, 201]

    # 4. Unsubscribe
    unsub_res = await client.request(
        "DELETE",
        "/api/v1/push/unsubscribe",
        json={"endpoint": endpoint},
        headers=headers,
    )
    assert unsub_res.status_code in [200, 204]

    # Verify removed from DB
    db_res_after = await db_session.execute(stmt)
    assert db_res_after.scalar_one_or_none() is None


@pytest.mark.asyncio
async def test_push_service_missing_vapid_keys_graceful(db_session: AsyncSession):
    hh, mem = await create_test_member_and_household(db_session)

    # Missing VAPID keys shouldn't throw error
    with patch.object(settings, "VAPID_PRIVATE_KEY", ""), patch.object(settings, "VAPID_PUBLIC_KEY", ""):
        sub = PushSubscription(
            member_id=mem.id,
            household_id=hh.id,
            endpoint="https://example.com/push/123",
            p256dh_key="key",
            auth_key="auth",
        )
        db_session.add(sub)
        await db_session.commit()

        result = await send_push_notification(
            db=db_session,
            subscription=sub,
            payload={"title": "Test", "body": "Message"},
        )
        assert result is False


@pytest.mark.asyncio
async def test_push_service_dispatches_webpush(db_session: AsyncSession):
    hh, mem = await create_test_member_and_household(db_session)

    sub = PushSubscription(
        member_id=mem.id,
        household_id=hh.id,
        endpoint="https://example.com/push/active",
        p256dh_key="p256dh_sample",
        auth_key="auth_sample",
    )
    db_session.add(sub)
    await db_session.commit()

    with patch.object(settings, "VAPID_PRIVATE_KEY", "sample_private_key"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "sample_public_key"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        
        await notify_household_appliance_clean(
            db=db_session,
            household_id=hh.id,
            appliance_name="Dishwasher",
        )

        assert mock_webpush.called
        call_kwargs = mock_webpush.call_args.kwargs
        assert call_kwargs["subscription_info"]["endpoint"] == "https://example.com/push/active"
        assert "Dishwasher" in call_kwargs["data"]
        assert call_kwargs["vapid_private_key"] == "sample_private_key"
        assert call_kwargs["ttl"] == 86400
        assert call_kwargs["timeout"] == 10.0


@pytest.mark.asyncio
async def test_push_service_strips_keys_and_normalizes_sub_claim(db_session: AsyncSession):
    hh, mem = await create_test_member_and_household(db_session)

    sub = PushSubscription(
        member_id=mem.id,
        household_id=hh.id,
        endpoint="https://example.com/push/normalize",
        p256dh_key="p256dh_sample",
        auth_key="auth_sample",
    )
    db_session.add(sub)
    await db_session.commit()

    with patch.object(settings, "VAPID_PRIVATE_KEY", "  priv_key_trimmed  "), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "  pub_key_trimmed  "), \
         patch.object(settings, "VAPID_CLAIMS_EMAIL", "mailto:ops@example.com"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        sent = await send_push_notification(
            db=db_session,
            subscription=sub,
            payload={"title": "Test", "body": "Message"},
        )
        assert sent is True
        kwargs = mock_webpush.call_args.kwargs
        assert kwargs["vapid_private_key"] == "priv_key_trimmed"
        assert kwargs["vapid_claims"]["sub"] == "mailto:ops@example.com"
        assert kwargs["ttl"] == 86400
        assert kwargs["timeout"] == 10.0


def test_default_vapid_sub_claim_is_apns_compatible():
    from py_vapid import _check_sub
    from app.config import Settings

    default_sub = _build_vapid_sub_claim(Settings(_env_file=None).VAPID_CLAIMS_EMAIL)
    assert default_sub.startswith(("mailto:", "https://"))
    assert ".local" not in default_sub
    assert "localhost" not in default_sub
    assert _check_sub(default_sub) is True
    assert _build_vapid_sub_claim("https://github.com") == "https://github.com"
    assert _check_sub(_build_vapid_sub_claim("https://github.com")) is True
    assert _build_vapid_sub_claim("HTTPS://Example.COM/") == "https://example.com"
    assert _check_sub(_build_vapid_sub_claim("HTTPS://Example.COM/")) is True
    assert _build_vapid_sub_claim("ops@example.com") == "mailto:ops@example.com"
    assert _check_sub(_build_vapid_sub_claim("ops@example.com")) is True
    assert _build_vapid_sub_claim("MAILTO:ops@example.com") == "mailto:ops@example.com"
    assert _check_sub(_build_vapid_sub_claim("MAILTO:ops@example.com")) is True


@pytest.mark.parametrize(
    "invalid_sub",
    [
        "",
        "   ",
        "mailto:",
        "mailto:   ",
        "http://example.com",
        "HTTP://example.com",
        "https://github.com/sabetsain/chore-tracking",
        "https://example.com?a=1",
        "https://example.com#frag",
        "https://example.com:8443",
        "https://",
    ],
)
def test_build_vapid_sub_claim_rejects_invalid_values(invalid_sub: str):
    with pytest.raises(ValueError):
        _build_vapid_sub_claim(invalid_sub)


@pytest.mark.asyncio
async def test_push_service_whitespace_vapid_keys_skipped(db_session: AsyncSession):
    hh, mem = await create_test_member_and_household(db_session)

    sub = PushSubscription(
        member_id=mem.id,
        household_id=hh.id,
        endpoint="https://example.com/push/whitespace",
        p256dh_key="key",
        auth_key="auth",
    )
    db_session.add(sub)
    await db_session.commit()

    with patch.object(settings, "VAPID_PRIVATE_KEY", "   "), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "pub"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        sent = await send_push_notification(
            db=db_session,
            subscription=sub,
            payload={"title": "Test", "body": "Message"},
        )
        assert sent is False
        assert not mock_webpush.called


@pytest.mark.asyncio
async def test_push_service_removes_expired_subscription_on_410(db_session: AsyncSession):
    from pywebpush import WebPushException

    hh, mem = await create_test_member_and_household(db_session)

    sub = PushSubscription(
        member_id=mem.id,
        household_id=hh.id,
        endpoint="https://example.com/push/expired",
        p256dh_key="p256dh_sample",
        auth_key="auth_sample",
    )
    db_session.add(sub)
    await db_session.commit()

    mock_response = MagicMock()
    mock_response.status_code = 410
    mock_error = WebPushException("Push subscription has expired", response=mock_response)

    with patch.object(settings, "VAPID_PRIVATE_KEY", "sample_private_key"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "sample_public_key"), \
         patch("app.services.push_service.webpush", side_effect=mock_error):
        
        await send_push_notification(
            db=db_session,
            subscription=sub,
            payload={"title": "Test", "body": "Expired"},
        )

        # Verify subscription was deleted from DB
        stmt = select(PushSubscription).where(PushSubscription.endpoint == "https://example.com/push/expired")
        res = await db_session.execute(stmt)
        assert res.scalar_one_or_none() is None


@pytest.mark.asyncio
async def test_appliance_clean_triggers_push_dispatch(client: AsyncClient, db_session: AsyncSession):
    res = await client.post(
        "/api/v1/households",
        json={"name": "Push Trigger House", "nickname": "Alice"},
    )
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    household_id = uuid.UUID(res.json()["household"]["id"])
    member_id = uuid.UUID(res.json()["member"]["id"])

    # Add push subscription
    sub = PushSubscription(
        member_id=member_id,
        household_id=household_id,
        endpoint="https://example.com/push/user-alice",
        p256dh_key="p256dh_alice",
        auth_key="auth_alice",
    )
    db_session.add(sub)
    await db_session.commit()

    # Get washing machine
    appliances_res = await client.get("/api/v1/appliances", headers=headers)
    washer = next(a for a in appliances_res.json() if a["type"] == "washer")
    washer_id = washer["id"]

    # Transition washer to running
    await client.post(
        f"/api/v1/appliances/{washer_id}/state",
        json={"to_state": "running", "timer_duration_minutes": 45},
        headers=headers,
    )

    with patch.object(settings, "VAPID_PRIVATE_KEY", "sample_private_key"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "sample_public_key"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        
        # Transition running -> clean_needs_emptying
        finish_res = await client.post(
            f"/api/v1/appliances/{washer_id}/state",
            json={"to_state": "clean_needs_emptying"},
            headers=headers,
        )
        assert finish_res.status_code == 200
        assert mock_webpush.called
        data_str = mock_webpush.call_args.kwargs["data"]
        assert "Washer" in data_str or "clean" in data_str.lower()


@pytest.mark.asyncio
async def test_chore_assignment_triggers_push_notification(client: AsyncClient, db_session: AsyncSession):
    res = await client.post(
        "/api/v1/households",
        json={"name": "Chore Push House", "nickname": "Alice"},
    )
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    household_id = uuid.UUID(res.json()["household"]["id"])
    member_id = uuid.UUID(res.json()["member"]["id"])

    # Create chore
    await client.post(
        "/api/v1/chores",
        json={"title": "Take Out Trash", "effort_weight": 1},
        headers=headers,
    )

    # Add push subscription for Alice
    sub = PushSubscription(
        member_id=member_id,
        household_id=household_id,
        endpoint="https://example.com/push/user-alice-chore",
        p256dh_key="p256dh_chore",
        auth_key="auth_chore",
    )
    db_session.add(sub)
    await db_session.commit()

    # Activate rotation
    await client.post("/api/v1/chores/rotation/activate", headers=headers)

    with patch.object(settings, "VAPID_PRIVATE_KEY", "sample_private_key"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "sample_public_key"), \
         patch("app.services.push_service.webpush") as mock_webpush:
        
        # Request assignments for week (generates new assignments)
        assign_res = await client.get(
            "/api/v1/chores/assignments?week_start_date=2026-10-04",
            headers=headers,
        )
        assert assign_res.status_code == 200
        assert mock_webpush.called
        data_str = mock_webpush.call_args.kwargs["data"]
        assert "Trash" in data_str or "chore" in data_str.lower()


@pytest.mark.asyncio
async def test_push_unsubscribe_requires_endpoint_or_all_flag(
    client: AsyncClient, db_session: AsyncSession
):
    res = await client.post("/api/v1/households", json={"name": "Unsub House", "nickname": "Alice"})
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    hh_id = uuid.UUID(res.json()["household"]["id"])
    mem_id = uuid.UUID(res.json()["member"]["id"])

    db_session.add_all(
        [
            PushSubscription(
                member_id=mem_id,
                household_id=hh_id,
                endpoint="https://push.test/d1",
                p256dh_key="k1",
                auth_key="a1",
            ),
            PushSubscription(
                member_id=mem_id,
                household_id=hh_id,
                endpoint="https://push.test/d2",
                p256dh_key="k2",
                auth_key="a2",
            ),
        ]
    )
    await db_session.commit()

    # Empty DELETE rejected with 400 (does not wipe devices)
    bad = await client.delete("/api/v1/push/unsubscribe", headers=headers)
    assert bad.status_code == 400
    remaining = (
        await db_session.execute(select(PushSubscription).where(PushSubscription.member_id == mem_id))
    ).scalars().all()
    assert len(remaining) == 2

    # Specific endpoint deletes only that device
    one = await client.request(
        "DELETE",
        "/api/v1/push/unsubscribe",
        json={"endpoint": "https://push.test/d1"},
        headers=headers,
    )
    assert one.status_code == 204
    remaining = (
        await db_session.execute(select(PushSubscription).where(PushSubscription.member_id == mem_id))
    ).scalars().all()
    assert [s.endpoint for s in remaining] == ["https://push.test/d2"]

    # ?all=true deletes all remaining devices for caller
    all_del = await client.delete("/api/v1/push/unsubscribe?all=true", headers=headers)
    assert all_del.status_code == 204
    remaining = (
        await db_session.execute(select(PushSubscription).where(PushSubscription.member_id == mem_id))
    ).scalars().all()
    assert len(remaining) == 0


def test_appliance_push_payload_includes_id_and_to_state():
    from app.services.push_service import create_appliance_payload, create_appliance_timer_payload

    app_id = uuid.uuid4()
    p1 = create_appliance_payload("Washer", appliance_id=app_id, to_state="empty")
    assert p1["data"]["appliance_id"] == str(app_id)
    assert p1["data"]["to_state"] == "empty"

    p2 = create_appliance_timer_payload("Dryer", appliance_id=app_id, to_state="needs_attention")
    assert p2["data"]["appliance_id"] == str(app_id)
    assert p2["data"]["to_state"] == "needs_attention"


@pytest.mark.asyncio
async def test_dispatch_push_isolated_batches_410_cleanup(db_session: AsyncSession):
    from pywebpush import WebPushException
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from app.events import PushTarget, dispatch_push_isolated

    hh, mem = await create_test_member_and_household(db_session)
    db_session.add_all(
        [
            PushSubscription(
                member_id=mem.id,
                household_id=hh.id,
                endpoint="https://push.test/expired-1",
                p256dh_key="k1",
                auth_key="a1",
            ),
            PushSubscription(
                member_id=mem.id,
                household_id=hh.id,
                endpoint="https://push.test/valid-1",
                p256dh_key="k2",
                auth_key="a2",
            ),
        ]
    )
    await db_session.commit()

    def fake_webpush(subscription_info, **kwargs):
        if "expired-1" in subscription_info["endpoint"]:
            resp = MagicMock()
            resp.status_code = 410
            raise WebPushException("Gone", response=resp)
        return True

    test_factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )

    with patch.object(settings, "VAPID_PRIVATE_KEY", "priv"), \
         patch.object(settings, "VAPID_PUBLIC_KEY", "pub"), \
         patch("app.services.push_service.webpush", side_effect=fake_webpush):
        await dispatch_push_isolated(
            (
                PushTarget(
                    kind="appliance_clean",
                    household_id=hh.id,
                    appliance_name="Washer",
                    to_state="empty",
                ),
            ),
            session_factory=test_factory,
        )

    hh_id = hh.id
    db_session.expire_all()
    remaining = (
        await db_session.execute(select(PushSubscription).where(PushSubscription.household_id == hh_id))
    ).scalars().all()
    assert [s.endpoint for s in remaining] == ["https://push.test/valid-1"]


