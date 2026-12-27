import asyncio
import secrets
import time
import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import settings
from app.database import async_session_maker
from app.models import Member
from app.security import get_current_member

WS_TICKET_TTL_SECONDS = 30
# Single-node in-memory ticket store (paired with uvicorn --workers 1).
_ws_tickets: dict[str, tuple[uuid.UUID, uuid.UUID, float]] = {}


class WsTicketResponse(BaseModel):
    ticket: str
    expires_in: int = WS_TICKET_TTL_SECONDS


def _prune_expired_tickets(now: float) -> None:
    expired = [k for k, (_, _, exp) in _ws_tickets.items() if exp <= now]
    for k in expired:
        _ws_tickets.pop(k, None)


def mint_ws_ticket(household_id: uuid.UUID, member_id: uuid.UUID) -> tuple[str, int]:
    now = time.monotonic()
    _prune_expired_tickets(now)
    ticket = secrets.token_urlsafe(32)
    _ws_tickets[ticket] = (household_id, member_id, now + WS_TICKET_TTL_SECONDS)
    return ticket, WS_TICKET_TTL_SECONDS


def consume_ws_ticket(ticket: str) -> Optional[tuple[uuid.UUID, uuid.UUID]]:
    now = time.monotonic()
    _prune_expired_tickets(now)
    entry = _ws_tickets.pop(ticket, None)
    if entry is None:
        return None
    household_id, member_id, expires_at = entry
    if expires_at <= now:
        return None
    return household_id, member_id


def reset_ws_tickets() -> None:
    _ws_tickets.clear()


class ConnectionManager:
    def __init__(self):
        # household_id -> {websocket: member_id}
        self.active_connections: dict[uuid.UUID, dict[WebSocket, uuid.UUID]] = {}

    async def connect(
        self,
        household_id: uuid.UUID,
        member_id: uuid.UUID,
        websocket: WebSocket,
        *,
        accept: bool = True,
    ) -> None:
        if accept:
            await websocket.accept()
        self.active_connections.setdefault(household_id, {})[websocket] = member_id

    def disconnect(self, household_id: uuid.UUID, websocket: WebSocket) -> None:
        conns = self.active_connections.get(household_id)
        if not conns:
            return
        conns.pop(websocket, None)
        if not conns:
            del self.active_connections[household_id]

    async def disconnect_member(
        self,
        household_id: uuid.UUID,
        member_id: uuid.UUID,
        code: int = 4001,
        reason: str = "Member removed",
    ) -> None:
        conns = self.active_connections.get(household_id)
        if not conns:
            return
        targets = [ws for ws, mid in list(conns.items()) if mid == member_id]
        for ws in targets:
            self.disconnect(household_id, ws)
            try:
                await ws.close(code=code, reason=reason)
            except Exception:
                pass

    @property
    def active_count(self) -> int:
        return sum(len(conns) for conns in self.active_connections.values())

    async def close_all(
        self,
        code: int = 1001,
        reason: str = "Server shutting down",
        *,
        per_socket_timeout: float = 2.0,
    ) -> int:
        """Close all active WebSocket connections concurrently with a bounded per-socket timeout."""
        targets: list[tuple[uuid.UUID, WebSocket]] = [
            (household_id, ws)
            for household_id, conns in list(self.active_connections.items())
            for ws in list(conns.keys())
        ]
        if not targets:
            return 0

        for household_id, ws in targets:
            self.disconnect(household_id, ws)

        async def _close_one(ws: WebSocket) -> None:
            try:
                await asyncio.wait_for(
                    ws.close(code=code, reason=reason),
                    timeout=per_socket_timeout,
                )
            except Exception:
                pass

        await asyncio.gather(*(_close_one(ws) for _, ws in targets), return_exceptions=True)
        return len(targets)

    async def broadcast(
        self,
        household_id: uuid.UUID,
        event: str,
        data: Any,
        *,
        send_timeout: Optional[float] = None,
    ) -> None:
        conns = self.active_connections.get(household_id)
        if not conns:
            return

        timeout = settings.WS_SEND_TIMEOUT_SECONDS if send_timeout is None else send_timeout
        message = {"event": event, "data": data}
        targets = list(conns.keys())

        async def _send_one(ws: WebSocket) -> Optional[WebSocket]:
            try:
                await asyncio.wait_for(ws.send_json(message), timeout=timeout)
                return None
            except Exception:
                return ws

        results = await asyncio.gather(
            *(_send_one(ws) for ws in targets),
            return_exceptions=True,
        )
        dead_connections = [
            r for r in results if r is not None and not isinstance(r, BaseException)
        ]
        if not dead_connections:
            return

        for dead in dead_connections:
            self.disconnect(household_id, dead)

        async def _close_dead(ws: WebSocket) -> None:
            try:
                await asyncio.wait_for(
                    ws.close(code=1011, reason="Send timeout or error"),
                    timeout=1.0,
                )
            except Exception:
                pass

        await asyncio.gather(
            *(_close_dead(dead) for dead in dead_connections),
            return_exceptions=True,
        )


ws_manager = ConnectionManager()

router = APIRouter(tags=["websockets"])


def _get_ws_session_factory() -> async_sessionmaker[AsyncSession]:
    """Lazy wrapper avoiding circular import with app.events while honoring test overrides."""
    from app.events import get_push_session_factory

    return get_push_session_factory()


@router.post("/api/v1/ws/ticket", response_model=WsTicketResponse)
async def create_ws_ticket(current_member: Member = Depends(get_current_member)):
    ticket, expires_in = mint_ws_ticket(current_member.household_id, current_member.id)
    return WsTicketResponse(ticket=ticket, expires_in=expires_in)


@router.websocket("/api/v1/ws/{household_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    household_id: uuid.UUID,
    ticket: Optional[str] = Query(None),
    session_factory: async_sessionmaker[AsyncSession] = Depends(_get_ws_session_factory),
):
    # Accept before closing so clients receive deterministic 4001/4003 instead of masked 1006.
    await websocket.accept()

    if not ticket:
        await websocket.close(code=4001, reason="Missing authentication ticket")
        return

    entry = consume_ws_ticket(ticket)
    if entry is None:
        await websocket.close(code=4001, reason="Invalid or expired ticket")
        return

    ticket_household_id, member_id = entry
    if ticket_household_id != household_id:
        await websocket.close(code=4003, reason="Forbidden household")
        return

    async with (session_factory or async_session_maker)() as session:
        member = (
            await session.execute(
                select(Member.id, Member.household_id).where(Member.id == member_id)
            )
        ).one_or_none()

    if member is None or member.household_id != household_id:
        await websocket.close(code=4001, reason="Unauthorized member")
        return

    await ws_manager.connect(household_id, member_id, websocket, accept=False)
    try:
        while True:
            text = await websocket.receive_text()
            if text == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(household_id, websocket)
    except Exception:
        ws_manager.disconnect(household_id, websocket)
