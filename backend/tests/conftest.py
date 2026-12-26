from typing import Any, Optional

import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base, get_db
from app.events import get_push_session_factory
from app.main import app


class MockWebSocket:
    """Shared in-memory WebSocket double for broadcast and disconnect tests."""

    def __init__(self, name: str = ""):
        self.name = name
        self.messages: list[dict[str, Any]] = []
        self.closed_code: Optional[int] = None
        self.closed_reason: Optional[str] = None

    async def send_json(self, data: dict[str, Any]) -> None:
        self.messages.append(data)

    async def close(self, code: int = 1000, reason: str = "") -> None:
        self.closed_code = code
        self.closed_reason = reason


@pytest.fixture
async def client(db_session: AsyncSession):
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
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)

    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
def make_household(client: AsyncClient):
    async def _factory(
        name: str = "Test House",
        nickname: str = "Alice",
        pin: Optional[str] = None,
        timezone: str = "UTC",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "name": name,
            "nickname": nickname,
            "timezone": timezone,
        }
        if pin is not None:
            payload["pin"] = pin
        res = await client.post("/api/v1/households", json=payload)
        assert res.status_code == 201, res.text
        data = res.json()
        data["headers"] = {"Authorization": f"Bearer {data['access_token']}"}
        return data

    return _factory


@pytest.fixture
def make_member(client: AsyncClient):
    async def _factory(
        invite_code: str,
        nickname: str = "Bob",
        pin: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "invite_code": invite_code,
            "nickname": nickname,
        }
        if pin is not None:
            payload["pin"] = pin
        res = await client.post("/api/v1/households/join", json=payload)
        assert res.status_code == 200, res.text
        data = res.json()
        data["headers"] = {"Authorization": f"Bearer {data['access_token']}"}
        return data

    return _factory


@pytest.fixture
def make_chore(client: AsyncClient):
    async def _factory(
        headers: dict[str, str],
        title: str = "Test Chore",
        effort_weight: int = 2,
        completion_type: str = "single_weekly",
        description: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "title": title,
            "effort_weight": effort_weight,
            "completion_type": completion_type,
        }
        if description is not None:
            payload["description"] = description
        res = await client.post("/api/v1/chores", json=payload, headers=headers)
        assert res.status_code == 201, res.text
        return res.json()

    return _factory


@pytest.fixture
def make_appliance(client: AsyncClient):
    async def _factory(
        headers: dict[str, str],
        name: str = "Custom Appliance",
        **kwargs: Any,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"name": name, **kwargs}
        res = await client.post("/api/v1/appliances", json=payload, headers=headers)
        assert res.status_code == 201, res.text
        return res.json()

    return _factory
