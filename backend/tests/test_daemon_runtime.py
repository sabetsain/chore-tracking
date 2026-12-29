import asyncio
import time
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import ValidationError

from app import events
from app.config import Settings, settings
from app.main import app, lifespan
from app.websocket import ws_manager
from app.workers.daemon_runtime import (
    DaemonRuntimeStatus,
    check_clock_sanity,
    compute_backoff_seconds,
    detect_wake_gap,
)
from tests.conftest import MockWebSocket


class TestDaemonRuntimeStatus:
    def test_initial_state_is_starting_and_not_ready(self):
        runtime = DaemonRuntimeStatus()
        snap = runtime.snapshot(active_ws_connections=3)

        assert snap["state"] == "starting"
        assert snap["status"] == "starting"
        assert snap["ready"] is False
        assert snap["db_ok"] is False
        assert snap["sweeper_ok"] is False
        assert snap["active_ws_connections"] == 3
        assert snap["last_sweep_at"] is None
        assert snap["last_wake_at"] is None
        assert snap["last_error"] is None
        assert isinstance(snap["uptime_seconds"], (int, float))
        assert snap["uptime_seconds"] >= 0.0

    def test_state_transitions_starting_running_degraded_running_stopping(self):
        runtime = DaemonRuntimeStatus()
        sweep_ts = datetime(2026, 12, 27, 12, 0, 0, tzinfo=timezone.utc)
        wake_ts = datetime(2026, 12, 27, 12, 5, 0, tzinfo=timezone.utc)

        runtime.mark_running(db_ok=True, sweeper_ok=True)
        snap = runtime.snapshot(active_ws_connections=2)
        assert snap["state"] == "running"
        assert snap["status"] == "ok"
        assert snap["ready"] is True
        assert snap["db_ok"] is True
        assert snap["sweeper_ok"] is True
        assert snap["last_error"] is None
        assert snap["active_ws_connections"] == 2

        runtime.record_sweep_success(now=sweep_ts)
        runtime.record_wake(now=wake_ts)
        snap = runtime.snapshot(active_ws_connections=2)
        assert snap["last_sweep_at"] == sweep_ts.isoformat()
        assert snap["last_wake_at"] == wake_ts.isoformat()

        runtime.record_sweep_error("connection refused", db_ok=False)
        snap = runtime.snapshot(active_ws_connections=1)
        assert snap["state"] == "degraded"
        assert snap["status"] == "degraded"
        assert snap["ready"] is False
        assert snap["db_ok"] is False
        assert snap["last_error"] == "connection refused"

        runtime.record_sweep_success(now=sweep_ts)
        snap = runtime.snapshot(active_ws_connections=1)
        assert snap["state"] == "running"
        assert snap["status"] == "ok"
        assert snap["ready"] is True
        assert snap["db_ok"] is True
        assert snap["sweeper_ok"] is True
        assert snap["last_error"] is None

        runtime.mark_stopping()
        snap = runtime.snapshot(active_ws_connections=0)
        assert snap["state"] == "stopping"
        assert snap["status"] == "stopping"
        assert snap["ready"] is False

    def test_stopping_is_sticky_until_mark_starting(self):
        runtime = DaemonRuntimeStatus()
        runtime.mark_running()
        runtime.mark_stopping()

        # Late sweeper ticks during shutdown must not re-promote to running/degraded.
        runtime.mark_running()
        runtime.record_sweep_success()
        runtime.record_sweep_error("late error", db_ok=False)
        runtime.mark_degraded("late degraded")
        assert runtime.state == "stopping"
        assert runtime.is_ready is False

        runtime.mark_starting()
        assert runtime.state == "starting"
        assert runtime.is_ready is False


class TestPureDaemonHelpers:
    def test_detect_wake_gap_normal_tick_is_false(self):
        assert (
            detect_wake_gap(
                prev_wall=1000.0,
                curr_wall=1030.0,
                prev_mono=100.0,
                curr_mono=130.0,
                threshold_seconds=90.0,
            )
            is False
        )

    def test_detect_wake_gap_at_threshold_is_false(self):
        assert (
            detect_wake_gap(
                prev_wall=1000.0,
                curr_wall=1120.0,
                prev_mono=100.0,
                curr_mono=130.0,
                threshold_seconds=90.0,
            )
            is False
        )

    def test_detect_wake_gap_exceeding_threshold_is_true(self):
        assert (
            detect_wake_gap(
                prev_wall=1000.0,
                curr_wall=1121.0,
                prev_mono=100.0,
                curr_mono=130.0,
                threshold_seconds=90.0,
            )
            is True
        )

    def test_detect_wake_gap_multi_hour_sleep(self):
        assert (
            detect_wake_gap(
                prev_wall=1000.0,
                curr_wall=1000.0 + 7200.0,
                prev_mono=50.0,
                curr_mono=80.0,
                threshold_seconds=90.0,
            )
            is True
        )

    def test_check_clock_sanity_forward_and_minor_skew_pass(self):
        assert check_clock_sanity(1000.0, 1030.0, max_backward_skew_seconds=5.0) is True
        assert check_clock_sanity(1000.0, 995.0, max_backward_skew_seconds=5.0) is True

    def test_check_clock_sanity_backward_jump_fails(self):
        assert check_clock_sanity(1000.0, 994.9, max_backward_skew_seconds=5.0) is False
        assert check_clock_sanity(1000.0, 500.0, max_backward_skew_seconds=5.0) is False

    @pytest.mark.parametrize(
        "failure_count,expected",
        [
            (0, 0.0),
            (-1, 0.0),
            (1, 5.0),
            (2, 15.0),
            (3, 30.0),
            (4, 60.0),
            (5, 60.0),
            (20, 60.0),
        ],
    )
    def test_compute_backoff_seconds(self, failure_count: int, expected: float):
        assert compute_backoff_seconds(failure_count) == expected


class TestShutdownSettingsAndLifecycle:
    def test_shutdown_grace_seconds_default_and_bound(self):
        assert 0 < settings.SHUTDOWN_GRACE_SECONDS <= 25.0
        assert settings.SHUTDOWN_GRACE_SECONDS == 20.0
        assert settings.WAKE_GAP_THRESHOLD_SECONDS == 90.0

        with pytest.raises(ValueError):
            Settings(SHUTDOWN_GRACE_SECONDS=26.0)
        with pytest.raises(ValueError):
            Settings(SHUTDOWN_GRACE_SECONDS=0.0)

    @pytest.mark.asyncio
    async def test_ws_manager_close_all_closes_with_1001_and_bounds_hanging_socket(self):
        household_id = uuid.uuid4()
        member_a = uuid.uuid4()
        member_b = uuid.uuid4()

        good_ws = MockWebSocket("good")
        hung_ws = MockWebSocket("hung")

        async def hang_close(code: int = 1000, reason: str = "") -> None:
            await asyncio.sleep(10.0)

        hung_ws.close = hang_close  # type: ignore[method-assign]

        await ws_manager.connect(household_id, member_a, good_ws, accept=False)  # type: ignore[arg-type]
        await ws_manager.connect(household_id, member_b, hung_ws, accept=False)  # type: ignore[arg-type]
        assert ws_manager.active_count >= 2

        start = time.monotonic()
        closed_count = await ws_manager.close_all(
            code=1001,
            reason="Server shutting down",
            per_socket_timeout=0.15,
        )
        elapsed = time.monotonic() - start

        assert closed_count >= 2
        assert elapsed < 1.0
        assert good_ws.closed_code == 1001
        assert good_ws.closed_reason == "Server shutting down"
        assert ws_manager.active_count == 0

    @pytest.mark.asyncio
    async def test_drain_background_tasks_cancels_stragglers_within_timeout(self):
        cancelled = asyncio.Event()
        finished = asyncio.Event()

        async def fast_task() -> None:
            await asyncio.sleep(0.01)
            finished.set()

        async def hung_task() -> None:
            try:
                await asyncio.sleep(60.0)
            except asyncio.CancelledError:
                cancelled.set()
                raise

        t_fast = asyncio.create_task(fast_task())
        t_hung = asyncio.create_task(hung_task())
        events._background_tasks.add(t_fast)
        events._background_tasks.add(t_hung)
        t_fast.add_done_callback(events._background_tasks.discard)
        t_hung.add_done_callback(events._background_tasks.discard)

        start = time.monotonic()
        await events.drain_background_tasks(timeout=0.15)
        elapsed = time.monotonic() - start

        assert elapsed < 1.0
        assert finished.is_set()
        assert cancelled.is_set()
        assert not events._background_tasks

    @pytest.mark.asyncio
    async def test_lifespan_transitions_and_drains_cleanly(self):
        from app.workers.daemon_runtime import daemon_runtime

        household_id = uuid.uuid4()
        member_id = uuid.uuid4()
        ws = MockWebSocket("client-1")

        sweeper_stopped = asyncio.Event()
        hung_cancelled = asyncio.Event()

        async def fake_sweeper(stop_event: asyncio.Event | None = None) -> None:
            if stop_event is not None:
                await stop_event.wait()
                sweeper_stopped.set()
                return
            await asyncio.sleep(60.0)

        async def hung_bg_task() -> None:
            try:
                await asyncio.sleep(60.0)
            except asyncio.CancelledError:
                hung_cancelled.set()
                raise

        mock_dispose = AsyncMock()
        mock_engine = type("FakeEngine", (), {"dispose": mock_dispose})()
        try:
            with (
                patch("app.main.run_timer_sweeper", side_effect=fake_sweeper),
                patch("app.main.engine", mock_engine),
                patch.object(settings, "SHUTDOWN_GRACE_SECONDS", 0.5),
            ):
                start = time.monotonic()
                async with lifespan(app):
                    assert daemon_runtime.state == "running"
                    assert daemon_runtime.is_ready is True

                    await ws_manager.connect(household_id, member_id, ws, accept=False)  # type: ignore[arg-type]
                    bg = asyncio.create_task(hung_bg_task())
                    events._background_tasks.add(bg)
                    bg.add_done_callback(events._background_tasks.discard)

                elapsed = time.monotonic() - start

            assert daemon_runtime.state == "stopping"
            assert daemon_runtime.is_ready is False
            assert ws.closed_code == 1001
            assert ws.closed_reason == "Server shutting down"
            assert ws_manager.active_count == 0
            assert sweeper_stopped.is_set()
            assert hung_cancelled.is_set()
            mock_dispose.assert_awaited_once()
            assert elapsed < 2.0
        finally:
            ws_manager.disconnect(household_id, ws)  # type: ignore[arg-type]
            daemon_runtime.reset()


class TestConcurrencyAndProxyConfig:
    def test_pool_ws_and_proxy_defaults(self):
        cfg = Settings()
        assert cfg.DB_POOL_SIZE == 12
        assert cfg.DB_MAX_OVERFLOW == 20
        assert cfg.DB_POOL_TIMEOUT == 15
        assert cfg.WS_SEND_TIMEOUT_SECONDS == 5.0
        assert cfg.CORS_ORIGIN_REGEX is None
        assert cfg.FORWARDED_ALLOW_IPS == "127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"

    @pytest.mark.parametrize("raw_regex", [None, "", "   ", "\t\n"])
    def test_blank_cors_origin_regex_normalizes_to_none(self, raw_regex):
        cfg = Settings(CORS_ORIGIN_REGEX=raw_regex)
        assert cfg.CORS_ORIGIN_REGEX is None

    def test_valid_cors_origin_regex_preserved_and_trimmed(self):
        cfg = Settings(CORS_ORIGIN_REGEX=r"  ^https://.*\.ts\.net$  ")
        assert cfg.CORS_ORIGIN_REGEX == r"^https://.*\.ts\.net$"

    def test_invalid_pool_or_ws_timeout_rejected(self):
        with pytest.raises(ValueError):
            Settings(DB_POOL_SIZE=0)
        with pytest.raises(ValueError):
            Settings(DB_MAX_OVERFLOW=-1)
        with pytest.raises(ValueError):
            Settings(DB_POOL_TIMEOUT=0)
        with pytest.raises(ValueError):
            Settings(WS_SEND_TIMEOUT_SECONDS=0.0)

    def test_build_engine_kwargs_applies_pool_settings_only_for_non_sqlite(self):
        from app.database import build_engine_kwargs

        sqlite_kwargs = build_engine_kwargs("sqlite+aiosqlite:///:memory:")
        assert "pool_size" not in sqlite_kwargs
        assert "max_overflow" not in sqlite_kwargs
        assert "pool_timeout" not in sqlite_kwargs

        custom = Settings(DB_POOL_SIZE=16, DB_MAX_OVERFLOW=24, DB_POOL_TIMEOUT=20)
        pg_kwargs = build_engine_kwargs(
            "postgresql+asyncpg://user:pass@db:5432/app",
            cfg=custom,
        )
        assert pg_kwargs["pool_size"] == 16
        assert pg_kwargs["max_overflow"] == 24
        assert pg_kwargs["pool_timeout"] == 20
        assert pg_kwargs["pool_pre_ping"] is True
        assert pg_kwargs["pool_recycle"] == 1800

    def test_cors_middleware_registers_allow_origin_regex(self):
        from fastapi.middleware.cors import CORSMiddleware

        cors = next(m for m in app.user_middleware if m.cls is CORSMiddleware)
        assert "allow_origin_regex" in cors.kwargs
        assert cors.kwargs["allow_origin_regex"] == settings.CORS_ORIGIN_REGEX


class TestRuntimeModeMetadata:
    def test_app_mode_defaults_to_production_and_accepts_valid_values(self):
        assert Settings().APP_MODE == "production"
        assert Settings(APP_MODE="production").APP_MODE == "production"
        assert Settings(APP_MODE="test").APP_MODE == "test"

    @pytest.mark.parametrize("invalid_mode", ["staging", "invalid", "development", ""])
    def test_app_mode_rejects_invalid_values(self, invalid_mode: str):
        with pytest.raises(ValidationError):
            Settings(APP_MODE=invalid_mode)  # type: ignore[arg-type]

    def test_app_git_ref_defaults_to_none(self):
        assert Settings().APP_GIT_REF is None

    @pytest.mark.parametrize("raw_git_ref", [None, "", "   ", "\t\n"])
    def test_app_git_ref_blank_normalizes_to_none(self, raw_git_ref):
        cfg = Settings(APP_GIT_REF=raw_git_ref)
        assert cfg.APP_GIT_REF is None

    def test_app_git_ref_preserves_trimmed_non_empty_string(self):
        cfg = Settings(APP_GIT_REF="  main@abc1234  ")
        assert cfg.APP_GIT_REF == "main@abc1234"

    def test_snapshot_includes_stable_boot_id_and_distinct_per_instance(self):
        runtime_a = DaemonRuntimeStatus()
        runtime_b = DaemonRuntimeStatus()

        snap_a1 = runtime_a.snapshot()
        assert isinstance(snap_a1["boot_id"], str)
        assert snap_a1["boot_id"] != ""
        assert str(uuid.UUID(snap_a1["boot_id"])) == snap_a1["boot_id"]

        runtime_a.mark_running()
        snap_a2 = runtime_a.snapshot()
        assert snap_a2["boot_id"] == snap_a1["boot_id"]

        runtime_a.reset()
        runtime_a.mark_starting()
        snap_a3 = runtime_a.snapshot()
        assert snap_a3["boot_id"] == snap_a1["boot_id"]

        snap_b = runtime_b.snapshot()
        assert str(uuid.UUID(snap_b["boot_id"])) == snap_b["boot_id"]
        assert snap_b["boot_id"] != snap_a1["boot_id"]

    def test_snapshot_reads_app_mode_and_git_ref_dynamically(
        self, monkeypatch: pytest.MonkeyPatch
    ):
        runtime = DaemonRuntimeStatus()
        snap_default = runtime.snapshot()
        assert snap_default["app_mode"] == "production"
        assert snap_default["git_ref"] is None

        monkeypatch.setattr(settings, "APP_MODE", "test")
        monkeypatch.setattr(settings, "APP_GIT_REF", "feat/x@1234567")

        snap_test = runtime.snapshot()
        assert snap_test["app_mode"] == "test"
        assert snap_test["git_ref"] == "feat/x@1234567"
        assert snap_test["boot_id"] == snap_default["boot_id"]


