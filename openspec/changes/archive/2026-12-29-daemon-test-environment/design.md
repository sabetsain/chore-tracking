## Context

The Household Coordination App runs locally as a hardened, non-root containerized daemon (`compose.daemon.yaml` + `compose.podman.yaml`, managed by `scripts/daemon.sh`) bound to `127.0.0.1:${APP_PORT:-3000}` and optionally exposed to household mobile devices over HTTPS/WSS via `tailscale serve`.

Developers also use `./scripts/dev.sh` for fast local iteration (`localhost:5173` + `:8000` + Postgres `:5433`), and work on feature branches or git worktrees (`.worktrees/*`) before merging to `main`. However, `./scripts/dev.sh` does not exercise the production container images, Nginx reverse proxy, Service Worker/Web Push over Tailscale HTTPS, or Alembic startup migration entrypoint. Deploying an unmerged branch directly to the production daemon risks corrupting `postgres_daemon_data` with unmerged migrations, overwriting production container images, or invalidating live household login sessions.

## Goals / Non-Goals

**Goals:**
- Allow an operator to switch the local daemon on `127.0.0.1:${APP_PORT:-3000}` between `production` (default) and an isolated `test` environment via `scripts/daemon.sh` with zero Tailscale Serve reconfiguration.
- Guarantee complete database, container, image, and session-cookie isolation between `production` and `test` modes so live household data and sessions are never mutated or lost—even when `scripts/daemon.sh` is invoked from inside a git worktree.
- Validate Compose config and build test images **before** stopping the running production stack so broken feature builds cause zero production downtime.
- Support testing both the current checkout and any git worktree / local path via `--source <path>`.
- Make `test` mode unmistakable in CLI output (`daemon.sh status`, `/healthz`, `/readyz`, `/api/v1/meta`) and the Carbon v11 UI (`<Header>` and `Onboarding`), and prevent open browser tabs / installed PWAs from split-braining across `prod <-> test` switchovers.
- Ensure laptop reboots and OS login auto-start (`install`) always recover into `production` mode rather than leaving the household stuck on a stale test build.

**Non-Goals:**
- Running `production` and `test` simultaneously on two different ports or two different Tailscale Serve endpoints (mutually exclusive mode-switching on `APP_PORT` is the intended workflow).
- Automatic cloning or anonymizing of production database data into the test database (the test DB starts clean and can be wiped on demand with `--reset-db` / `test-reset`).
- Replacing `./scripts/dev.sh` for hot-reload inner-loop coding.

## Decisions

### 1. Isolated Compose Project (`-p chores-daemon-test`) + Overlay File (`compose.daemon.test.yaml`)
- **Decision**: Keep `compose.daemon.yaml` and `compose.podman.yaml` unchanged for production (anchored to `PRIMARY_REPO_ROOT` so the inferred project name remains `chores`) and add a thin overlay `compose.daemon.test.yaml` invoked with `-p chores-daemon-test -f <base>/compose.daemon.yaml [-f <base>/compose.podman.yaml] -f <overlay>/compose.daemon.test.yaml`.
- **Rationale**:
  - Because `compose.daemon.yaml` defines `postgres_daemon_data` without an explicit `name:`, Compose scopes volumes by project name (`chores_postgres_daemon_data` vs. `chores-daemon-test_postgres_daemon_data`). Production's existing volume is never renamed, moved, or touched.
  - Compose also prefixes built image names by project, so building test images never overwrites production images; switching back with `./scripts/daemon.sh prod` (`--no-build`) is instant.
  - Overriding `container_name` (`chores-daemon-test-{db,backend,frontend}`) prevents name collisions on both Podman and Docker.
  - Overriding `restart: "no"` (explicitly quoted so PyYAML 1.1 in `podman-compose` parses it as the string `"no"` rather than boolean `False`) ensures test containers never auto-restart after a host reboot before the LaunchAgent/systemd unit boots production.
  - Setting **fixed literal** backend env values in `compose.daemon.test.yaml` (`ENVIRONMENT: staging`, `APP_MODE: test`, `SESSION_COOKIE_NAME: chores_session_test`) rather than `${VAR:-...}` fallbacks ensures `.env`'s `ENVIRONMENT=production` cannot accidentally override test mode back to production.
- **Alternatives considered**:
  - *Single project with parameterized volume `name:`*: Risky because changing `volumes.postgres_daemon_data.name` in `compose.daemon.yaml` could orphan an existing live volume and would overwrite production images on every test build.
  - *Separate standalone `compose.test.yaml` duplicating all 130 lines*: Creates drift from production hardening (`cap_drop`, healthchecks, `stop_grace_period`, env vars).

### 2. Worktree-Safe `PRIMARY_REPO_ROOT` Anchoring, `--source <path>`, and `.env` Resolution
- **Decision**:
  - Separate `SCRIPT_REPO_ROOT` (the checkout containing the invoked `scripts/daemon.sh`) from `PRIMARY_REPO_ROOT` (resolved via `git -C "$SCRIPT_REPO_ROOT" rev-parse --git-common-dir` -> parent directory, falling back to `SCRIPT_REPO_ROOT`).
  - **All `production` Compose operations, `BACKUP_DIR`, and `install` MUST anchor to `PRIMARY_REPO_ROOT`**. Invoking `./scripts/daemon.sh test` or `./scripts/daemon.sh prod` from inside `.worktrees/my-feature` will always stop/start the real `chores` production project and `chores_postgres_daemon_data` volume rather than creating a stray `my-feature` project.
  - When `test` is invoked without `--source`, `SOURCE_ROOT` defaults to `SCRIPT_REPO_ROOT`; with `--source <path>`, `SOURCE_ROOT` is resolved to an absolute path.
  - `TEST_BACKEND_CONTEXT` (`${SOURCE_ROOT}/backend`) and `TEST_FRONTEND_CONTEXT` (`${SOURCE_ROOT}/frontend`) are always exported as **absolute paths** so Compose resolves build contexts cleanly even when mixing `${SOURCE_ROOT}/compose.daemon.yaml` with `${PRIMARY_REPO_ROOT}/compose.daemon.test.yaml`.
  - `APP_GIT_REF` is extracted with `git -C "$SOURCE_ROOT"` guarded against `set -euo pipefail` (handling detached `HEAD` as `detached@<short-sha>`, optional `+dirty` suffix, or empty in non-git dirs).
  - `.env` resolution checks `${SCRIPT_REPO_ROOT}/.env` first, then `${PRIMARY_REPO_ROOT}/.env`. `APP_PORT` is computed **after** `ENV_FILE` is resolved, and `--env-file "$ENV_FILE"` is passed to Compose only when `[ -f "$ENV_FILE" ]` (preventing `stop`/`status`/`test-reset` failures when `.env` is absent).

### 3. Session Cookie & Web Push Isolation on Shared Origin
- **Decision**:
  - `compose.daemon.test.yaml` sets `SESSION_COOKIE_NAME: chores_session_test` while production continues using `chores_session`. Because `backend/app/config.py` already supports `SESSION_COOKIE_NAME`, logging into `test` never overwrites a household member's production `HttpOnly` cookie.
  - Because browser `PushManager` subscriptions are origin-scoped (shared across `prod` and `test`), toggling Web Push off/on in `test` mode rotates the browser's push endpoint. To prevent silently breaking production Web Push delivery after returning to `prod`, the authenticated frontend in `production` mode idempotently re-syncs any active `registration.pushManager.getSubscription()` once per session via `api.subscribePush(...)` (`push_service.upsert_subscription` is already an idempotent upsert).

### 4. Pre-Flight Build, Mutual Exclusion, & Mode-Aware CLI in `scripts/daemon.sh`
- **Decision**:
  - **Active-mode detection (Podman 1.5.0 safe)**: Because `podman-compose 1.5.0` unconditionally passes `-a` to `ps` (returning `Exited` containers after reboot), `daemon.sh` detects **running** stacks via `"${ENGINE}" ps` (without `-a`) filtering on container names (`chores-daemon-test-*` vs `chores-daemon-*`) / `com.docker.compose.project` labels.
  - **`test [--source <path>] [--reset-db] [--no-build]`**:
    1. Validate `.env` / `JWT_SECRET` and verify `${SOURCE_ROOT}/backend/Dockerfile` and `${SOURCE_ROOT}/frontend/Dockerfile` exist.
    2. Run pre-flight `run_test_compose config >/dev/null` and (unless `--no-build`) `run_test_compose build` **while production stays up**. Any Compose or compile error aborts with zero production downtime.
    3. Gracefully stop production (`down` on `PRIMARY_REPO_ROOT` project, preserving `chores_postgres_daemon_data`).
    4. If `--reset-db`, run `down -v` strictly on `-p chores-daemon-test`.
    5. Start test stack with `up -d --no-build` on `-p chores-daemon-test` (~2–3s switchover).
  - **`prod [--build|--no-build]`** (default `--no-build`) & **`start [--no-build]`** (default `--build` for backwards compatibility with `GEMINI.md` §7): Unconditionally run `down` on `-p chores-daemon-test` (cleaning up running or exited test containers while preserving test volume), then bring up `production` anchored to `PRIMARY_REPO_ROOT`.
  - **`test-reset`**: Runs `down -v` strictly on `-p chores-daemon-test`, wiping only `chores-daemon-test_postgres_daemon_data`.
  - **`stop`**: Stops both `chores-daemon-test` and `production` stacks without touching any volumes.
  - **`restart [service]`**: In `test` mode, uses `run_test_compose restart` in-place (preserving `APP_GIT_REF` and built test images without losing `--source` context); in `production` mode, preserves existing restart behavior.
  - **`status`**: Reports detected `Mode` (`production`, `test`, or `stopped`), `Engine`, `App URL`, active container list, and probes `/healthz` + `/readyz`.
  - **`logs [service]`**: Follows logs of the currently active stack (`test` if running, otherwise `production`).
  - **`backup`**: Explicitly checks that `chores-daemon-db` is running via `"${ENGINE}" ps`; if not (e.g. `test` mode is active), exits non-zero refusing to archive test data into `./backups/`.

### 5. Runtime Mode Observability, Open-Tab Split-Brain Prevention, & Carbon `<Tag>`
- **Decision**:
  - Add `APP_MODE: Literal["production", "test"] = "production"` and `APP_GIT_REF: Optional[str] = None` (blank-string normalized to `None`) to `backend/app/config.py`.
  - Generate a per-process `boot_id` UUID in `DaemonRuntimeStatus.__init__`, and have `DaemonRuntimeStatus.snapshot()` read `settings.APP_MODE` and `settings.APP_GIT_REF` dynamically at call time (keeping `pytest` `monkeypatch` clean).
  - Expose `app_mode`, `git_ref`, and `boot_id` on `GET /healthz`, `GET /readyz`, and an unauthenticated `GET /api/v1/meta` endpoint — all returning `Cache-Control: no-store`.
  - Add `useAppMode()` in the frontend (called once in `RootView` inside `App.tsx`, passing optional `appMode` / `gitRef` props to `<Header>` and `<Onboarding>` so existing standalone unit tests in `Header.test.tsx` / `Onboarding.test.tsx` stay decoupled from `QueryClientProvider`).
  - Configure `useAppMode()` with `refetchOnWindowFocus: true` and `refetchOnReconnect: true`, and trigger `['app-meta']` refetch + `refreshMe()` on WebSocket reconnect / `4003` close. If an already-mounted app observes `app_mode` change (e.g. `test -> production` or `production -> test`), reload the page (`window.location.reload()`) so the browser loads the active container's bundle and active cookie session cleanly with zero split-brain.
  - Render the Carbon v11 indicator as `<span className="chores-test-env-badge" title={gitRef ? \`Test env (\${gitRef})\` : 'Test env'}><Tag type="magenta" size="sm">Test env</Tag></span>` (wrapping `<Tag>` because `@carbon/react` v11 swallows and deprecates `<Tag title>`). Place the badge outside `<HeaderName>` (`flex-shrink: 0`) with `min-width: 0; overflow: hidden; text-overflow: ellipsis;` on `.chores-header .cds--header__name` so `320px` mobile viewports never overflow.

## Risks / Trade-offs

- **[Risk] Brief household downtime while test mode is active on `APP_PORT`** → **Mitigation**: Pre-flight build eliminates downtime on compile errors and keeps switchover to ~2–3s; `Test env` `<Tag>` prevents confusion; `SESSION_COOKIE_NAME` preserves prod cookies; `daemon.sh prod` restores intact prod images in seconds; laptop reboot always recovers to `production`.
- **[Risk] Open browser tab / installed PWA holding both `chores_session` and `chores_session_test` cookies across a switchover** → **Mitigation**: `Cache-Control: no-store` on `/api/v1/meta`, `boot_id` / `app_mode` change detection on window focus, reconnect, and WS `4003` close, triggering a clean reload into the active environment.
- **[Risk] Testing Web Push in `test` mode rotates the same-origin browser PushSubscription** → **Mitigation**: Production mode idempotently re-syncs any active browser subscription via `api.subscribePush` once per session so production APNs/FCM delivery self-heals automatically.
- **[Risk] Invoking `daemon.sh` from inside `.worktrees/*` accidentally targeting a worktree-named production project** → **Mitigation**: `PRIMARY_REPO_ROOT` resolved via `git rev-parse --git-common-dir` anchors all production Compose calls, `BACKUP_DIR`, and `install` to the primary checkout.
