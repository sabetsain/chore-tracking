# Proposal

## Why

The Household Coordination App (`sabetsain/chore-tracking`) is currently packaged only for interactive local development (`./scripts/dev.sh` and `docker-compose.yml` with `--reload`), lacking a hardened container daemon runtime, sleep/wake recovery, structured health/readiness probes, and Tailscale-ready multi-client hosting. Hosting the app continuously on a personal laptop—running whenever the laptop is awake, pausing cleanly when it sleeps, serving at least 8 concurrent household client instances, and exposing HTTPS/WSS safely over Tailscale—requires simulating the proven container daemon architecture from `sabetsain/job-agent` adapted for `chore-tracking`'s 3-container web stack (`db`, `backend`, `frontend`).

## What Changes

- **Hardened Non-Root Container Daemon Stack**: Add production-parity daemon Compose files (`compose.daemon.yaml` and rootless Podman override `compose.podman.yaml`) with `restart: unless-stopped`, `init: true`, `stop_grace_period: 30s`, `cap_drop: [ALL]` (with minimal `db` capability exceptions for PostgreSQL entrypoint `initdb`), `security_opt: [no-new-privileges:true]`, loopback-only host binding (`127.0.0.1:${APP_PORT:-3000}:8080`), and non-root `backend`/`frontend` images (`STOPSIGNAL`, exec-form `HEALTHCHECK`, `exec uvicorn` for clean signal propagation). Update `docker-compose.yml`'s `frontend` container port from `3000:80` to `3000:8080` to match non-root Nginx while keeping host port `3000` and all dev workflows unchanged.
- **Daemon Runtime Observability & Graceful Shutdown**: Introduce a concurrency-safe `DaemonRuntimeStatus` tracker and add `GET /healthz` (process liveness + runtime snapshot) and `GET /readyz` (`200` when DB ping via `get_db` and timer sweeper are healthy, `503` when `starting`, `degraded`, or `stopping`) alongside existing `GET /health`. Enhance FastAPI lifespan shutdown to mark `stopping`, close active WebSockets cleanly (`1001 Going Away` with bounded per-socket timeout), cancel the timer sweeper, drain background push tasks with a bounded timeout within `SHUTDOWN_GRACE_SECONDS` (`<= 20s`), and dispose the DB engine.
- **Laptop Sleep/Wake Resilience & Persistent Client Reconnect**: Add deterministic wake-gap detection (wall-clock vs. monotonic elapsed delta) and backward-clock sanity checks (`backend/app/workers/daemon_runtime.py`) to `timer_sweeper.py` for immediate post-wake catch-up sweeps and `degraded`-state exponential backoff on transient DB reconnect windows. Update `frontend/src/hooks/useHouseholdWebSocket.ts` so always-open kitchen tablets/tabs keep retrying at capped backoff (30s + jitter) across multi-hour laptop sleep instead of permanently giving up after 8 attempts (while still terminating immediately on `4001`/`4003`).
- **≥ 8 Concurrent Client Instances Capacity**: Right-size SQLAlchemy async pooling (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT`), convert `ConnectionManager.broadcast()` from sequential to concurrent timeout-bounded fan-out (`asyncio.gather` + per-socket send timeout + best-effort close of stalled sockets), tune Nginx upstream keepalive with conditional `$connection_upgrade`, and add an automated ≥ 8-instance concurrency test suite.
- **Tailscale Ingress & Host Daemon Lifecycle Helper**: Update `frontend/nginx.conf` (`server_name _;`, forwarded-proto preservation, `/healthz` & `/readyz` proxying) and `backend/app/config.py` (`CORS_ORIGIN_REGEX` normalized to `None` when blank to prevent wildcard regex footguns, `FORWARDED_ALLOW_IPS` including IPv6 `::1` for accurate per-client IP rate limiting behind Nginx/Tailscale Serve). Add a thin, zero-app-logic `scripts/daemon.sh` helper (`start`, `stop`, `restart`, `status`, `logs`, `backup`, `install`, `uninstall`, `tailscale-enable`, `tailscale-status`, `tailscale-disable`) supporting macOS `launchd` and Linux `systemd --user` auto-start at login so the stack runs automatically whenever the laptop is awake.

## Capabilities

### New Capabilities
- `container-daemon-hosting`: Defines the hardened non-root Podman/Docker container daemon packaging, `/healthz` + `/readyz` runtime observability, laptop sleep/wake resilience and persistent client reconnect, ≥ 8 concurrent client instance capacity, Tailscale Serve HTTPS/WSS ingress compatibility, and thin host login-bootstrap lifecycle tooling.

### Modified Capabilities
- *(None — existing `developer-environment` workflows and all domain specs remain intact and backwards-compatible.)*

## Impact

- **Backend**: `backend/Dockerfile`, `backend/app/config.py`, `backend/app/database.py`, `backend/app/events.py`, `backend/app/main.py`, `backend/app/websocket.py`, `backend/app/workers/timer_sweeper.py`, plus new `backend/app/workers/daemon_runtime.py` and tests (`backend/tests/test_daemon_runtime.py`, `backend/tests/test_concurrency.py`, `backend/tests/test_health.py`, `backend/tests/test_auth.py`).
- **Frontend / Proxy**: `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/src/hooks/useHouseholdWebSocket.ts`, and `frontend/src/hooks/useHouseholdWebSocket.test.ts`.
- **Container & Host Ops**: `docker-compose.yml` (port `3000:8080` alignment only), new `compose.daemon.yaml`, `compose.podman.yaml`, `scripts/daemon.sh`, `.env.example` additions, and `README.md` self-hosting runbook.
- **Dependencies**: No new third-party Python or npm runtime dependencies required; uses stdlib (`time`, `asyncio`, `signal`, `zoneinfo`) and existing FastAPI/SQLAlchemy/Uvicorn/Nginx primitives.
