"""Daemon runtime state tracking and deterministic sleep/wake helpers.

Keeps process-level health/readiness state in a concurrency-safe tracker
for `/healthz` and `/readyz`, plus pure helper functions for wake-gap
detection, backward clock-jump guarding, and bounded exponential backoff.
"""

from datetime import datetime, timezone
import threading
import time
from typing import Any, Literal, Optional
import uuid

from app.config import settings

DaemonState = Literal["starting", "running", "degraded", "stopping"]

BACKOFF_SCHEDULE_SECONDS: tuple[float, ...] = (5.0, 15.0, 30.0, 60.0)


def detect_wake_gap(
    prev_wall: float,
    curr_wall: float,
    prev_mono: float,
    curr_mono: float,
    threshold_seconds: float = 90.0,
) -> bool:
    """Return True when wall-clock elapsed exceeds monotonic elapsed by more than threshold."""
    wall_delta = curr_wall - prev_wall
    mono_delta = curr_mono - prev_mono
    return (wall_delta - mono_delta) > threshold_seconds


def check_clock_sanity(
    prev_wall: float,
    curr_wall: float,
    max_backward_skew_seconds: float = 5.0,
) -> bool:
    """Return True when wall clock has not jumped backward beyond the allowed skew tolerance."""
    return (prev_wall - curr_wall) <= max_backward_skew_seconds


def compute_backoff_seconds(failure_count: int) -> float:
    """Return bounded exponential backoff seconds: 5 -> 15 -> 30 -> 60 (0 for <= 0 failures)."""
    if failure_count <= 0:
        return 0.0
    index = min(failure_count - 1, len(BACKOFF_SCHEDULE_SECONDS) - 1)
    return BACKOFF_SCHEDULE_SECONDS[index]


class DaemonRuntimeStatus:
    """Concurrency-safe tracker for daemon lifecycle and background health."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._boot_id: str = str(uuid.uuid4())
        self._state: DaemonState = "starting"
        self._db_ok: bool = False
        self._sweeper_ok: bool = False
        self._last_sweep_at: Optional[datetime] = None
        self._last_wake_at: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._started_at: datetime = datetime.now(timezone.utc)
        self._started_mono: float = time.monotonic()

    @property
    def state(self) -> DaemonState:
        with self._lock:
            return self._state

    @property
    def is_ready(self) -> bool:
        with self._lock:
            return self._state == "running" and self._db_ok and self._sweeper_ok

    def mark_starting(self) -> None:
        now_wall = datetime.now(timezone.utc)
        now_mono = time.monotonic()
        with self._lock:
            self._state = "starting"
            self._db_ok = False
            self._sweeper_ok = False
            self._last_error = None
            self._started_at = now_wall
            self._started_mono = now_mono

    def mark_running(self, *, db_ok: bool = True, sweeper_ok: bool = True) -> None:
        with self._lock:
            if self._state == "stopping":
                return
            self._db_ok = db_ok
            self._sweeper_ok = sweeper_ok
            if db_ok and sweeper_ok:
                self._state = "running"
                self._last_error = None
            else:
                self._state = "degraded"

    def mark_degraded(
        self,
        error: str,
        *,
        db_ok: Optional[bool] = None,
        sweeper_ok: Optional[bool] = None,
    ) -> None:
        with self._lock:
            if self._state == "stopping":
                return
            self._state = "degraded"
            self._last_error = error
            if db_ok is not None:
                self._db_ok = db_ok
            if sweeper_ok is not None:
                self._sweeper_ok = sweeper_ok

    def mark_stopping(self) -> None:
        with self._lock:
            self._state = "stopping"

    def record_sweep_success(self, now: Optional[datetime] = None) -> None:
        ts = now or datetime.now(timezone.utc)
        with self._lock:
            self._last_sweep_at = ts
            if self._state == "stopping":
                return
            self._db_ok = True
            self._sweeper_ok = True
            self._last_error = None
            self._state = "running"

    def record_sweep_error(self, error: str, *, db_ok: bool = False) -> None:
        with self._lock:
            if self._state == "stopping":
                return
            self._db_ok = db_ok
            self._last_error = error
            self._state = "degraded"

    def record_wake(self, now: Optional[datetime] = None) -> None:
        ts = now or datetime.now(timezone.utc)
        with self._lock:
            self._last_wake_at = ts

    def reset(self) -> None:
        now_wall = datetime.now(timezone.utc)
        now_mono = time.monotonic()
        with self._lock:
            self._state = "starting"
            self._db_ok = False
            self._sweeper_ok = False
            self._last_sweep_at = None
            self._last_wake_at = None
            self._last_error = None
            self._started_at = now_wall
            self._started_mono = now_mono

    def snapshot(self, *, active_ws_connections: int = 0) -> dict[str, Any]:
        now_mono = time.monotonic()
        with self._lock:
            ready = self._state == "running" and self._db_ok and self._sweeper_ok
            uptime_seconds = round(max(0.0, now_mono - self._started_mono), 3)
            return {
                "status": "ok" if ready else self._state,
                "state": self._state,
                "ready": ready,
                "db_ok": self._db_ok,
                "sweeper_ok": self._sweeper_ok,
                "active_ws_connections": active_ws_connections,
                "last_sweep_at": (
                    self._last_sweep_at.isoformat() if self._last_sweep_at is not None else None
                ),
                "last_wake_at": (
                    self._last_wake_at.isoformat() if self._last_wake_at is not None else None
                ),
                "last_error": self._last_error,
                "uptime_seconds": uptime_seconds,
                "app_mode": settings.APP_MODE,
                "git_ref": settings.APP_GIT_REF,
                "boot_id": self._boot_id,
            }


daemon_runtime = DaemonRuntimeStatus()
