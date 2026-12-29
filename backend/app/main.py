import asyncio
import logging
import time
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import engine, get_db
from app.events import drain_background_tasks
from app.exceptions import DomainError
from app.routers import appliances, auth, chores, households, members, push
from app.websocket import router as websocket_router, ws_manager
from app.workers.daemon_runtime import daemon_runtime
from app.workers.timer_sweeper import run_timer_sweeper

logger = logging.getLogger(__name__)
READYZ_DB_TIMEOUT_SECONDS = 2.0

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    daemon_runtime.mark_starting()
    sweeper_stop = asyncio.Event()
    sweeper_task = asyncio.create_task(run_timer_sweeper(stop_event=sweeper_stop))
    daemon_runtime.mark_running(db_ok=True, sweeper_ok=True)
    try:
        yield
    finally:
        deadline = time.monotonic() + settings.SHUTDOWN_GRACE_SECONDS
        daemon_runtime.mark_stopping()

        remaining = max(0.0, deadline - time.monotonic())
        per_socket_timeout = min(2.0, remaining) if remaining > 0 else 0.0
        await ws_manager.close_all(
            code=1001,
            reason="Server shutting down",
            per_socket_timeout=per_socket_timeout,
        )

        sweeper_stop.set()
        remaining = max(0.0, deadline - time.monotonic())
        try:
            await asyncio.wait_for(sweeper_task, timeout=remaining)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            sweeper_task.cancel()
            try:
                await sweeper_task
            except asyncio.CancelledError:
                pass

        remaining = max(0.0, deadline - time.monotonic())
        await drain_background_tasks(timeout=remaining)
        await engine.dispose()


app = FastAPI(
    title="Household Coordination API",
    version="0.1.0",
    description="API for shared household chore & appliance coordination",
    lifespan=lifespan,
)


@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": exc.code, "details": exc.details},
        headers=exc.headers,
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(households.router)
app.include_router(auth.router)
app.include_router(members.router)
app.include_router(chores.router)
app.include_router(appliances.router)
app.include_router(push.router)
app.include_router(websocket_router)


@app.get("/health")
async def health_check():
    return {"status": "ok"}


@app.get("/healthz")
async def healthz():
    return JSONResponse(
        content=daemon_runtime.snapshot(active_ws_connections=ws_manager.active_count),
        headers={"Cache-Control": "no-store"},
    )


@app.get("/readyz")
async def readyz(db: AsyncSession = Depends(get_db)):
    db_ok = False
    db_error: Optional[str] = None
    try:
        await asyncio.wait_for(
            db.execute(text("SELECT 1")),
            timeout=READYZ_DB_TIMEOUT_SECONDS,
        )
        db_ok = True
    except Exception as exc:
        db_error = f"{type(exc).__name__}: {exc}"
        logger.warning("Readiness DB ping failed: %s", db_error)

    snapshot = daemon_runtime.snapshot(active_ws_connections=ws_manager.active_count)
    if not db_ok:
        snapshot["db_ok"] = False
        snapshot["ready"] = False
        if snapshot["state"] != "stopping":
            snapshot["state"] = "degraded"
        snapshot["status"] = snapshot["state"]
        snapshot["last_error"] = db_error
        return JSONResponse(
            status_code=503,
            content=snapshot,
            headers={"Cache-Control": "no-store"},
        )

    status_code = 200 if snapshot["ready"] else 503
    return JSONResponse(
        status_code=status_code,
        content=snapshot,
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/v1/meta")
async def app_meta():
    snapshot = daemon_runtime.snapshot(active_ws_connections=ws_manager.active_count)
    return JSONResponse(
        content={
            "app_mode": snapshot["app_mode"],
            "git_ref": snapshot["git_ref"],
            "boot_id": snapshot["boot_id"],
        },
        headers={"Cache-Control": "no-store"},
    )
