import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import engine
from app.events import drain_background_tasks
from app.exceptions import DomainError
from app.routers import appliances, auth, chores, households, members, push
from app.websocket import router as websocket_router
from app.workers.timer_sweeper import run_timer_sweeper

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    sweeper_task = asyncio.create_task(run_timer_sweeper())
    try:
        yield
    finally:
        sweeper_task.cancel()
        try:
            await sweeper_task
        except asyncio.CancelledError:
            pass
        await drain_background_tasks()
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
