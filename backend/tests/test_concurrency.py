"""Concurrency tests for >= 8 simultaneous household client instances (Task 3.2)."""

import asyncio
import time
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base, get_db
from app.events import get_push_session_factory
from app.main import app
from app.websocket import ConnectionManager, reset_ws_tickets, ws_manager
from tests.conftest import MockWebSocket


@pytest.mark.asyncio
async def test_eight_plus_concurrent_clients_rest_ws_and_reconnect_burst(tmp_path):
    """At least 8 authenticated clients hold WS sessions and issue concurrent REST bursts."""
    db_file = tmp_path / "concurrency.db"
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file}",
        echo=False,
        connect_args={"timeout": 15},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
            except Exception:
                await session.rollback()
                raise

    def override_get_push_session_factory():
        return session_factory

    reset_ws_tickets()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_push_session_factory] = override_get_push_session_factory

    client_sockets: list[MockWebSocket] = []
    household_uuid: uuid.UUID | None = None
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        ) as ac:
            # Seed household + 1 admin + 7 additional members (8 distinct client instances).
            hh_res = await ac.post(
                "/api/v1/households",
                json={"name": "Busy House", "nickname": "Member0"},
            )
            assert hh_res.status_code == 201, hh_res.text
            hh_data = hh_res.json()
            invite_code = hh_data["household"]["invite_code"]
            household_uuid = uuid.UUID(hh_data["household"]["id"])

            members = [hh_data]
            for idx in range(1, 8):
                join_res = await ac.post(
                    "/api/v1/households/join",
                    json={"invite_code": invite_code, "nickname": f"Member{idx}"},
                )
                assert join_res.status_code == 200, join_res.text
                members.append(join_res.json())

            # Seed one chore and one appliance.
            admin_headers = {"Authorization": f"Bearer {members[0]['access_token']}"}
            chore_res = await ac.post(
                "/api/v1/chores",
                json={"title": "Empty Dishwasher", "effort_weight": 2},
                headers=admin_headers,
            )
            assert chore_res.status_code == 201, chore_res.text
            appliance_res = await ac.post(
                "/api/v1/appliances",
                json={"name": "Washer"},
                headers=admin_headers,
            )
            assert appliance_res.status_code == 201, appliance_res.text
            appliance_id = appliance_res.json()["id"]

            # Connect 8 simultaneous WebSocket clients.
            for idx, m in enumerate(members):
                ws = MockWebSocket(f"client-{idx}")
                client_sockets.append(ws)
                await ws_manager.connect(
                    household_uuid,
                    uuid.UUID(m["member"]["id"]),
                    ws,  # type: ignore[arg-type]
                    accept=False,
                )

            # Simulate post-wake reconnect burst: all 8 clients concurrently mint WS ticket
            # and fetch appliances, chores, and members simultaneously (32+ concurrent calls).
            async def _resync_burst(member_data: dict) -> list[int]:
                headers = {"Authorization": f"Bearer {member_data['access_token']}"}
                responses = await asyncio.gather(
                    ac.post("/api/v1/ws/ticket", headers=headers),
                    ac.get("/api/v1/appliances", headers=headers),
                    ac.get("/api/v1/chores", headers=headers),
                    ac.get("/api/v1/members", headers=headers),
                )
                return [r.status_code for r in responses]

            burst_results = await asyncio.gather(*(_resync_burst(m) for m in members))
            assert burst_results == [[200, 200, 200, 200]] * 8

            # Trigger an appliance state transition and verify all 8 WS clients receive the event.
            trans_res = await ac.post(
                f"/api/v1/appliances/{appliance_id}/state",
                json={"to_state": "running", "timer_duration_minutes": 45},
                headers=admin_headers,
            )
            assert trans_res.status_code == 200, trans_res.text

            for ws in client_sockets:
                assert len(ws.messages) == 1
                assert ws.messages[0]["event"] == "APPLIANCE_STATE_CHANGED"
                assert ws.messages[0]["data"]["id"] == appliance_id

            # Concurrent read/mutation mix from multiple clients.
            concurrent_tasks = [
                ac.get("/api/v1/chores", headers={"Authorization": f"Bearer {m['access_token']}"})
                for m in members[:7]
            ]
            concurrent_tasks.append(
                ac.post(
                    "/api/v1/chores",
                    json={"title": "Take Out Trash", "effort_weight": 1},
                    headers={"Authorization": f"Bearer {members[7]['access_token']}"},
                )
            )
            mix_responses = await asyncio.gather(*concurrent_tasks)
            assert [r.status_code for r in mix_responses[:7]] == [200] * 7
            assert mix_responses[7].status_code == 201
            for ws in client_sockets:
                assert len(ws.messages) >= 2
    finally:
        if household_uuid is not None:
            for ws in client_sockets:
                ws_manager.disconnect(household_uuid, ws)  # type: ignore[arg-type]
        app.dependency_overrides.clear()
        reset_ws_tickets()
        await engine.dispose()


@pytest.mark.asyncio
async def test_broadcast_stalled_socket_times_out_and_does_not_block_healthy_clients():
    """One stalled socket times out, disconnects, best-effort closes, and spares 7+ healthy sockets."""
    manager = ConnectionManager()
    household_id = uuid.uuid4()

    delivery_times: dict[str, float] = {}
    healthy_sockets: list[MockWebSocket] = []

    class TimedMockWS(MockWebSocket):
        async def send_json(self, data):
            delivery_times[self.name] = time.monotonic()
            await super().send_json(data)

    for idx in range(7):
        ws = TimedMockWS(f"healthy-{idx}")
        healthy_sockets.append(ws)
        await manager.connect(household_id, uuid.uuid4(), ws, accept=False)  # type: ignore[arg-type]

    stalled_ws = MockWebSocket("stalled")
    close_called = asyncio.Event()

    async def stall_send(_data):
        await asyncio.sleep(10.0)

    async def track_close(code: int = 1000, reason: str = ""):
        stalled_ws.closed_code = code
        stalled_ws.closed_reason = reason
        close_called.set()

    stalled_ws.send_json = stall_send  # type: ignore[method-assign]
    stalled_ws.close = track_close  # type: ignore[method-assign]
    await manager.connect(household_id, uuid.uuid4(), stalled_ws, accept=False)  # type: ignore[arg-type]

    start = time.monotonic()
    await manager.broadcast(
        household_id,
        "APPLIANCE_STATE_CHANGED",
        {"id": "app-1"},
        send_timeout=0.15,
    )
    elapsed = time.monotonic() - start

    # Broadcast completed near the single 0.15s timeout (not 10s, not N*timeout).
    assert elapsed < 1.0

    # All 7 healthy sockets received the message immediately (well before the stall timeout).
    for ws in healthy_sockets:
        assert len(ws.messages) == 1
        assert ws.messages[0] == {
            "event": "APPLIANCE_STATE_CHANGED",
            "data": {"id": "app-1"},
        }
        assert (delivery_times[ws.name] - start) < 0.08

    # Stalled socket was disconnected and best-effort closed.
    assert close_called.is_set()
    assert manager.active_count == 7
    assert stalled_ws not in manager.active_connections[household_id]
