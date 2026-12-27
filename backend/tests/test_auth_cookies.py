from datetime import datetime, timedelta, timezone

import pytest
from httpx import ASGITransport, AsyncClient
from jose import jwt

from app.config import settings
from app.main import app
from app.security import create_access_token


def _find_session_set_cookie(response) -> str:
    cookies = response.headers.get_list("set-cookie")
    for header in cookies:
        if header.startswith(f"{settings.SESSION_COOKIE_NAME}="):
            return header
    raise AssertionError(
        f"Expected Set-Cookie for {settings.SESSION_COOKIE_NAME}, got: {cookies}"
    )


@pytest.mark.asyncio
async def test_create_household_sets_httponly_session_cookie_and_persists_without_bearer(
    client: AsyncClient,
):
    res = await client.post(
        "/api/v1/households",
        json={"name": "Cookie Flat", "nickname": "Alice", "pin": "1234"},
    )
    assert res.status_code == 201
    set_cookie = _find_session_set_cookie(res)
    lower = set_cookie.lower()
    assert "httponly" in lower
    assert "samesite=lax" in lower
    assert "path=/" in lower
    assert f"max-age={settings.ACCESS_TOKEN_EXPIRE_DAYS * 86400}" in lower
    assert "secure" not in lower  # plain HTTP test client

    cookie_value = res.cookies.get(settings.SESSION_COOKIE_NAME)
    assert cookie_value

    # Authenticate strictly with cookie (no Authorization header)
    me_res = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: cookie_value},
    )
    assert me_res.status_code == 200
    assert me_res.json()["nickname"] == "Alice"
    assert me_res.json()["household"]["name"] == "Cookie Flat"

    # Protected household resources work with cookie alone
    appliances_res = await client.get(
        "/api/v1/appliances",
        cookies={settings.SESSION_COOKIE_NAME: cookie_value},
    )
    assert appliances_res.status_code == 200

    # WS ticket minting works with cookie alone
    ticket_res = await client.post(
        "/api/v1/ws/ticket",
        cookies={settings.SESSION_COOKIE_NAME: cookie_value},
    )
    assert ticket_res.status_code == 200
    assert "ticket" in ticket_res.json()


@pytest.mark.asyncio
async def test_join_and_login_set_session_cookie(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Join Cookie House", "nickname": "Alice"},
    )
    assert create_res.status_code == 201
    invite_code = create_res.json()["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Bob", "pin": "4321"},
    )
    assert join_res.status_code == 200
    bob_cookie = join_res.cookies.get(settings.SESSION_COOKIE_NAME)
    assert bob_cookie
    assert "httponly" in _find_session_set_cookie(join_res).lower()

    # Clear client cookie jar to verify login independently
    client.cookies.clear()
    login_res = await client.post(
        "/api/v1/auth/login",
        json={"invite_code": invite_code, "nickname": "Bob", "pin": "4321"},
    )
    assert login_res.status_code == 200
    login_cookie = login_res.cookies.get(settings.SESSION_COOKIE_NAME)
    assert login_cookie
    assert "httponly" in _find_session_set_cookie(login_res).lower()

    client.cookies.clear()
    me_res = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: login_cookie},
    )
    assert me_res.status_code == 200
    assert me_res.json()["nickname"] == "Bob"


@pytest.mark.asyncio
async def test_session_cookie_secure_flag_follows_https_proxy_header(client: AsyncClient):
    res = await client.post(
        "/api/v1/households",
        json={"name": "HTTPS House", "nickname": "Alice"},
        headers={"X-Forwarded-Proto": "https"},
    )
    assert res.status_code == 201
    set_cookie = _find_session_set_cookie(res).lower()
    assert "secure" in set_cookie
    assert "httponly" in set_cookie

    logout_res = await client.post(
        "/api/v1/auth/logout",
        headers={"X-Forwarded-Proto": "https"},
    )
    assert logout_res.status_code == 204
    logout_cookie = _find_session_set_cookie(logout_res).lower()
    assert "secure" in logout_cookie


@pytest.mark.asyncio
async def test_session_cookie_secure_flag_respects_explicit_setting(
    client: AsyncClient, monkeypatch
):
    monkeypatch.setattr(settings, "SESSION_COOKIE_SECURE", True)
    res = await client.post(
        "/api/v1/households",
        json={"name": "Forced Secure House", "nickname": "Alice"},
    )
    assert res.status_code == 201
    assert "secure" in _find_session_set_cookie(res).lower()


@pytest.mark.asyncio
async def test_sliding_session_refresh_reissues_expiring_cookie_only(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Sliding House", "nickname": "Alice"},
    )
    assert create_res.status_code == 201
    member_id = create_res.json()["member"]["id"]
    hh_id = create_res.json()["household"]["id"]
    fresh_cookie = create_res.cookies.get(settings.SESSION_COOKIE_NAME)

    # Fresh token should NOT be unnecessarily reissued
    client.cookies.clear()
    fresh_me = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: fresh_cookie},
    )
    assert fresh_me.status_code == 200
    assert not any(
        h.startswith(f"{settings.SESSION_COOKIE_NAME}=")
        for h in fresh_me.headers.get_list("set-cookie")
    )

    # Token older than half its lifetime (e.g. 5 days left out of 30) IS refreshed
    expiring_token = create_access_token(
        data={"sub": member_id, "household_id": hh_id, "role": "admin"},
        expires_delta=timedelta(days=5),
    )
    expiring_me = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: expiring_token},
    )
    assert expiring_me.status_code == 200
    set_cookie = _find_session_set_cookie(expiring_me)
    assert "httponly" in set_cookie.lower()

    refreshed_token = expiring_me.cookies.get(settings.SESSION_COOKIE_NAME)
    assert refreshed_token
    assert refreshed_token != expiring_token
    decoded = jwt.decode(
        refreshed_token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM]
    )
    remaining = datetime.fromtimestamp(decoded["exp"], tz=timezone.utc) - datetime.now(
        timezone.utc
    )
    assert remaining > timedelta(days=settings.ACCESS_TOKEN_EXPIRE_DAYS - 1)


@pytest.mark.asyncio
async def test_legacy_bearer_token_migrates_to_httponly_cookie_on_get_me(
    client: AsyncClient,
):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Migration House", "nickname": "Alice"},
    )
    bearer_token = create_res.json()["access_token"]
    client.cookies.clear()

    me_res = await client.get(
        "/api/v1/members/me",
        headers={"Authorization": f"Bearer {bearer_token}"},
    )
    assert me_res.status_code == 200
    assert "httponly" in _find_session_set_cookie(me_res).lower()
    migrated_cookie = me_res.cookies.get(settings.SESSION_COOKIE_NAME)
    assert migrated_cookie

    # Subsequent request with ONLY the migrated cookie succeeds
    client.cookies.clear()
    me_after = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: migrated_cookie},
    )
    assert me_after.status_code == 200
    assert me_after.json()["nickname"] == "Alice"


@pytest.mark.asyncio
async def test_invalid_cookie_returns_401_and_bearer_takes_precedence(
    client: AsyncClient,
):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Precedence House", "nickname": "Alice"},
    )
    valid_token = create_res.json()["access_token"]
    client.cookies.clear()

    bad = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: "invalid.jwt.cookie"},
    )
    assert bad.status_code == 401

    ok = await client.get(
        "/api/v1/members/me",
        cookies={settings.SESSION_COOKIE_NAME: "invalid.jwt.cookie"},
        headers={"Authorization": f"Bearer {valid_token}"},
    )
    assert ok.status_code == 200
    assert ok.json()["nickname"] == "Alice"


@pytest.mark.asyncio
async def test_logout_clears_cookie_and_full_cookie_user_flow(db_session):
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
    from app.database import get_db
    from app.events import get_push_session_factory

    test_session_factory = async_sessionmaker(
        bind=db_session.bind,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async def override_get_db():
        yield db_session

    def override_get_push_session_factory():
        return test_session_factory

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_push_session_factory] = override_get_push_session_factory
    try:
        # Step 1: Device joins/creates a house using default cookie jar
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        ) as device:
            create_res = await device.post(
                "/api/v1/households",
                json={"name": "Flow House", "nickname": "Admin"},
            )
            assert create_res.status_code == 201
            invite_code = create_res.json()["household"]["invite_code"]
            saved_cookie_jar = device.cookies.jar

        # Step 2: Simulate full browser restart / new session with only persisted cookie jar
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            cookies=saved_cookie_jar,
        ) as restarted_device:
            me_res = await restarted_device.get("/api/v1/members/me")
            assert me_res.status_code == 200
            assert me_res.json()["household"]["name"] == "Flow House"

            chore_res = await restarted_device.post(
                "/api/v1/chores",
                json={
                    "title": "Sweep Porch",
                    "effort_weight": 2,
                    "completion_type": "single_weekly",
                },
            )
            assert chore_res.status_code == 201

            members_res = await restarted_device.get("/api/v1/members")
            assert members_res.status_code == 200
            assert len(members_res.json()) == 1

            # Step 3: Second roommate joins on their own persistent device
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://test",
            ) as bob_device:
                join_res = await bob_device.post(
                    "/api/v1/households/join",
                    json={"invite_code": invite_code, "nickname": "Bob"},
                )
                assert join_res.status_code == 200
                bob_id = join_res.json()["member"]["id"]

                bob_me = await bob_device.get("/api/v1/members/me")
                assert bob_me.status_code == 200
                assert bob_me.json()["nickname"] == "Bob"

                # Admin deletes Bob -> Bob's persisted cookie immediately stops working
                del_res = await restarted_device.delete(f"/api/v1/members/{bob_id}")
                assert del_res.status_code == 204

                bob_after_delete = await bob_device.get("/api/v1/members/me")
                assert bob_after_delete.status_code == 401

            # Step 4: Admin logs out -> cookie is cleared
            logout_res = await restarted_device.post("/api/v1/auth/logout")
            assert logout_res.status_code == 204
            logout_cookie = _find_session_set_cookie(logout_res).lower()
            assert "max-age=0" in logout_cookie

            after_logout = await restarted_device.get("/api/v1/members/me")
            assert after_logout.status_code == 401
    finally:
        app.dependency_overrides.clear()
