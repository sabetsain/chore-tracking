# Spec Delta

## ADDED Requirements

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
