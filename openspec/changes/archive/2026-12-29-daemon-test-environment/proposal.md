## Why

Today, testing unmerged feature branches or git worktrees in the exact production-like daemon topology (containerized PostgreSQL 16, Alembic migrations, FastAPI/Uvicorn, Nginx, WebSockets, Web Push, and Tailscale HTTPS on real phones) requires either deploying experimental code directly onto the live household daemon—risking irreversible Alembic migrations or dirtying `postgres_daemon_data`—or relying on the non-containerized `./scripts/dev.sh` stack, which lacks Nginx, HTTPS/WSS, and container hardening parity. Adding an optional, isolated **daemon test mode** lets the operator restart the local daemon on demand to serve a feature branch or worktree safely on the same `APP_PORT` / Tailscale Serve endpoint before merging to `main`, and cleanly switch back to production afterward with zero impact on live household data or sessions.

## What Changes

- **Isolated Test Daemon Compose Overlay (`compose.daemon.test.yaml`)**: Adds a Compose override layered on top of `compose.daemon.yaml` (and `compose.podman.yaml` on Podman) run under a dedicated Compose project (`chores-daemon-test`) with distinct container names (`chores-daemon-test-{db,backend,frontend}`), an isolated PostgreSQL data volume (`chores-daemon-test_postgres_daemon_data`), quoted `restart: "no"` reboot safety, fixed literal env overrides (`ENVIRONMENT=staging`, `APP_MODE=test`, `SESSION_COOKIE_NAME=chores_session_test`), and configurable `TEST_BACKEND_CONTEXT` / `TEST_FRONTEND_CONTEXT` build paths for testing any local branch or git worktree.
- **Mode-Switching Daemon CLI (`scripts/daemon.sh`)**:
  - Anchors all `production` Compose operations, `BACKUP_DIR`, and `install` to `PRIMARY_REPO_ROOT` (resolved via `git rev-parse --git-common-dir`), so invoking `daemon.sh` from inside a git worktree never alters production's Compose project name (`chores`) or `chores_postgres_daemon_data` volume.
  - Adds `test [--source <path>] [--reset-db] [--no-build]` to validate `.env` and source Dockerfiles, run pre-flight `compose config` and test image builds **before** stopping production, gracefully stop production (preserving `postgres_daemon_data`), optionally wipe only the test DB volume, and start the test daemon stack on `127.0.0.1:${APP_PORT:-3000}`.
  - Adds `prod [--build|--no-build]` (defaulting to `--no-build` for fast rollback to intact production images) and updates `start` (keeping its `--build` default) to automatically stop the test daemon if running before starting production on `APP_PORT`.
  - Adds `test-reset` to wipe the isolated test database volume (`chores-daemon-test_postgres_daemon_data`) without ever touching production data.
  - Updates `stop`, `restart`, `status`, and `logs` to be mode-aware (using `${ENGINE} ps` without `-a` so Podman's `ps -a` behavior never misclassifies exited test containers as active), and refuses `backup` while `test` mode is active and production `db` is stopped.
  - Preserves OS login auto-start (`install`) reboot safety so laptop reboots always boot `production` mode.
- **Backend Runtime Mode Metadata**: Adds `APP_MODE` (`production` | `test`, default `production`), optional `APP_GIT_REF` (blank normalized to `None`), and a per-process `boot_id` UUID in `DaemonRuntimeStatus`, exposed on `GET /healthz`, `GET /readyz`, and an unauthenticated `GET /api/v1/meta` endpoint with `Cache-Control: no-store`.
- **Unmistakable Carbon v11 Test Environment Indicator & Mode-Switch Resilience**:
  - Adds `useAppMode()` (querying `GET /api/v1/meta` with window-focus / reconnect refresh and automatic reload on `app_mode` or `boot_id` switchover so open tabs/PWAs never split-brain across dual cookies).
  - Renders a calm, high-contrast Carbon `<Tag type="magenta" size="sm">Test env</Tag>` wrapped in a `<span title={...}>` tooltip element in the `48px` `<Header>` and `Onboarding` view whenever `app_mode === "test"`.
  - Self-heals same-origin Web Push subscriptions in `production` mode via idempotent re-sync if a browser subscription was rotated during `test`-mode push testing.

## Capabilities

### New Capabilities
*(None — extends existing daemon hosting and Carbon design system capabilities.)*

### Modified Capabilities
- `container-daemon-hosting`: Adds isolated daemon test-mode packaging (`compose.daemon.test.yaml`), worktree-safe `PRIMARY_REPO_ROOT` anchoring, pre-flight test builds, mode-switching CLI commands (`test`, `prod`, `test-reset`, mode-aware `start`/`stop`/`restart`/`status`/`logs`, guarded `backup`), cookie and database volume isolation, runtime `app_mode` / `git_ref` / `boot_id` observability on `/healthz`/`/readyz`/`/api/v1/meta`, and reboot-safe production recovery.
- `carbon-design-system`: Adds a visible, non-intrusive Carbon v11 `<Tag>` environment indicator in the UI Shell `<Header>` (with `320px` overflow-safe truncation) and `Onboarding` screen whenever `app_mode === "test"`, plus focus/reconnect mode refresh and split-brain prevention.

## Impact

- **Container & Ops Config**: New `compose.daemon.test.yaml`; updates to `scripts/daemon.sh`, `README.md`, `DESIGN.md`, and `GEMINI.md` §7. `compose.daemon.yaml` and `compose.podman.yaml` remain backwards-compatible with existing production volumes.
- **Backend**: `backend/app/config.py`, `backend/app/workers/daemon_runtime.py`, `backend/app/main.py` (`/healthz`, `/readyz`, `/api/v1/meta`), and unit tests in `backend/tests/test_daemon_runtime.py`.
- **Frontend**: `frontend/src/hooks/useAppMode.ts`, `frontend/src/api/client.ts` (`getAppMeta`), `frontend/src/hooks/useHouseholdWebSocket.ts` (`4003` refresh), `frontend/src/App.tsx` (lifted `useAppMode` + production push subscription self-heal), `frontend/src/components/Header.tsx`, `frontend/src/components/Onboarding.tsx`, `frontend/src/styles/shell.scss`, and Vitest coverage.
- **Zero Production Data Risk**: Production volume (`chores_postgres_daemon_data`) is never mounted by test containers, broken test builds fail before stopping production, and production cookies (`chores_session`) are never overwritten by test sessions (`chores_session_test`).
