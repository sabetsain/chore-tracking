import time
import uuid

import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.main import app
from app.websocket import _get_ws_session_factory, _ws_tickets, reset_ws_tickets, ws_manager
from tests.conftest import MockWebSocket


@pytest.fixture(autouse=True)
def _clean_ws_tickets():
    reset_ws_tickets()
    yield
    reset_ws_tickets()


def _override_ws_factory(db_session: AsyncSession):
    factory = async_sessionmaker(
        bind=db_session.bind, class_=AsyncSession, expire_on_commit=False
    )
    app.dependency_overrides[_get_ws_session_factory] = lambda: factory
    return factory


@pytest.mark.asyncio
async def test_ws_ticket_requires_auth():
    client = TestClient(app)
    assert client.post("/api/v1/ws/ticket").status_code == 401
    assert (
        client.post(
            "/api/v1/ws/ticket",
            headers={"Authorization": "Bearer invalid.jwt.token"},
        ).status_code
        == 401
    )


@pytest.mark.asyncio
async def test_ws_connection_rejected_without_ticket():
    household_id = uuid.uuid4()
    client = TestClient(app)
    with client.websocket_connect(f"/api/v1/ws/{household_id}") as ws:
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4001


@pytest.mark.asyncio
async def test_ws_connection_rejected_with_invalid_or_expired_ticket(db_session: AsyncSession):
    _override_ws_factory(db_session)
    household_id = uuid.uuid4()
    client = TestClient(app)

    # Unknown ticket -> post-accept 4001
    with client.websocket_connect(f"/api/v1/ws/{household_id}?ticket=not-a-ticket") as ws:
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4001

    # Expired ticket -> post-accept 4001
    _ws_tickets["expired-tok"] = (household_id, uuid.uuid4(), time.monotonic() - 5)
    with client.websocket_connect(f"/api/v1/ws/{household_id}?ticket=expired-tok") as ws:
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4001


@pytest.mark.asyncio
async def test_ws_connection_rejected_for_wrong_household_4003(
    client: AsyncClient, db_session: AsyncSession, make_household
):
    _override_ws_factory(db_session)
    hh_a = await make_household(name="House A", nickname="Alice")
    hh_b = await make_household(name="House B", nickname="Bob")
    household_b_id = hh_b["household"]["id"]

    ticket_res = await client.post("/api/v1/ws/ticket", headers=hh_a["headers"])
    assert ticket_res.status_code == 200
    assert ticket_res.json()["expires_in"] == 30
    ticket = ticket_res.json()["ticket"]

    test_client = TestClient(app)
    with test_client.websocket_connect(f"/api/v1/ws/{household_b_id}?ticket={ticket}") as ws:
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4003


@pytest.mark.asyncio
async def test_ws_ticket_single_use_and_ping_pong(
    client: AsyncClient, db_session: AsyncSession, make_household
):
    _override_ws_factory(db_session)
    hh = await make_household(name="My House", nickname="Alice")
    household_id = hh["household"]["id"]

    ticket_res = await client.post("/api/v1/ws/ticket", headers=hh["headers"])
    assert ticket_res.status_code == 200
    ticket = ticket_res.json()["ticket"]

    test_client = TestClient(app)
    with test_client.websocket_connect(f"/api/v1/ws/{household_id}?ticket={ticket}") as ws:
        ws.send_text("ping")
        assert ws.receive_text() == "pong"

    # Replaying the consumed ticket fails with 4001
    with test_client.websocket_connect(f"/api/v1/ws/{household_id}?ticket={ticket}") as ws:
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4001


@pytest.mark.asyncio
async def test_ws_broadcast_appliance_state_changed(client: AsyncClient, make_household):
    hh = await make_household(name="Smart House", nickname="Alice")
    household_id = uuid.UUID(hh["household"]["id"])
    member_id = uuid.UUID(hh["member"]["id"])

    mock_ws = MockWebSocket()
    ws_manager.active_connections[household_id] = {mock_ws: member_id}

    appliances_res = await client.get("/api/v1/appliances", headers=hh["headers"])
    dishwasher = next(a for a in appliances_res.json() if a["type"] == "dishwasher")
    dishwasher_id = dishwasher["id"]

    update_res = await client.post(
        f"/api/v1/appliances/{dishwasher_id}/state",
        json={"to_state": "running", "timer_duration_minutes": 60},
        headers=hh["headers"],
    )
    assert update_res.status_code == 200

    assert len(mock_ws.messages) >= 1
    event = mock_ws.messages[-1]
    assert event["event"] == "APPLIANCE_STATE_CHANGED"
    assert event["data"]["current_state"] == "running"
    assert event["data"]["id"] == dishwasher_id

    ws_manager.disconnect(household_id, mock_ws)


@pytest.mark.asyncio
async def test_ws_broadcast_appliance_manual_confirmation_and_reset(
    client: AsyncClient, make_household
):
    """Verify human-in-the-loop manual confirmation and reset broadcast APPLIANCE_STATE_CHANGED."""
    hh = await make_household(name="Manual Confirm House", nickname="Alice")
    household_id = uuid.UUID(hh["household"]["id"])
    member_id = uuid.UUID(hh["member"]["id"])

    mock_ws = MockWebSocket()
    ws_manager.active_connections[household_id] = {mock_ws: member_id}

    appliances_res = await client.get("/api/v1/appliances", headers=hh["headers"])
    washer = next(a for a in appliances_res.json() if a["type"] == "washer")
    washer_id = washer["id"]

    # Start running with timer, then manually confirm completion, then reset
    run_res = await client.post(
        f"/api/v1/appliances/{washer_id}/state",
        headers=hh["headers"],
        json={"to_state": "running", "timer_duration_minutes": 45},
    )
    assert run_res.status_code == 200
    assert mock_ws.messages[-1]["data"]["current_state"] == "running"

    confirm_res = await client.post(
        f"/api/v1/appliances/{washer_id}/state",
        headers=hh["headers"],
        json={"to_state": "needs_attention"},
    )
    assert confirm_res.status_code == 200
    assert mock_ws.messages[-1]["event"] == "APPLIANCE_STATE_CHANGED"
    assert mock_ws.messages[-1]["data"]["current_state"] == "needs_attention"

    reset_res = await client.post(
        f"/api/v1/appliances/{washer_id}/reset",
        headers=hh["headers"],
    )
    assert reset_res.status_code == 200
    assert mock_ws.messages[-1]["event"] == "APPLIANCE_STATE_CHANGED"
    assert mock_ws.messages[-1]["data"]["current_state"] == "empty"

    ws_manager.disconnect(household_id, mock_ws)


@pytest.mark.asyncio
async def test_ws_broadcast_chore_events(client: AsyncClient, make_household, make_chore):
    hh = await make_household(name="Chore House", nickname="Alice")
    household_id = uuid.UUID(hh["household"]["id"])
    member_id = uuid.UUID(hh["member"]["id"])

    mock_ws = MockWebSocket()
    ws_manager.active_connections[household_id] = {mock_ws: member_id}

    await make_chore(
        hh["headers"],
        title="Mop Kitchen",
        effort_weight=2,
        completion_type="continuous_duty",
    )
    assert any(m["event"] == "CHORE_UPDATED" for m in mock_ws.messages)

    assign_res = await client.get("/api/v1/chores/assignments", headers=hh["headers"])
    assignment_id = assign_res.json()[0]["id"]

    mock_ws.messages.clear()
    claim_res = await client.post(
        f"/api/v1/chores/assignments/{assignment_id}/claim", headers=hh["headers"]
    )
    assert claim_res.status_code == 200
    assert any(
        m["event"] == "CHORE_UPDATED" and m["data"].get("action") == "claimed"
        for m in mock_ws.messages
    )

    mock_ws.messages.clear()
    log_res = await client.post(
        f"/api/v1/chores/assignments/{assignment_id}/log",
        json={"note": "Cleaned thoroughly"},
        headers=hh["headers"],
    )
    assert log_res.status_code == 201
    assert len(mock_ws.messages) >= 1
    assert mock_ws.messages[-1]["event"] == "CHORE_UPDATED"

    mock_ws.messages.clear()
    comp_res = await client.post(
        f"/api/v1/chores/assignments/{assignment_id}/complete", headers=hh["headers"]
    )
    assert comp_res.status_code == 200
    assert len(mock_ws.messages) >= 1
    assert mock_ws.messages[-1]["event"] == "CHORE_UPDATED"

    ws_manager.disconnect(household_id, mock_ws)


@pytest.mark.asyncio
async def test_ws_broadcast_member_status_changed_and_disconnect_on_delete(
    client: AsyncClient, make_household, make_member
):
    hh = await make_household(name="Member House", nickname="Alice")
    household_id = uuid.UUID(hh["household"]["id"])
    alice_id = uuid.UUID(hh["member"]["id"])
    invite_code = hh["household"]["invite_code"]

    mock_alice = MockWebSocket()
    ws_manager.active_connections[household_id] = {mock_alice: alice_id}

    # Join emits action='joined' + member_id
    bob = await make_member(invite_code=invite_code, nickname="Bob")
    bob_id = uuid.UUID(bob["member"]["id"])
    assert any(
        m["event"] == "MEMBER_STATUS_CHANGED"
        and m["data"].get("action") == "joined"
        and m["data"].get("member_id") == str(bob_id)
        for m in mock_alice.messages
    )

    mock_bob = MockWebSocket()
    ws_manager.active_connections[household_id][mock_bob] = bob_id

    # Status update emits action='updated' + member_id
    mock_alice.messages.clear()
    status_res = await client.patch(
        "/api/v1/members/me/status",
        json={"status": "away", "away_until": "2026-09-01T00:00:00Z"},
        headers=hh["headers"],
    )
    assert status_res.status_code == 200
    event = mock_alice.messages[-1]
    assert event["event"] == "MEMBER_STATUS_CHANGED"
    assert event["data"]["status"] == "away"
    assert event["data"]["action"] == "updated"
    assert event["data"]["member_id"] == str(alice_id)

    # Deleting Bob disconnects Bob's socket with code 4001 while keeping Alice connected
    del_res = await client.delete(f"/api/v1/members/{bob_id}", headers=hh["headers"])
    assert del_res.status_code == 204
    assert mock_bob.closed_code == 4001
    assert mock_alice.closed_code is None
    assert mock_bob not in ws_manager.active_connections.get(household_id, {})
    assert mock_alice in ws_manager.active_connections.get(household_id, {})

    ws_manager.disconnect(household_id, mock_alice)


@pytest.mark.asyncio
async def test_ws_household_isolation(client: AsyncClient, make_household):
    hh1 = await make_household(name="House 1", nickname="Alice")
    hh1_id = uuid.UUID(hh1["household"]["id"])
    m1_id = uuid.UUID(hh1["member"]["id"])

    hh2 = await make_household(name="House 2", nickname="Bob")
    hh2_id = uuid.UUID(hh2["household"]["id"])
    m2_id = uuid.UUID(hh2["member"]["id"])

    mock_ws1 = MockWebSocket()
    mock_ws2 = MockWebSocket()
    ws_manager.active_connections[hh1_id] = {mock_ws1: m1_id}
    ws_manager.active_connections[hh2_id] = {mock_ws2: m2_id}

    status_res = await client.patch(
        "/api/v1/members/me/status",
        json={"status": "away"},
        headers=hh1["headers"],
    )
    assert status_res.status_code == 200

    assert len(mock_ws1.messages) == 1
    assert mock_ws1.messages[0]["event"] == "MEMBER_STATUS_CHANGED"
    assert len(mock_ws2.messages) == 0

    ws_manager.disconnect(hh1_id, mock_ws1)
    ws_manager.disconnect(hh2_id, mock_ws2)
