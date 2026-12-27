import asyncio
import logging
import uuid
from dataclasses import dataclass
from typing import Any, Literal, Optional, Protocol, Sequence

from fastapi import BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.database import async_session_maker, get_db
from app.websocket import ws_manager

logger = logging.getLogger(__name__)

# Track fire-and-forget tasks when no request BackgroundTasks is available (e.g. timer sweeper)
_background_tasks: set[asyncio.Task[Any]] = set()


@dataclass(frozen=True)
class PushTarget:
    kind: Literal["appliance_clean", "appliance_timer_complete", "chore_assignment"]
    household_id: Optional[uuid.UUID] = None
    member_id: Optional[uuid.UUID] = None
    appliance_id: Optional[uuid.UUID] = None
    appliance_name: Optional[str] = None
    to_state: Optional[str] = None
    chore_title: Optional[str] = None
    message: Optional[str] = None


@dataclass(frozen=True)
class DomainEvent:
    household_id: uuid.UUID
    event: str
    payload: Any
    push_targets: tuple[PushTarget, ...] = ()


class EventPublisher(Protocol):
    session_factory: async_sessionmaker[AsyncSession]

    async def publish_ws(self, household_id: uuid.UUID, event: str, payload: Any) -> None: ...

    def schedule_push(
        self,
        bg: Optional[BackgroundTasks],
        targets: tuple[PushTarget, ...],
    ) -> None: ...


async def dispatch_push_isolated(
    targets: Sequence[PushTarget],
    session_factory: Optional[async_sessionmaker[AsyncSession]] = None,
) -> None:
    if not targets:
        return

    from app.services import push_service

    factory = session_factory or async_session_maker
    async with factory() as isolated_session:
        try:
            await push_service.dispatch_push_targets(isolated_session, targets)
        except Exception:
            await isolated_session.rollback()
            logger.exception("Isolated push dispatch failed")


async def drain_background_tasks(timeout: Optional[float] = None) -> None:
    if not _background_tasks:
        return
    pending = set(_background_tasks)
    if timeout is None:
        await asyncio.gather(*pending, return_exceptions=True)
        return

    if timeout <= 0:
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        return

    done, still_pending = await asyncio.wait(pending, timeout=timeout)
    if still_pending:
        logger.warning(
            "Cancelling %s background task(s) exceeding shutdown drain timeout (%.2fs)",
            len(still_pending),
            timeout,
        )
        for task in still_pending:
            task.cancel()
        await asyncio.gather(*still_pending, return_exceptions=True)

    for task in done:
        try:
            task.result()
        except Exception:
            logger.exception("Background task failed during shutdown drain")


class InMemoryWebSocketPublisher:
    def __init__(self, session_factory: Optional[async_sessionmaker[AsyncSession]] = None):
        self.session_factory: async_sessionmaker[AsyncSession] = (
            session_factory or async_session_maker
        )

    async def publish_ws(self, household_id: uuid.UUID, event: str, payload: Any) -> None:
        await ws_manager.broadcast(household_id=household_id, event=event, data=payload)
        if (
            event == "MEMBER_STATUS_CHANGED"
            and isinstance(payload, dict)
            and payload.get("action") == "deleted"
            and payload.get("member_id")
        ):
            try:
                member_id = uuid.UUID(str(payload["member_id"]))
            except ValueError:
                return
            await ws_manager.disconnect_member(household_id, member_id, code=4001)

    def schedule_push(
        self,
        bg: Optional[BackgroundTasks],
        targets: tuple[PushTarget, ...],
    ) -> None:
        if not targets:
            return
        if bg is not None:
            bg.add_task(dispatch_push_isolated, targets, self.session_factory)
        else:
            task = asyncio.create_task(dispatch_push_isolated(targets, self.session_factory))
            _background_tasks.add(task)
            task.add_done_callback(_background_tasks.discard)


class UnitOfWork:
    def __init__(
        self,
        session: AsyncSession,
        publisher: EventPublisher,
        background_tasks: Optional[BackgroundTasks] = None,
    ):
        self.session = session
        self.publisher = publisher
        self.background_tasks = background_tasks
        self._pending_events: list[DomainEvent] = []
        self._pending_push_targets: list[PushTarget] = []

    def record(self, event: DomainEvent) -> None:
        self._pending_events.append(event)

    def record_ws(
        self,
        household_id: uuid.UUID,
        event: str,
        payload: Any,
        push_targets: tuple[PushTarget, ...] = (),
    ) -> None:
        self._pending_events.append(
            DomainEvent(
                household_id=household_id,
                event=event,
                payload=payload,
                push_targets=push_targets,
            )
        )

    def record_push(self, targets: Sequence[PushTarget]) -> None:
        if targets:
            self._pending_push_targets.extend(targets)

    async def flush(self) -> None:
        await self.session.flush()

    async def commit(self) -> None:
        await self.session.commit()
        events = list(self._pending_events)
        push_targets = list(self._pending_push_targets)
        self._pending_events.clear()
        self._pending_push_targets.clear()
        for evt in events:
            await self.publisher.publish_ws(evt.household_id, evt.event, evt.payload)
            if evt.push_targets:
                push_targets.extend(evt.push_targets)
        if push_targets:
            self.publisher.schedule_push(self.background_tasks, tuple(push_targets))

    async def rollback(self) -> None:
        self._pending_events.clear()
        self._pending_push_targets.clear()
        await self.session.rollback()


def get_push_session_factory() -> async_sessionmaker[AsyncSession]:
    """Overridable FastAPI dependency so tests can inject their SQLite session_factory."""
    return async_session_maker


async def get_uow(
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    session_factory: async_sessionmaker[AsyncSession] = Depends(get_push_session_factory),
) -> UnitOfWork:
    publisher = InMemoryWebSocketPublisher(session_factory=session_factory)
    return UnitOfWork(session=db, publisher=publisher, background_tasks=background_tasks)
