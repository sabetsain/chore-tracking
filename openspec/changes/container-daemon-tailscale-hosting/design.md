# Design

## Context

See [`proposal.md`](./proposal.md) for motivation and scope.

Currently, `sabetsain/chore-tracking` consists of three services defined in `docker-compose.yml` (`db` PostgreSQL 16, `backend` FastAPI + SQLAlchemy 2 async + in-memory WebSocket `ConnectionManager` + `timer_sweeper.py`, and `frontend` Vite React SPA served by Nginx). Per `INTENT.md §3`, the backend intentionally runs with `--workers 1` (single-node self-hosted model) because `ConnectionManager`, `_ws_tickets`, and `timer_sweeper` live in-process.

By contrast, `sabetsain/job-agent` runs a hardened single-container background daemon (`src/job_agent/daemon/{config,scheduler,runtime}.py`, `Containerfile`, `compose.yaml`, `compose.podman.yaml`) engineered for a personal laptop that sleeps and wakes. This design adapts `job-agent`'s proven daemon patterns to `chore-tracking`'s 3-container web stack while adding ≥ 8 concurrent client capacity and Tailscale Serve ingress.

## Goals / Non-Goals

**Goals:**
- Achieve full container-daemon parity with `job-agent` (hardened non-root containers, Podman + Docker Compose parity, `/healthz` + `/readyz` probes, degraded-state recovery, cooperative `SIGTERM` shutdown, sleep/wake catch-up, and thin OS login bootstrap).
- Guarantee reliable operation for ≥ 8 simultaneous client instances (with headroom for 24–32+ connections) during normal activity and post-wake reconnect storms, including always-open tablets/tabs after multi-hour laptop sleep.
- Support zero-friction HTTPS/WSS + PWA + Web Push access over Tailscale (`tailscale serve`) without exposing the laptop to public LAN or internet traffic.
- Structure implementation into incremental, TDD-verified vertical slices (`tasks.md`) that keep all existing tests green at every iteration.

**Non-Goals:**
- Multi-worker horizontal scaling (`--workers > 1`) or external Redis/pub-sub brokers (explicitly out of scope per `INTENT.md §3 & §7`; single-worker async FastAPI comfortably serves dozens of household clients).
- Bundling a Tailscale sidecar container with auth keys by default (host `tailscale serve` is simpler, avoids credential management inside Compose, and integrates natively with the laptop's existing Tailscale daemon; sidecar can be added later as an optional profile if ever needed).
- Preventing the laptop from sleeping (the user explicitly wants the server running *while the laptop is NOT asleep* and pausing/recovering cleanly across sleep/wake cycles).

## Decisions

### 1. Separate `compose.daemon.yaml` + `compose.podman.yaml` with Service-Specific Hardening
- **Decision**: Keep `docker-compose.yml` for `./scripts/dev.sh` and hybrid local development (`openspec/specs/developer-environment/spec.md`), updating only `frontend`'s container target port from `"3000:80"` to `"3000:8080"` so `docker compose --profile full up` matches unprivileged Nginx while keeping host port `3000` unchanged. Introduce `compose.daemon.yaml` (production-parity daemon stack) and `compose.podman.yaml` (Podman-specific overrides).
- **Hardening details**:
  - All services set `restart: unless-stopped`, `init: true`, `stop_grace_period: 30s`, `cap_drop: [ALL]`, and `security_opt: [no-new-privileges:true]`.
  - `db` (`postgres:16-alpine`) adds minimal `cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID]` because Postgres's official entrypoint runs `chown`/`su-exec postgres` during `initdb` on a fresh named volume (`postgres_daemon_data`). `backend` (`appuser`, uid `10001`) and `frontend` (`nginxinc/nginx-unprivileged:alpine`, uid `101`, port `8080`) run with zero `cap_add`.
  - `compose.podman.yaml` does **not** apply `userns_mode: keep-id` to `db` or `frontend` (which would break their internal UIDs `70`/`101` with named volumes); because `compose.daemon.yaml` uses named volumes rather than host bind mounts, rootless Podman handles volume ownership cleanly out of the box, leaving `compose.podman.yaml` strictly for Podman-specific runtime defaults (e.g., logging/SELinux-safe defaults and optional `keep-id:uid=10001,gid=10001` only if a host bind mount is ever added to `backend`).
  - `backend/Dockerfile` uses a startup script that runs `alembic upgrade head` and ends with `exec uvicorn ...` so `SIGTERM` reaches Uvicorn directly (no `/bin/sh` signal swallowing), and uses Python stdlib `urllib.request` in `HEALTHCHECK` (no `curl` dependency). `frontend/Dockerfile` uses BusyBox `wget -qO- http://127.0.0.1:8080/healthz` in `HEALTHCHECK`.
- **Alternatives considered**: Adding a `daemon` profile inside `docker-compose.yml` — rejected because daemon mode omits `--reload`, source bind mounts, and host Postgres port exposure (`5433`).

### 2. In-Process `DaemonRuntimeStatus` + `/healthz` & `/readyz` in FastAPI
- **Decision**: Model `DaemonRuntimeStatus` in `backend/app/workers/daemon_runtime.py` and serve `GET /healthz` and `GET /readyz` directly on the FastAPI app (proxied by Nginx), while keeping `GET /health` unchanged. `/readyz` performs its DB liveness check (`SELECT 1` with a `2s` timeout) through FastAPI's `Depends(get_db)` dependency rather than the global `engine` directly.
- **Rationale**: Single port, zero extra thread/socket overhead, direct access to `ws_manager` connection counts, and seamless compatibility with `backend/tests/conftest.py` SQLite `get_db` test overrides.
- **Graceful shutdown**: Lifespan shutdown marks `state="stopping"` (`ready=false`), closes active WebSockets via `ws_manager.close_all(code=1001, reason="Server shutting down")` (with per-socket `asyncio.wait_for(..., timeout=2.0)`), cancels the timer sweeper, awaits `drain_background_tasks(timeout=...)` (bounded via `asyncio.wait` + cancelling stragglers within `SHUTDOWN_GRACE_SECONDS`), and disposes `engine`.

### 3. Monotonic vs. Wall-Clock Wake Detection + Persistent Frontend Reconnect
- **Decision**:
  - Backend: Introduce pure deterministic functions in `backend/app/workers/daemon_runtime.py` (`detect_wake_gap`, `check_clock_sanity`, `compute_backoff_seconds`). `run_timer_sweeper()` waits on `stop_event` (`asyncio.wait_for(stop_event.wait(), timeout=sleep_seconds)`) and checks `(curr_wall - prev_wall) - (curr_mono - prev_mono) > WAKE_GAP_THRESHOLD_SECONDS` on every tick. On wake, `sweep_expired_timers()` runs immediately; transient DB errors transition to `degraded` with bounded exponential backoff (`5s -> 15s -> 30s -> 60s`) until DB recovers.
  - Frontend: Update `frontend/src/hooks/useHouseholdWebSocket.ts` so non-terminal disconnects keep retrying indefinitely at capped backoff (`30s` + jitter) instead of permanently halting after `MAX_RECONNECT_ATTEMPTS = 8` (~2 minutes). Terminal close codes (`4001`, `4003`) and `online`/`visibilitychange` fast-reconnect remain unchanged.
- **Rationale**: Always-open countertop tablets or desktop tabs remain `online` and `visible` while the host laptop sleeps overnight; without continuous capped backoff, they would exhaust 8 retries in ~2 minutes and never reconnect when the laptop wakes.

### 4. Concurrent Timeout-Bounded WebSocket Broadcasts + Right-Sized Async Pool for ≥ 8 Instances
- **Decision**:
  - Increase default non-SQLite SQLAlchemy pool settings in `backend/app/database.py` via `Settings`: `DB_POOL_SIZE=12`, `DB_MAX_OVERFLOW=20`, `DB_POOL_TIMEOUT=15`, keeping `pool_pre_ping=True` and `pool_recycle=1800`.
  - Refactor `ConnectionManager.broadcast()` in `backend/app/websocket.py` to fan out `send_json()` concurrently via `asyncio.gather(..., return_exceptions=True)` with `asyncio.wait_for(..., timeout=settings.WS_SEND_TIMEOUT_SECONDS)` (default `5.0s`), disconnecting and triggering a best-effort `ws.close()` on timed-out/errored sockets so receive loops do not leak.
  - Configure Nginx with `upstream backend_upstream { server backend:8000; keepalive 32; }`, `proxy_http_version 1.1`, and `map $http_upgrade $connection_upgrade { default upgrade; '' ''; }` with `proxy_set_header Connection $connection_upgrade;` so regular REST requests reuse upstream keepalive connections while WebSocket handshakes still upgrade cleanly.
- **Rationale**: 8+ simultaneous post-wake reconnects burst 32+ concurrent DB queries (`POST /ws/ticket` + `GET /appliances` + `GET /chores` + `GET /members`). Sizing `12 + 20 = 32` eliminates pool queueing while staying well below PostgreSQL's `max_connections=100`, and concurrent timeout-bounded WS fan-out isolates stalled mobile sockets.

### 5. Host Tailscale Serve + Loopback Binding (`127.0.0.1:${APP_PORT:-3000}`)
- **Decision**: Bind `frontend` to `127.0.0.1:${APP_PORT:-3000}:8080` and expose via host `tailscale serve --bg http://127.0.0.1:${APP_PORT:-3000}`. Configure `frontend/nginx.conf` with `server_name _;` and forwarded-proto preservation (`map $http_x_forwarded_proto $proxy_x_forwarded_proto { default $http_x_forwarded_proto; "" $scheme; }`), and add:
  - `CORS_ORIGIN_REGEX: Optional[str] = None` in `backend/app/config.py`, normalized via a Pydantic validator so empty/whitespace strings (`CORS_ORIGIN_REGEX=` in `.env`) become `None` (preventing Starlette from compiling `re.compile("")` and matching every origin with `allow_credentials=True`).
  - `FORWARDED_ALLOW_IPS: str = "127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"` passed to Uvicorn's `--forwarded-allow-ips` so per-client IP rate limiting in `routers/auth.py` isolates individual Tailscale clients behind Nginx/Tailscale Serve.
- **Rationale**: Tailscale Serve terminates valid Let's Encrypt HTTPS automatically, enabling iOS/Android PWA installation, Service Workers, Web Push, and `wss://` WebSockets without manual certs or public LAN exposure.

### 6. Thin Host Lifecycle Script (`scripts/daemon.sh`) with OS Auto-Start
- **Decision**: Provide `scripts/daemon.sh` that auto-detects `podman compose` vs `docker compose` (preferring Podman if active), invokes `compose.daemon.yaml` (+ `compose.podman.yaml` for Podman), pre-checks `.env` for non-default `JWT_SECRET`, queries `/healthz` + `/readyz` on `status`, streams `pg_dump` on `backup`, wraps `tailscale serve` on `tailscale-*`, and generates user-level `launchd` (macOS) or `systemd --user` (Linux) units on `install`/`uninstall`.
- **Rationale**: Mirrors `job-agent`'s zero-app-logic host bootstrap principle—all runtime behavior stays inside the containers, and host scripts only manage container lifecycle at login.

## Risks / Trade-offs

- **[Risk] Laptop sleeps mid-cycle and mobile/tablet clients lose WebSocket until wake** → **Mitigation**: Capped continuous reconnect backoff + `online`/`visibilitychange` fast reconnect in `useHouseholdWebSocket.ts` resyncs all TanStack Query caches on reconnect; server-side `timer_sweeper` catches up elapsed appliance timers immediately on wake and sends Web Push.
- **[Risk] `postgres:16-alpine` fails `initdb` under `cap_drop: [ALL]`** → **Mitigation**: Grant minimal `cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID]` to `db` only, while `backend` and `frontend` remain strictly `cap_drop: [ALL]` with zero `cap_add`.
- **[Risk] Blank `CORS_ORIGIN_REGEX=` in `.env` accidentally enables wildcard CORS with credentials** → **Mitigation**: Validator normalizes empty/whitespace strings to `None`, verified by unit tests.
- **[Risk] Non-development `ENVIRONMENT=production` fails boot if `.env` still has default `JWT_SECRET`** → **Mitigation**: `scripts/daemon.sh start` pre-checks `.env` and prints a clear one-liner (`openssl rand -hex 32`) if `JWT_SECRET` is unset or still the dev default.
- **[Risk] Hung outbound push HTTP request blocks shutdown past Compose's 30s `stop_grace_period`** → **Mitigation**: `drain_background_tasks(timeout=...)` bounds shutdown drain within `SHUTDOWN_GRACE_SECONDS` (`<= 20s` default) and cancels stragglers cleanly.

## Migration Plan

1. **Iteration 1 (Backend Runtime & Health)**: Add `daemon_runtime.py` pure helpers + `DaemonRuntimeStatus`, wire `/healthz`, `/readyz` (via `Depends(get_db)`), bounded `drain_background_tasks(timeout=...)`, and graceful `SIGTERM` lifespan shutdown + `ws_manager.close_all(1001)`.
2. **Iteration 2 (Sleep/Wake Timer Sweeper & Persistent Client Reconnect)**: Integrate wake-gap detection, clock-sanity guard, and transient DB `degraded` backoff/recovery into `timer_sweeper.py`, and remove the 8-attempt permanent reconnect ceiling in `useHouseholdWebSocket.ts`.
3. **Iteration 3 (≥ 8 Concurrent Instances & Tailscale Proxy Config)**: Add configurable DB pool sizing, concurrent timeout-bounded `ws_manager.broadcast()` (with best-effort close of stalled sockets), `CORS_ORIGIN_REGEX` (blank -> `None`), `FORWARDED_ALLOW_IPS`, `ProxyHeadersMiddleware` rate-limit tests, and ≥ 8-instance concurrency test suite.
4. **Iteration 4 (Hardened Containers & Daemon Compose Stack)**: Harden `backend/Dockerfile` (`exec uvicorn`, `appuser`, stdlib `HEALTHCHECK`) and `frontend/Dockerfile` (unprivileged Nginx `:8080`, BusyBox `wget` `HEALTHCHECK`), update `frontend/nginx.conf` (`$connection_upgrade`, `keepalive 32`, `server_name _;`, forwarded-proto), update `docker-compose.yml` frontend port to `3000:8080`, and add `compose.daemon.yaml` + `compose.podman.yaml` + `.env.example`.
5. **Iteration 5 (Host Daemon CLI, OS Auto-Start & Tailscale Runbook)**: Add `scripts/daemon.sh` (`start`/`stop`/`status`/`logs`/`backup`/`install`/`uninstall`/`tailscale-*`) and update `README.md` with laptop daemon + Tailscale Serve runbook.

Rollback is trivial at every iteration because all existing REST/WS/UI contracts and `scripts/dev.sh` workflows remain backwards-compatible.
