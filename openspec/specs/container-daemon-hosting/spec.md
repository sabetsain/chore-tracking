# container-daemon-hosting Specification

## Purpose

Defines the hardened non-root containerized daemon hosting stack for the Household Coordination App (`db`, `backend`, `frontend`), `/healthz` and `/readyz` runtime observability, laptop sleep/wake resilience and persistent client reconnect, concurrent multi-client capacity for at least 8 simultaneous instances, Tailscale Serve HTTPS/WSS ingress compatibility, and thin host login-bootstrap lifecycle tooling.

## Requirements

### Requirement: Hardened non-root container daemon packaging with Podman and Docker parity
The system SHALL provide `compose.daemon.yaml` and `compose.podman.yaml` paired with non-root `backend/Dockerfile` (`appuser`, `uid 10001`) and `frontend/Dockerfile` (unprivileged Nginx on `:8080`) using `restart: unless-stopped`, `init: true`, `stop_grace_period: 30s`, `cap_drop: [ALL]` (minimal `db` exceptions only), `no-new-privileges:true`, and loopback binding (`127.0.0.1:${APP_PORT:-3000}:8080`), while preserving `docker-compose.yml` dev workflows.

#### Scenario: Daemon stack launches cleanly in non-root hardened mode
- **WHEN** an operator starts the daemon stack via `podman compose -f compose.daemon.yaml -f compose.podman.yaml up -d` or `docker compose -f compose.daemon.yaml up -d`
- **THEN** PostgreSQL initializes using its named volume (`postgres_daemon_data`) with minimal `cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID]`, backend runs pending Alembic migrations and `exec`s single-worker Uvicorn (`--workers 1 --proxy-headers`) as `appuser` with `STOPSIGNAL SIGTERM` and Python stdlib `HEALTHCHECK` against `/healthz`, frontend runs unprivileged Nginx on port `8080` with `STOPSIGNAL SIGQUIT` and BusyBox `wget` `HEALTHCHECK`, and host exposure is restricted to `127.0.0.1:${APP_PORT:-3000}`

#### Scenario: Existing developer workflow remains unaffected
- **WHEN** a developer runs `./scripts/dev.sh`, `docker compose up -d`, or `docker compose --profile full up -d`
- **THEN** the existing hybrid and full-profile development workflows SHALL continue to operate identically on host port `3000` (with `docker-compose.yml` mapping `3000:8080` for unprivileged Nginx) without requiring daemon-specific environment variables

### Requirement: Daemon runtime health, readiness observability, and cooperative SIGTERM shutdown
The backend SHALL maintain a concurrency-safe `DaemonRuntimeStatus` snapshot (`starting | running | degraded | stopping`), expose `GET /healthz` (`200` liveness snapshot) and `GET /readyz` (`200` when ready, `503` otherwise) while preserving `GET /health`, and perform cooperative `SIGTERM`/`SIGINT` shutdown within `SHUTDOWN_GRACE_SECONDS` (`<= 25s`, strictly under Compose's `30s` `stop_grace_period`).

#### Scenario: Healthy daemon reports live runtime status on /healthz and /readyz
- **WHEN** the backend has completed startup, PostgreSQL responds to a liveness ping via `get_db`, and the timer sweeper task is active
- **THEN** `GET /healthz` and `GET /readyz` SHALL return `200` JSON containing `status`, `state="running"`, `ready=true`, `db_ok=true`, `sweeper_ok=true`, `active_ws_connections`, `last_sweep_at`, `last_wake_at`, `last_error`, and `uptime_seconds`

#### Scenario: Degraded daemon signals unready without crash-looping
- **WHEN** PostgreSQL is temporarily unreachable (e.g., during boot or post-wake resume) or the timer sweeper records DB connectivity errors
- **THEN** `GET /healthz` SHALL continue returning `200` with `state="degraded"`, `ready=false`, and diagnostic `last_error`, `GET /readyz` SHALL return `503`, and the daemon SHALL automatically recover to `state="running"` / `ready=true` once connectivity is restored

#### Scenario: Cooperative SIGTERM shutdown drains clients and background tasks cleanly
- **WHEN** the backend container receives `SIGTERM` (from `podman stop`, `docker compose down`, or laptop shutdown)
- **THEN** lifespan shutdown SHALL immediately transition `state="stopping"` (`ready=false`), close all active WebSocket connections with code `1001` (`Going Away`, bounded per-socket timeout), cancel the timer sweeper, drain in-flight background push tasks with a bounded timeout within `SHUTDOWN_GRACE_SECONDS`, dispose the SQLAlchemy engine, and exit cleanly with code `0`

### Requirement: Laptop sleep/wake resilience, timer-sweeper catch-up, and persistent client reconnect
The backend timer sweeper SHALL track wall-clock and monotonic timestamps via pure deterministic helpers (`detect_wake_gap`, `check_clock_sanity`, `compute_backoff_seconds`) to catch up elapsed timers immediately after laptop wake, guard backward clock jumps, and back off transient post-wake DB errors; frontend WebSocket clients SHALL keep retrying at capped backoff across extended laptop sleep on non-terminal disconnects.

#### Scenario: Laptop wakes after sleeping past an appliance timer deadline
- **WHEN** the laptop sleeps for longer than `WAKE_GAP_THRESHOLD_SECONDS` (default `90s`) while a running appliance's `timer_ends_at` elapses, and then the laptop wakes
- **THEN** `detect_wake_gap` SHALL detect the wall-clock vs. monotonic gap, record `last_wake_at`, log the wake event, and immediately execute `sweep_expired_timers()` so the household receives the idempotent completion alert once without waiting for another full sweep interval

#### Scenario: Backward clock jump blocks premature timer firing safely
- **WHEN** wall-clock time moves backward relative to the previous sweep timestamp by more than the allowed skew tolerance
- **THEN** `check_clock_sanity` SHALL flag the backward jump, log a warning, and skip the tick safely without corrupting `timer_notified_at` or crashing the sweeper loop

#### Scenario: Post-wake transient database outage triggers bounded exponential backoff and recovery
- **WHEN** `sweep_expired_timers()` encounters a transient database connectivity error immediately after wake
- **THEN** the sweeper SHALL transition runtime status to `degraded` (`db_ok=false`), sleep using bounded exponential backoff (`5s -> 15s -> 30s -> 60s`), and automatically restore `state="running"` (`db_ok=true`, `ready=true`) on the next successful sweep

#### Scenario: Always-open browser or kitchen tablet reconnects automatically after multi-hour sleep
- **WHEN** a visible browser tab or countertop tablet stays open while the host laptop sleeps for hours and later wakes
- **THEN** `useHouseholdWebSocket` SHALL continue retrying at capped backoff (`30s` + jitter) instead of permanently halting after 8 attempts, reconnect once the daemon is reachable, and resync TanStack Query caches (while still stopping immediately on terminal `4001`/`4003` closes)

### Requirement: Multi-instance concurrency for at least 8 simultaneous clients
The containerized stack SHALL reliably serve at least 8 simultaneous authenticated client instances (browser tabs, mobile PWAs, or countertop tablets) performing concurrent REST reads/mutations, active WebSocket sessions, and post-wake reconnect bursts without connection-pool exhaustion or head-of-line broadcast blocking.

#### Scenario: 8+ simultaneous WebSocket and REST clients stay in sync under concurrent load
- **WHEN** at least 8 authenticated client instances maintain simultaneous WebSocket connections and issue concurrent REST requests (e.g., chore updates, appliance transitions, and post-wake cache resyncs)
- **THEN** the backend SHALL service all requests without SQLAlchemy pool timeout (via configurable `DB_POOL_SIZE >= 12`, `DB_MAX_OVERFLOW >= 20`, `DB_POOL_TIMEOUT`) and deliver WebSocket broadcasts to all connected household instances

#### Scenario: One stalled client socket does not block broadcasts to other instances
- **WHEN** one of 8+ connected WebSocket clients stalls (e.g., mobile phone drops off Tailscale without sending TCP FIN) while another member triggers a state change
- **THEN** `ConnectionManager.broadcast()` SHALL fan out messages concurrently with a bounded per-connection send timeout (`WS_SEND_TIMEOUT_SECONDS`, default `5.0s`), disconnect and best-effort close the stalled socket, and deliver the update promptly to all remaining healthy instances

### Requirement: Tailscale Serve HTTPS/WSS ingress and reverse-proxy compatibility
The frontend Nginx reverse proxy and backend FastAPI application SHALL operate cleanly behind `tailscale serve` HTTPS termination (`https://<machine>.<tailnet>.ts.net` proxying to `http://127.0.0.1:${APP_PORT:-3000}`) so mobile PWAs, Service Workers, Web Push, `wss://` WebSockets, CORS, and per-client IP rate limiting work accurately over Tailscale.

#### Scenario: Tailscale MagicDNS origin connects over HTTPS and WSS
- **WHEN** a household member accesses the app via `https://<machine>.<tailnet>.ts.net` through `tailscale serve`
- **THEN** Nginx (`server_name _;`) SHALL serve the SPA and proxy `/api/` (using conditional `$connection_upgrade` so HTTP/1.1 upstream keepalive and WebSocket `Upgrade` both work) plus `/healthz` and `/readyz` while preserving `X-Forwarded-Proto` and `X-Forwarded-For`, and the backend SHALL allow configured Tailscale origins via `CORS_ORIGINS` / `CORS_ORIGIN_REGEX` (normalizing blank `CORS_ORIGIN_REGEX` to `None` so an empty env var never matches all origins)

#### Scenario: Login rate limiting isolates individual Tailscale clients behind proxy
- **WHEN** multiple household members connect through Nginx and `tailscale serve` from distinct Tailscale IPs (`100.x.y.z`) and one client triggers login failures
- **THEN** Uvicorn with `--proxy-headers` and configurable `FORWARDED_ALLOW_IPS` (including IPv4/IPv6 loopback and private container subnets) SHALL resolve each client's forwarded IP so rate limiting applies per client IP rather than blocking all other household instances behind the proxy

### Requirement: Thin host daemon lifecycle CLI and OS login auto-start bootstrap
The system SHALL provide a thin host management script (`scripts/daemon.sh`) with zero application business logic supporting `start`, `stop`, `restart`, `status`, `logs`, `backup`, `install`, `uninstall`, `tailscale-enable`, `tailscale-status`, and `tailscale-disable`, enabling automatic startup at user login on macOS (`launchd` LaunchAgent) and Linux (`systemd --user` service) so the container stack runs whenever the laptop is awake.

#### Scenario: Operator inspects live daemon health and container status
- **WHEN** an operator runs `./scripts/daemon.sh status`
- **THEN** the script SHALL auto-detect Podman or Docker, report container running/health states, and query `http://127.0.0.1:${APP_PORT:-3000}/healthz` and `/readyz`

#### Scenario: Operator installs OS login auto-start without duplicating app logic
- **WHEN** an operator runs `./scripts/daemon.sh install` on macOS or Linux
- **THEN** the script SHALL generate and enable a user-level service unit (`~/Library/LaunchAgents/com.sabetsain.chore-tracking.plist` on macOS invoking `podman machine start` when using Podman + compose `up -d`, or `~/.config/systemd/user/chore-tracking.service` on Linux) that starts the container daemon on login and stops cleanly on `uninstall`

#### Scenario: Operator enables Tailscale Serve exposure and creates on-demand DB backups
- **WHEN** an operator runs `./scripts/daemon.sh tailscale-enable` or `./scripts/daemon.sh backup`
- **THEN** `tailscale-enable` SHALL configure `tailscale serve --bg http://127.0.0.1:${APP_PORT:-3000}` (printing the MagicDNS URL) and `backup` SHALL stream a timestamped `pg_dump` archive into `./backups/` without stopping the running server

### Requirement: Isolated container daemon test environment overlay and project separation
The system SHALL provide a Compose override (`compose.daemon.test.yaml`) layered on `compose.daemon.yaml` (and `compose.podman.yaml` on Podman) under a dedicated Compose project (`chores-daemon-test`) with distinct container names (`chores-daemon-test-db`, `chores-daemon-test-backend`, `chores-daemon-test-frontend`), an isolated PostgreSQL data volume (`chores-daemon-test_postgres_daemon_data`), quoted `restart: "no"` reboot safety, fixed literal backend env overrides (`ENVIRONMENT: staging`, `APP_MODE: test`, `SESSION_COOKIE_NAME: chores_session_test` — not `${VAR:-...}` fallbacks), and configurable absolute `TEST_BACKEND_CONTEXT` / `TEST_FRONTEND_CONTEXT` build paths, preserving all non-root container hardening and loopback binding (`127.0.0.1:${APP_PORT:-3000}:8080`).

#### Scenario: Starting test mode isolates database volume, images, and session cookies from production
- **WHEN** an operator starts the test daemon stack via `./scripts/daemon.sh test`
- **THEN** `scripts/daemon.sh` validates `.env` and runs pre-flight `compose config` and test image builds before stopping production, then gracefully stops the production daemon stack anchored to `PRIMARY_REPO_ROOT` (preserving `chores_postgres_daemon_data` and cached production images), launches `chores-daemon-test` backed by `chores-daemon-test_postgres_daemon_data` on `127.0.0.1:${APP_PORT:-3000}`, and configures `SESSION_COOKIE_NAME=chores_session_test` so existing production `chores_session` cookies are never overwritten

#### Scenario: Building test mode from an unmerged git worktree or feature directory
- **WHEN** an operator runs `./scripts/daemon.sh test --source <path>` (or invokes `./scripts/daemon.sh test` from inside a git worktree)
- **THEN** `scripts/daemon.sh` resolves `PRIMARY_REPO_ROOT` via `git rev-parse --git-common-dir` for all production commands, validates that `<path>/backend/Dockerfile` and `<path>/frontend/Dockerfile` exist, resolves `.env` (falling back to `PRIMARY_REPO_ROOT/.env` if absent in a worktree) before evaluating `APP_PORT`, exports absolute `TEST_BACKEND_CONTEXT` / `TEST_FRONTEND_CONTEXT` and detached-HEAD-safe `APP_GIT_REF`, builds test images before stopping production, and starts the test stack from `<path>`

#### Scenario: Invalid source path or broken build fails without disrupting running production daemon
- **WHEN** an operator runs `./scripts/daemon.sh test --source /nonexistent/path` or builds a branch with a failing Dockerfile/Compose config while production is running
- **THEN** `scripts/daemon.sh` exits non-zero with a clear error during pre-flight validation/build before stopping the running production daemon

#### Scenario: Resetting test database never affects production data
- **WHEN** an operator runs `./scripts/daemon.sh test --reset-db` or `./scripts/daemon.sh test-reset`
- **THEN** only the `chores-daemon-test` Compose project's containers and `chores-daemon-test_postgres_daemon_data` volume are removed, leaving production's `chores_postgres_daemon_data` volume untouched

### Requirement: Runtime app mode metadata on health and meta endpoints
The backend SHALL support `APP_MODE` (`production` | `test`, default `production`) and optional `APP_GIT_REF` (normalizing blank strings to `None`) in `backend/app/config.py`, generate a per-process `boot_id` UUID in `DaemonRuntimeStatus`, expose `app_mode`, `git_ref`, and `boot_id` dynamically in `GET /healthz` and `GET /readyz`, and provide an unauthenticated `GET /api/v1/meta` endpoint returning `{"app_mode": ..., "git_ref": ..., "boot_id": ...}` with `Cache-Control: no-store`.

#### Scenario: Test daemon reports test mode on /healthz, /readyz, and /api/v1/meta
- **WHEN** the backend runs with `APP_MODE=test` and `APP_GIT_REF=feat/pantry@abc1234`
- **THEN** `GET /healthz`, `GET /readyz`, and `GET /api/v1/meta` SHALL return `Cache-Control: no-store` and include `"app_mode": "test"`, `"git_ref": "feat/pantry@abc1234"`, and a non-empty `"boot_id"`

#### Scenario: Default production daemon reports production mode
- **WHEN** the backend runs without `APP_MODE` set (or with `APP_GIT_REF=""`)
- **THEN** `GET /healthz`, `GET /readyz`, and `GET /api/v1/meta` SHALL report `"app_mode": "production"`, `"git_ref": null`, and a non-empty `"boot_id"`

### Requirement: Reboot-safe production recovery and mode-aware daemon lifecycle switching
`scripts/daemon.sh` SHALL anchor production operations, `backups/`, and `install` to `PRIMARY_REPO_ROOT`, detect running stacks via `${ENGINE} ps` (without `-a`, avoiding `podman-compose` `ps -a` false positives on exited containers), support mutually exclusive mode switching (`test`, `prod`, `test-reset`) on `APP_PORT`, keep `start` and OS login auto-start (`install`) booting `production` mode after stopping any test stack, and make `stop`, `restart`, `status`, `logs`, and `backup` mode-aware.

#### Scenario: Switching back to production restores live household stack rapidly
- **WHEN** an operator runs `./scripts/daemon.sh prod` (or `./scripts/daemon.sh start`) while `test` mode is active (including from inside a git worktree)
- **THEN** `scripts/daemon.sh` stops and removes `chores-daemon-test` containers (releasing `APP_PORT`), starts the `PRIMARY_REPO_ROOT` production daemon stack backed by `chores_postgres_daemon_data` (`prod` defaulting to `--no-build` to reuse intact production images; `start` preserving its `--build` default), and reports production availability on `http://127.0.0.1:${APP_PORT}`

#### Scenario: Inspecting status accurately reports active daemon mode on Podman and Docker
- **WHEN** an operator runs `./scripts/daemon.sh status` while `test` mode is running (or after test containers have exited)
- **THEN** `scripts/daemon.sh` uses `${ENGINE} ps` (running containers only) to report `Mode: test` only when `chores-daemon-test` containers are actively running (and `Mode: stopped` if all containers are exited), lists active containers, and probes `/healthz` and `/readyz`

#### Scenario: Backup command refuses to archive test database as production backup
- **WHEN** an operator runs `./scripts/daemon.sh backup` while `test` mode is active and production `chores-daemon-db` is stopped
- **THEN** `scripts/daemon.sh` exits non-zero with a clear diagnostic explaining that production `db` is not running and refusing to back up the test database into `./backups/`

#### Scenario: Laptop reboot recovers into production mode automatically
- **WHEN** the host machine reboots while `test` mode was previously active and OS login auto-start (`install`) is enabled
- **THEN** test containers do not auto-start (`restart: "no"`), and the LaunchAgent / systemd user unit invokes `PRIMARY_REPO_ROOT/scripts/daemon.sh start --no-build`, which cleans up any exited test containers and boots the `production` daemon stack cleanly

### Requirement: Same-Origin Production Web Push Self-Healing After Test Mode
When an authenticated client loads in `production` mode with an active browser `PushManager` subscription, the frontend SHALL idempotently re-sync that subscription with the backend (`POST /api/v1/push/subscribe`) once per session so any browser push endpoint rotation performed during `test`-mode testing automatically heals production Web Push delivery.

#### Scenario: Production push subscription self-heals after returning from test mode
- **WHEN** a user toggles Web Push during a `test`-mode session (rotating the browser's `PushSubscription` endpoint on the shared origin) and later returns to `production` mode
- **THEN** the authenticated production frontend detects the active browser `PushSubscription` and idempotently upserts it to the production backend once per session without requiring the user to toggle Push off and on again
