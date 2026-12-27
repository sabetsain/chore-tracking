import asyncio

import pytest
from httpx import AsyncClient

from app.database import get_db
from app.main import app
from app.workers.daemon_runtime import daemon_runtime

REQUIRED_SNAPSHOT_KEYS = {
    "status",
    "state",
    "ready",
    "db_ok",
    "sweeper_ok",
    "active_ws_connections",
    "last_sweep_at",
    "last_wake_at",
    "last_error",
    "uptime_seconds",
}


@pytest.fixture(autouse=True)
def _reset_daemon_runtime():
    daemon_runtime.reset()
    yield
    daemon_runtime.reset()


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.asyncio
async def test_healthz_returns_runtime_snapshot_when_running(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)
    response = await client.get("/healthz")
    assert response.status_code == 200
    data = response.json()
    assert REQUIRED_SNAPSHOT_KEYS.issubset(data.keys())
    assert data["status"] == "ok"
    assert data["state"] == "running"
    assert data["ready"] is True
    assert data["db_ok"] is True
    assert data["sweeper_ok"] is True
    assert data["active_ws_connections"] == 0
    assert data["last_error"] is None
    assert data["uptime_seconds"] >= 0.0


@pytest.mark.asyncio
async def test_readyz_healthy_returns_200(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)
    response = await client.get("/readyz")
    assert response.status_code == 200
    data = response.json()
    assert REQUIRED_SNAPSHOT_KEYS.issubset(data.keys())
    assert data["status"] == "ok"
    assert data["state"] == "running"
    assert data["ready"] is True
    assert data["db_ok"] is True
    assert data["sweeper_ok"] is True


@pytest.mark.asyncio
async def test_readyz_starting_returns_503(client: AsyncClient):
    daemon_runtime.mark_starting()
    healthz_res = await client.get("/healthz")
    assert healthz_res.status_code == 200
    assert healthz_res.json()["state"] == "starting"
    assert healthz_res.json()["ready"] is False

    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    assert readyz_res.json()["state"] == "starting"
    assert readyz_res.json()["ready"] is False


@pytest.mark.asyncio
async def test_readyz_degraded_returns_503_while_healthz_stays_200(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)
    daemon_runtime.record_sweep_error("DB unreachable", db_ok=False)

    healthz_res = await client.get("/healthz")
    assert healthz_res.status_code == 200
    assert healthz_res.json()["state"] == "degraded"
    assert healthz_res.json()["ready"] is False
    assert healthz_res.json()["db_ok"] is False
    assert healthz_res.json()["last_error"] == "DB unreachable"

    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    assert readyz_res.json()["state"] == "degraded"
    assert readyz_res.json()["ready"] is False
    assert readyz_res.json()["last_error"] == "DB unreachable"


@pytest.mark.asyncio
async def test_readyz_stopping_returns_503(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)
    daemon_runtime.mark_stopping()

    healthz_res = await client.get("/healthz")
    assert healthz_res.status_code == 200
    assert healthz_res.json()["state"] == "stopping"
    assert healthz_res.json()["ready"] is False

    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    assert readyz_res.json()["state"] == "stopping"
    assert readyz_res.json()["ready"] is False


@pytest.mark.asyncio
async def test_readyz_sweeper_unhealthy_returns_503(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=False)
    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    data = readyz_res.json()
    assert data["sweeper_ok"] is False
    assert data["ready"] is False


@pytest.mark.asyncio
async def test_readyz_db_ping_failure_returns_503(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)

    class BrokenSession:
        async def execute(self, *_args, **_kwargs):
            raise RuntimeError("db down")

    async def override_broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = override_broken_db
    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    data = readyz_res.json()
    assert data["state"] == "degraded"
    assert data["status"] == "degraded"
    assert data["db_ok"] is False
    assert data["ready"] is False
    assert "db down" in data["last_error"]


@pytest.mark.asyncio
async def test_readyz_db_ping_timeout_returns_503(client: AsyncClient):
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)

    class SlowSession:
        async def execute(self, *_args, **_kwargs):
            await asyncio.sleep(5.0)

    async def override_slow_db():
        yield SlowSession()

    app.dependency_overrides[get_db] = override_slow_db
    readyz_res = await client.get("/readyz")
    assert readyz_res.status_code == 503
    data = readyz_res.json()
    assert data["db_ok"] is False
    assert data["ready"] is False
    assert data["last_error"] is not None
