import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import engine
from app.routers import appliances, auth, chores, households, members, push
from app.websocket import router as websocket_router

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await engine.dispose()


app = FastAPI(
    title="Household Coordination API",
    version="0.1.0",
    description="API for shared household chore & appliance coordination",
    lifespan=lifespan,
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
