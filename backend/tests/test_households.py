import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Appliance, Household, Member


@pytest.mark.asyncio
async def test_create_household_success(client: AsyncClient, db_session: AsyncSession):
    payload = {
        "name": "Baker Street Flat",
        "timezone": "Europe/London",
        "nickname": "Sherlock",
        "pin": "1234",
    }
    response = await client.post("/api/v1/households", json=payload)
    assert response.status_code == 201
    data = response.json()

    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert "household" in data
    assert "member" in data

    household_data = data["household"]
    assert household_data["name"] == "Baker Street Flat"
    assert household_data["timezone"] == "Europe/London"
    assert len(household_data["invite_code"]) == 6
    assert household_data["invite_code"].isalnum()
    assert household_data["invite_code"].isupper()

    member_data = data["member"]
    assert member_data["nickname"] == "Sherlock"
    assert member_data["role"] == "admin"
    assert member_data["status"] == "active"
    assert member_data["household_id"] == household_data["id"]

    # Verify database state & appliance seeding
    hh_id = uuid.UUID(household_data["id"])
    household_stmt = select(Household).where(Household.id == hh_id)
    res = await db_session.execute(household_stmt)
    hh = res.scalar_one_or_none()
    assert hh is not None

    appliances_stmt = select(Appliance).where(Appliance.household_id == hh_id)
    res = await db_session.execute(appliances_stmt)
    appliances = res.scalars().all()
    appliance_names = {app.name for app in appliances}
    assert appliance_names == {"Dishwasher", "Washer", "Dryer"}
    for app in appliances:
        if app.name == "Dishwasher":
            assert app.current_state == "dirty"
        else:
            assert app.current_state == "empty"


@pytest.mark.asyncio
async def test_create_household_without_pin(client: AsyncClient, db_session: AsyncSession):
    payload = {
        "name": "No Pin Flat",
        "nickname": "John",
    }
    response = await client.post("/api/v1/households", json=payload)
    assert response.status_code == 201
    data = response.json()

    assert data["household"]["name"] == "No Pin Flat"
    assert data["household"]["timezone"] == "UTC"
    assert data["member"]["nickname"] == "John"
    assert data["member"]["role"] == "admin"

    # Member in DB has no pin_hash
    mem_id = uuid.UUID(data["member"]["id"])
    member_stmt = select(Member).where(Member.id == mem_id)
    res = await db_session.execute(member_stmt)
    member = res.scalar_one_or_none()
    assert member is not None
    assert member.pin_hash is None


@pytest.mark.asyncio
async def test_create_household_invalid_pin(client: AsyncClient):
    payload = {
        "name": "Bad Pin House",
        "nickname": "Admin",
        "pin": "123",  # PIN must be 4 digits
    }
    response = await client.post("/api/v1/households", json=payload)
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_join_household_success(client: AsyncClient, db_session: AsyncSession):
    # First create a household
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "221B Baker St", "nickname": "Sherlock"},
    )
    assert create_res.status_code == 201
    hh = create_res.json()["household"]
    invite_code = hh["invite_code"]

    # Join as Watson
    join_payload = {
        "invite_code": invite_code,
        "nickname": "Watson",
        "pin": "4321",
    }
    response = await client.post("/api/v1/households/join", json=join_payload)
    assert response.status_code in (200, 201)
    data = response.json()

    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["member"]["nickname"] == "Watson"
    assert data["member"]["role"] == "member"
    assert data["member"]["status"] == "active"
    assert data["member"]["household_id"] == hh["id"]
    assert data["household"]["id"] == hh["id"]

    # Verify Watson is in DB
    watson_id = uuid.UUID(data["member"]["id"])
    member_stmt = select(Member).where(Member.id == watson_id)
    res = await db_session.execute(member_stmt)
    watson = res.scalar_one_or_none()
    assert watson is not None
    assert watson.pin_hash is not None


@pytest.mark.asyncio
async def test_join_household_invalid_invite_code(client: AsyncClient):
    join_payload = {
        "invite_code": "XXXXXX",
        "nickname": "Intruder",
    }
    response = await client.post("/api/v1/households/join", json=join_payload)
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


@pytest.mark.asyncio
async def test_join_household_duplicate_nickname(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Duplicate Test House", "nickname": "Sherlock"},
    )
    assert create_res.status_code == 201
    invite_code = create_res.json()["household"]["invite_code"]

    join_payload = {
        "invite_code": invite_code,
        "nickname": "Sherlock",
    }
    response = await client.post("/api/v1/households/join", json=join_payload)
    assert response.status_code == 400
    assert "already" in response.json()["detail"].lower()


@pytest.mark.asyncio
async def test_create_household_invalid_timezone_rejected(client: AsyncClient):
    payload = {
        "name": "Bad TZ House",
        "timezone": "Mars/Olympus_Mons",
        "nickname": "Astro",
    }
    response = await client.post("/api/v1/households", json=payload)
    assert response.status_code == 422


def test_get_current_week_start_invalid_tz_falls_back_to_utc(caplog):
    import logging
    from datetime import datetime, timedelta, timezone
    from app.services.chore_service import get_current_week_start

    with caplog.at_level(logging.WARNING, logger="app.services.chores.rotation"):
        ws = get_current_week_start(tz_name="Invalid/Timezone_Name")

    utc_today = datetime.now(timezone.utc).date()
    expected = utc_today - timedelta(days=(utc_today.weekday() + 1) % 7)
    assert ws == expected
    assert "falling back to UTC" in caplog.text


@pytest.mark.asyncio
async def test_update_chore_clears_description_with_explicit_null(client: AsyncClient):
    hh = await client.post("/api/v1/households", json={"name": "Null Desc", "nickname": "Owner"})
    headers = {"Authorization": f"Bearer {hh.json()['access_token']}"}

    created = await client.post(
        "/api/v1/chores",
        headers=headers,
        json={"title": "Mop", "description": "Use pine soap", "effort_weight": 2},
    )
    assert created.status_code == 201
    chore_id = created.json()["id"]
    assert created.json()["description"] == "Use pine soap"

    # Omitting description preserves it
    unchanged = await client.patch(
        f"/api/v1/chores/{chore_id}",
        headers=headers,
        json={"title": "Mop Kitchen"},
    )
    assert unchanged.status_code == 200
    assert unchanged.json()["description"] == "Use pine soap"

    # Explicit null clears it
    cleared = await client.patch(
        f"/api/v1/chores/{chore_id}",
        headers=headers,
        json={"description": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["description"] is None


@pytest.mark.asyncio
async def test_domain_error_response_shape_and_nickname_conflict_400(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Domain Err House", "nickname": "Sherlock"},
    )
    invite_code = create_res.json()["household"]["invite_code"]

    dup = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Sherlock"},
    )
    assert dup.status_code == 400
    body = dup.json()
    assert "already" in body["detail"].lower()
    assert body["code"] == "nickname_conflict"
    assert body["details"] == {}

    client.cookies.clear()
    unauth = await client.get("/api/v1/members/me")
    assert unauth.status_code == 401
    assert unauth.headers.get("www-authenticate") == "Bearer"
    assert unauth.json()["code"] == "unauthorized"


@pytest.mark.asyncio
async def test_create_chore_atomic_rollback_emits_no_events(
    client: AsyncClient, db_session: AsyncSession
):
    from unittest.mock import AsyncMock
    from app.events import UnitOfWork
    from app.models import Chore
    from app.schemas import ChoreCreate
    from app.services import chore_service

    hh = await client.post("/api/v1/households", json={"name": "Atomic House", "nickname": "Alice"})
    hh_id = uuid.UUID(hh.json()["household"]["id"])

    publisher = AsyncMock()
    uow = UnitOfWork(session=db_session, publisher=publisher)

    orig_flush = uow.flush
    flush_calls = 0

    async def fail_on_assignment_flush():
        nonlocal flush_calls
        flush_calls += 1
        await orig_flush()
        if flush_calls == 2:
            raise RuntimeError("Simulated assignment write failure")

    uow.flush = fail_on_assignment_flush  # type: ignore[method-assign]

    with pytest.raises(RuntimeError, match="Simulated assignment write failure"):
        await chore_service.create_chore(
            uow=uow,
            household_id=hh_id,
            data=ChoreCreate(title="Should Rollback", effort_weight=3),
        )

    await uow.rollback()

    chores = (
        await db_session.execute(select(Chore).where(Chore.household_id == hh_id))
    ).scalars().all()
    assert chores == []
    publisher.publish_ws.assert_not_awaited()
    publisher.schedule_push.assert_not_called()



