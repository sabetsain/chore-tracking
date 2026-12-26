import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_login_with_household_id_and_correct_pin(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Auth Flat", "nickname": "Alice", "pin": "5678"},
    )
    assert create_res.status_code == 201
    hh_id = create_res.json()["household"]["id"]

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Alice", "pin": "5678"},
    )
    assert login_res.status_code == 200
    data = login_res.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["member"]["nickname"] == "Alice"
    assert data["household"]["id"] == hh_id


@pytest.mark.asyncio
async def test_login_with_invite_code_and_correct_pin(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Invite Code Flat", "nickname": "Bob", "pin": "9999"},
    )
    assert create_res.status_code == 201
    invite_code = create_res.json()["household"]["invite_code"]

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"invite_code": invite_code, "nickname": "Bob", "pin": "9999"},
    )
    assert login_res.status_code == 200
    data = login_res.json()
    assert "access_token" in data
    assert data["member"]["nickname"] == "Bob"


@pytest.mark.asyncio
async def test_login_without_pin_for_unprotected_member(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "No Pin Flat", "nickname": "Charlie"},
    )
    assert create_res.status_code == 201
    hh_id = create_res.json()["household"]["id"]

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Charlie"},
    )
    assert login_res.status_code == 200
    assert "access_token" in login_res.json()


@pytest.mark.asyncio
async def test_login_with_incorrect_pin(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Wrong Pin Flat", "nickname": "Dave", "pin": "1111"},
    )
    assert create_res.status_code == 201
    hh_id = create_res.json()["household"]["id"]

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Dave", "pin": "2222"},
    )
    assert login_res.status_code == 401
    assert "invalid" in login_res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_login_missing_pin_when_required(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Missing Pin Flat", "nickname": "Eve", "pin": "1234"},
    )
    assert create_res.status_code == 201
    hh_id = create_res.json()["household"]["id"]

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Eve"},
    )
    assert login_res.status_code == 401


@pytest.mark.asyncio
async def test_get_current_member_me_authenticated(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Me Test Flat", "nickname": "Frank"},
    )
    assert create_res.status_code == 201
    token = create_res.json()["access_token"]
    hh_id = create_res.json()["household"]["id"]

    me_res = await client.get(
        "/api/v1/members/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["nickname"] == "Frank"
    assert me_data["role"] == "admin"
    assert me_data["status"] == "active"
    assert me_data["household"]["id"] == hh_id
    assert me_data["household"]["name"] == "Me Test Flat"


@pytest.mark.asyncio
async def test_get_current_member_me_unauthenticated(client: AsyncClient):
    response = await client.get("/api/v1/members/me")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_get_current_member_me_invalid_token(client: AsyncClient):
    response = await client.get(
        "/api/v1/members/me",
        headers={"Authorization": "Bearer not.a.valid.jwt.token"},
    )
    assert response.status_code == 401


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    from app.services.household_service import reset_login_rate_limiter

    reset_login_rate_limiter()
    yield
    reset_login_rate_limiter()


@pytest.mark.asyncio
async def test_login_uniform_401_prevents_enumeration(client: AsyncClient):
    import uuid

    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Enum Guard House", "nickname": "Alice", "pin": "1234"},
    )
    hh_id = create_res.json()["household"]["id"]

    unknown_hh = await client.post(
        "/api/v1/auth/login",
        json={"household_id": str(uuid.uuid4()), "nickname": "Alice", "pin": "1234"},
    )
    unknown_member = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Ghost", "pin": "1234"},
    )
    wrong_pin = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Alice", "pin": "9999"},
    )

    for res in (unknown_hh, unknown_member, wrong_pin):
        assert res.status_code == 401
        assert res.json()["detail"] == "Invalid credentials"
        assert res.headers.get("www-authenticate") == "Bearer"


@pytest.mark.asyncio
async def test_login_rate_limit_scoped_per_member_and_ip(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Rate Limit House", "nickname": "Alice", "pin": "1234"},
    )
    hh_id = create_res.json()["household"]["id"]
    invite_code = create_res.json()["household"]["invite_code"]

    await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Bob", "pin": "4321"},
    )

    for _ in range(5):
        r = await client.post(
            "/api/v1/auth/login",
            json={"household_id": hh_id, "nickname": "Alice", "pin": "0000"},
        )
        assert r.status_code == 401

    # 6th attempt for Alice is rate limited (429 with Retry-After)
    limited = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Alice", "pin": "1234"},
    )
    assert limited.status_code == 429
    assert int(limited.headers["retry-after"]) >= 1

    # Bob in the same household is NOT blocked
    bob_ok = await client.post(
        "/api/v1/auth/login",
        json={"household_id": hh_id, "nickname": "Bob", "pin": "4321"},
    )
    assert bob_ok.status_code == 200


@pytest.mark.asyncio
async def test_jwt_mismatched_or_missing_household_id_rejected(client: AsyncClient):
    import uuid
    from app.security import create_access_token

    create_res = await client.post(
        "/api/v1/households",
        json={"name": "JWT HH House", "nickname": "Alice"},
    )
    member_id = create_res.json()["member"]["id"]

    wrong_hh_token = create_access_token(
        {"sub": member_id, "household_id": str(uuid.uuid4()), "role": "admin"}
    )
    r1 = await client.get(
        "/api/v1/members/me",
        headers={"Authorization": f"Bearer {wrong_hh_token}"},
    )
    assert r1.status_code == 401
    assert "household" in r1.json()["detail"].lower()

    missing_hh_token = create_access_token({"sub": member_id, "role": "admin"})
    r2 = await client.get(
        "/api/v1/members/me",
        headers={"Authorization": f"Bearer {missing_hh_token}"},
    )
    assert r2.status_code == 401


@pytest.mark.asyncio
async def test_get_db_rolls_back_on_exception(monkeypatch):
    from unittest.mock import AsyncMock
    from app import database

    fake_session = AsyncMock()
    fake_session.__aenter__.return_value = fake_session
    fake_session.__aexit__.return_value = False
    monkeypatch.setattr(database, "async_session_maker", lambda: fake_session)

    gen = database.get_db()
    yielded = await gen.__anext__()
    assert yielded is fake_session

    with pytest.raises(RuntimeError, match="boom"):
        await gen.athrow(RuntimeError("boom"))

    fake_session.rollback.assert_awaited_once()


def test_settings_rejects_default_jwt_secret_in_production():
    from app.config import DEFAULT_DEV_JWT_SECRET, Settings

    # Default development mode allows default secret
    dev = Settings(ENVIRONMENT="development", JWT_SECRET=DEFAULT_DEV_JWT_SECRET)
    assert dev.ENVIRONMENT == "development"

    # Non-development rejects default secret
    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(ENVIRONMENT="production", JWT_SECRET=DEFAULT_DEV_JWT_SECRET)

    # Non-development succeeds with custom secret
    prod = Settings(ENVIRONMENT="production", JWT_SECRET="super-strong-custom-secret")
    assert prod.ENVIRONMENT == "production"

