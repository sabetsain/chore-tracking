# Household Coordination App 🏠

A self-hosted, mobile-first Progressive Web App (PWA) designed for trusted shared households and roommates to coordinate chores fairly, track shared appliance status, and stay in sync in real time without friction.

> **Canonical Docs**: [`INTENT.md`](./INTENT.md) (Product & Engineering North Star) · [`DESIGN.md`](./DESIGN.md) (IBM Carbon Design System v11) · [`docs/handoff.md`](./docs/handoff.md) (Session Handoff & Architecture Snapshot) · [`ROADMAP.md`](./ROADMAP.md) (Non-Binding Future Explorations)

---

## ✨ What's New & Core Features

- **🎨 IBM Carbon Design System v11 UI Overhaul**:
  - Built on official `@carbon/react`, `@carbon/styles`, and `@carbon/icons-react` with **Gray 10 (`g10`)** light mode and **Gray 100 (`g100`)** dark mode, IBM Plex Sans/Mono typography, and Carbon 2x Responsive Grid.
  - **Mobile-First Chrome**: Canonical `48px` dark Carbon UI Shell `<Header>` with slide-over Account panel on desktop, plus a fixed 3-tab mobile bottom navigation bar (`Appliances`, `Chores`, `Settings`) with `48px` touch targets and zero `390px` overflow.
  - **Decluttered Tiles & Progressive Disclosure**: Single primary CTA per card, `OverflowMenu` (`⋮`) for secondary/destructive actions with confirmation modals, crisp geometric SVG tally marks, and optional Web Audio/haptics/confetti behind Settings `<Toggle>` switches.
- **⚡ Zero-Friction Onboarding & Auth**:
  - Instant household creation with 6-character alphanumeric invite codes (e.g., `ABC123`).
  - Roommates join with a friendly nickname and optional 4-digit PIN (Invite Code + Nickname + PIN on Log In). No email verification or passwords required.
- **🔄 Equitable Chore Rotation & 1-Tap Duty Logging**:
  - **Effort-Balanced Weekly Rotation**: Partitions active chores into effort-weighted buckets (LPT algorithm) and rotates them among active roommates each week (anchored to Sunday), with confirmation before re-shuffling.
  - **Unambiguous Completion**: Single weekly chores use one full-width `Mark Done` / `Undo` CTA; continuous duty chores feature 1-tap `+ Log Duty` with toast feedback plus `Log with note`.
  - **"Up for Grabs" Pool & Flexible Overrides**: Unassigned chores or chores from roommates marked as "Away" are pooled for anyone to claim/unclaim, alongside 1-to-1 chore swaps and active-member reassignments.
- **🧺 Custom Linear-Cycle Appliance Tracking**:
  - Seeded presets (Washer, Dryer, Dishwasher) plus custom household appliances configured as deterministic 2–5 step linear cycles (`empty`, `dirty`, `running`, `needs_attention`, `clean`), full CRUD including safe appliance deletion (`DELETE /api/v1/appliances/{id}`), and UTC-normalized countdown timers/elapsed labels.
  - **Mandatory Run Timers & Human Confirmation**: Timed cycles alert the household when finished and require explicit human confirmation before advancing, with mid-cycle abort/reset confirmation and a full state audit trail.
- **📡 Real-Time Live Sync & Web Push Notifications**:
  - Single-use ticket-authenticated WebSockets broadcast state changes (`APPLIANCE_STATE_CHANGED`, `APPLIANCE_DELETED`, `CHORE_UPDATED`, `MEMBER_STATUS_CHANGED`, `INVITE_CODE_REGENERATED`) in real time with automatic reconnect resync.
  - Standards-compliant Web Push (VAPID) notifications when appliances finish or chores are assigned, plus installable iOS/Android PWA support and countertop kiosk wake-lock mode.

---

## ⚡ Quick Start: Run the Daemon & Connect from Mobile

### 1. Run the Local Daemon (Runs Whenever Your Laptop Is Awake)

Requires **Podman** (preferred, auto-detected) or **Docker** with Compose v2.

```bash
# 1. Create .env from template and set a strong JWT_SECRET
cp .env.example .env
openssl rand -hex 32   # Paste into JWT_SECRET= in .env (and set ENVIRONMENT=production)

# 2. Build & start the 3-container daemon stack (db, backend, frontend)
./scripts/daemon.sh start

# 3. (Optional) Enable OS auto-start on login (macOS LaunchAgent / Linux systemd --user)
./scripts/daemon.sh install

# 4. Verify health
./scripts/daemon.sh status
```

- Open **`http://127.0.0.1:3000`** on your laptop.
- **Running alongside other local daemons?** The stack binds only to `127.0.0.1:${APP_PORT:-3000}` with dedicated container names (`chores-daemon-db`, `chores-daemon-backend`, `chores-daemon-frontend`) and networks. If another daemon already uses port `3000`, set `APP_PORT=3001` (and update `CORS_ORIGINS`) in `.env` before starting.

### 2. Connect from Your Phone (Mobile / PWA via Tailscale)

Using **Tailscale Serve** gives your phone automatic HTTPS (`https://<laptop>.<tailnet>.ts.net`), which is required for installing as a full-screen iOS/Android PWA, WebSockets (`wss://`), and Web Push notifications — without opening router ports.

1. **Install Tailscale** on your laptop and on your phone, signed into the same tailnet.
2. **Expose the daemon over Tailscale HTTPS**:
   - If this is the only service using Tailscale Serve port `443`:
     ```bash
     ./scripts/daemon.sh tailscale-enable
     ```
   - If **another daemon** (e.g. another self-hosted app on your laptop) already uses HTTPS port `443` on Tailscale Serve, map Chores to a separate HTTPS port such as `8443`:
     ```bash
     tailscale serve --bg --https=8443 http://127.0.0.1:3000
     tailscale serve status
     ```
3. **Allow your Tailscale origin in `.env`** and restart the backend:
   ```env
   CORS_ORIGIN_REGEX=^https://[a-zA-Z0-9-]+\.[a-zA-Z0-9-]+\.ts\.net(:[0-9]+)?$
   ```
   ```bash
   ./scripts/daemon.sh restart backend
   ```
4. **Open & Install on Mobile**:
   - Visit the `https://<your-laptop>.<your-tailnet>.ts.net` (or `:8443`) URL printed by `tailscale serve status`.
   - **iOS (Safari)**: Tap **Share → Add to Home Screen** (enables full-screen PWA & Web Push).
   - **Android (Chrome)**: Tap **Install App** (or menu **⋮ → Add to Home screen**).
   - Create your household on one device, copy the 6-character **Invite Code** from **Settings** (or the Account menu), and share it with roommates to join.

---

## 🚀 Full-Stack Container Deployment (Production Simulation)

Deploy the entire containerized production stack (PostgreSQL 16, FastAPI backend, Nginx frontend) using Docker Compose profiles:

```bash
docker compose --profile full up -d
```

- **Frontend Application**: [http://localhost:3000](http://localhost:3000) (or port configured in `docker-compose.yml`)
- **Backend API & Interactive Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **Database**: PostgreSQL on port `5433` (mapped from container 5432)

To stop all containers:
```bash
docker compose --profile full down
```

> [!NOTE]
> Running `docker compose up -d` without `--profile full` boots strictly the isolated database container (`chores-db`) on port `5433`, which is used for hybrid local development.

---

## 💻 Laptop Container Daemon & Tailscale Hosting

Run the hardened, non-root 3-container daemon stack (`db`, `backend`, `frontend`) continuously while your laptop is awake, bound strictly to loopback (`127.0.0.1:${APP_PORT:-3000}`) and optionally exposed over HTTPS/WSS to your household via `tailscale serve`.

### 1. Configure `.env` with Production Secrets

Copy `.env.example` to `.env` and replace the default `JWT_SECRET` (and `POSTGRES_PASSWORD`) before starting:

```bash
cp .env.example .env
openssl rand -hex 32   # Paste output into JWT_SECRET in .env
```

Key daemon variables in `.env`:

| Variable | Default | Purpose |
|---|---|---|
| `ENVIRONMENT` | `production` (in `compose.daemon.yaml`) | Rejects default `JWT_SECRET` at boot when not `development` |
| `APP_PORT` | `3000` | Loopback port mapped to Nginx `:8080` (`127.0.0.1:${APP_PORT}:8080`) |
| `JWT_SECRET` | *(required)* | Strong random secret (`openssl rand -hex 32`) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `chores` / `chores_secret` / `chores_db` | PostgreSQL credentials (`postgres_daemon_data` named volume) |
| `CORS_ORIGINS` | `["http://localhost:3000","http://127.0.0.1:3000"]` | Allowed browser origins |
| `CORS_ORIGIN_REGEX` | *(blank → `None`)* | Optional regex for Tailscale MagicDNS (e.g. `^https://[a-zA-Z0-9-]+\.[a-zA-Z0-9-]+\.ts\.net$`) |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` | Trusted proxy CIDRs for per-client IP rate limiting |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` / `DB_POOL_TIMEOUT` | `12` / `20` / `15` | Async SQLAlchemy pool sized for ≥ 8 concurrent clients |
| `WS_SEND_TIMEOUT_SECONDS` / `SHUTDOWN_GRACE_SECONDS` | `5.0` / `20.0` | Stalled-socket timeout and graceful `SIGTERM` drain cap |
| `WAKE_GAP_THRESHOLD_SECONDS` / `CLOCK_BACKWARD_SKEW_SECONDS` | `90.0` / `5.0` | Sleep/wake catch-up threshold and backward-clock guard |

### 2. Start, Stop & Inspect via `./scripts/daemon.sh`

`scripts/daemon.sh` auto-detects `podman compose` (preferred when active) or `docker compose`. Override with `CONTAINER_ENGINE=podman` or `CONTAINER_ENGINE=docker`.

```bash
./scripts/daemon.sh start             # Validates .env/JWT_SECRET and runs compose up -d --build
./scripts/daemon.sh start --no-build  # Start production without rebuilding images
./scripts/daemon.sh prod              # Switch back to production from test mode (--no-build default)
./scripts/daemon.sh prod --build      # Switch back to production and rebuild images
./scripts/daemon.sh test              # Validate & build isolated chores-daemon-test stack, then switch
./scripts/daemon.sh test --source <path> # Test another local branch or git worktree against prod topology
./scripts/daemon.sh test --reset-db   # Wipe test DB volume before starting test stack
./scripts/daemon.sh test --no-build   # Start test stack without rebuilding test images
./scripts/daemon.sh test-reset        # Remove test containers and chores-daemon-test_postgres_daemon_data
./scripts/daemon.sh status            # Active mode, engine, container states, /healthz, and /readyz
./scripts/daemon.sh logs              # Follow logs for all services in active stack (--tail=100)
./scripts/daemon.sh logs backend      # Follow logs for one service (db, backend, frontend)
./scripts/daemon.sh restart           # Restart active stack cleanly (in-place in test mode; or: restart backend)
./scripts/daemon.sh stop              # Stop test and production stacks (preserves data volumes)
```

Equivalent direct Compose commands:

```bash
# Podman (rootless)
podman compose -f compose.daemon.yaml -f compose.podman.yaml up -d --build

# Docker
docker compose -f compose.daemon.yaml up -d --build
```

#### Pre-Merge Test Mode Safety Guarantees

- **Strict Isolation**: `test` mode runs under `-p chores-daemon-test` (`compose.daemon.test.yaml`) with dedicated containers (`chores-daemon-test-{db,backend,frontend}`), its own PostgreSQL volume (`chores-daemon-test_postgres_daemon_data`), and a separate session cookie (`chores_session_test`) so production data and logins are never touched.
- **Zero-Downtime Pre-Flight**: `daemon.sh test` validates Compose `config` and builds test images (including `--source <path>` worktrees, with `.env` fallback to `PRIMARY_REPO_ROOT`) *before* stopping production — invalid paths or broken builds abort safely with production still running.
- **Reboot & Backup Safety**: Test containers set quoted `restart: "no"` and `daemon.sh install` anchors auto-start to `PRIMARY_REPO_ROOT`, so OS reboots recover to `production`. `backup` refuses to run unless production `chores-daemon-db` is running, and `restart` operates in-place while in `test` mode.
- **UI Indicator & Self-Heal**: When `APP_MODE=test`, `<Header>` and `Onboarding` render a `magenta` Carbon `Test env` `<Tag>` whose tooltip displays `APP_GIT_REF`. Open browser tabs/PWAs auto-reload when `app_mode` changes (`production` ↔ `test`) and re-sync Web Push subscriptions once per session upon returning to `production`.

### 3. OS Login Auto-Start

Register a user-level login unit so the daemon stack starts automatically whenever you sign in (with no app logic on the host):

```bash
./scripts/daemon.sh install     # Enable OS auto-start
./scripts/daemon.sh uninstall   # Disable and remove OS auto-start unit
```

- **macOS (`Darwin`)**: installs `~/Library/LaunchAgents/com.sabetsain.chore-tracking.plist` (runs `podman machine start || true` when using Podman, then `./scripts/daemon.sh start --no-build`).
- **Linux**: installs `~/.config/systemd/user/chore-tracking.service` and runs `systemctl --user enable --now chore-tracking.service`. For headless boot before login, run `loginctl enable-linger "$USER"`.

### 4. HTTPS / WSS Access over Tailscale Serve

Expose the loopback-bound frontend (`http://127.0.0.1:${APP_PORT:-3000}`) safely to your tailnet with automatic Let's Encrypt HTTPS for PWAs, Web Push, and `wss://` WebSockets:

```bash
./scripts/daemon.sh tailscale-enable   # Runs: tailscale serve --bg http://127.0.0.1:${APP_PORT:-3000}
./scripts/daemon.sh tailscale-status   # Shows active tailscale serve routes
./scripts/daemon.sh tailscale-disable  # Disables HTTPS proxy on port 443
```

Make sure `CORS_ORIGIN_REGEX` in `.env` allows your MagicDNS hostname if cross-origin requests are used, then restart the stack (`./scripts/daemon.sh restart`).

### 5. On-Demand Database Backup & Restore

Create a timestamped gzipped `pg_dump` in `./backups/` without stopping the running server (refuses to run unless production `chores-daemon-db` is running; switch back with `./scripts/daemon.sh prod` if `test` mode is active):

```bash
./scripts/daemon.sh backup
# Outputs: ./backups/chore_tracking_<YYYYMMDDTHHMMSSZ>.sql.gz
```

Restore a backup into the running `db` container (match `POSTGRES_USER` / `POSTGRES_DB` from `.env`):

```bash
# Docker
gunzip -c backups/chore_tracking_<timestamp>.sql.gz \
  | docker compose -f compose.daemon.yaml exec -T db psql -U chores -d chores_db

# Podman
gunzip -c backups/chore_tracking_<timestamp>.sql.gz \
  | podman compose -f compose.daemon.yaml -f compose.podman.yaml exec -T db psql -U chores -d chores_db
```

### 6. Troubleshooting

- **Probes**: `GET http://127.0.0.1:3000/healthz` returns `200` with live daemon state (`starting`, `running`, `degraded`, `stopping`), `db_ok`, `sweeper_ok`, `active_ws_connections`, `last_sweep_at`, `last_wake_at`, `last_error`, `app_mode`, `git_ref`, and `boot_id`. `GET /readyz` returns `200` only when DB and sweeper are healthy (`503` otherwise). Unauthenticated `GET /api/v1/meta` returns `{app_mode, git_ref, boot_id}`; all three endpoints send `Cache-Control: no-store`.
- **Startup fails with `JWT_SECRET` error**: Ensure `.env` exists and `JWT_SECRET` is neither empty nor `dev_jwt_secret_key_change_in_production` (`openssl rand -hex 32`).
- **Sleep / wake recovery**: After waking the laptop, the timer sweeper detects elapsed sleep gaps (`> WAKE_GAP_THRESHOLD_SECONDS`), updates `last_wake_at`, and runs an immediate catch-up sweep. Open browser tabs/tablets automatically reconnect via capped backoff (30s + jitter). If the DB is still resuming, `/readyz` temporarily returns `503` (`state="degraded"`) until connectivity recovers.
- **Inspect logs**: `./scripts/daemon.sh logs backend` or `./scripts/daemon.sh status`.

---

## 🛠️ Hybrid Local Development Setup

In the hybrid setup, PostgreSQL runs isolated in a lightweight Docker container while FastAPI and Vite run natively on the host for instant hot-reloading and direct debugger attachment.

### Prerequisites
- Python 3.12+
- Node.js 20+ & npm
- Docker / Podman (with Docker Compose v2)

### Quickstart: All-in-One Runner

Run the full hybrid development stack with a single command:

```bash
./scripts/dev.sh
```

This will automatically:
1. Start the PostgreSQL container (`chores-db`) in the background.
2. Probe database socket readiness (`./scripts/wait-for-db.sh`).
3. Run pending database migrations to head (`./scripts/migrate.sh up`).
4. Concurrently launch FastAPI (:8000) and Vite (:5173).

Press `Ctrl+C` to gracefully terminate local servers. The database container will remain running in the background for instant restarts.

### Modular Development Commands

The `scripts/dev.sh` orchestrator supports granular subcommands:

```bash
./scripts/dev.sh all       # Start DB, migrate, and run backend + frontend concurrently (default)
./scripts/dev.sh backend   # Start DB, migrate, and run only FastAPI (:8000)
./scripts/dev.sh frontend  # Run only Vite dev server (:5173)
./scripts/dev.sh db        # Start DB container and wait for readiness
./scripts/dev.sh down      # Stop DB container cleanly (preserves volume data)
```

### Database Migration Pipeline (`scripts/migrate.sh`)

Alembic migrations can be executed independently from the repository root or backend directory. Python environments (`backend/.venv`, active `$VIRTUAL_ENV`, or system PATH) are auto-detected:

```bash
./scripts/migrate.sh            # Run pending migrations to head (default: up)
./scripts/migrate.sh up         # Run pending migrations to head (alembic upgrade head)
./scripts/migrate.sh down       # Roll back latest migration revision (alembic downgrade -1)
./scripts/migrate.sh check      # Check for schema drift between models and database
./scripts/migrate.sh history    # View migration revision history
./scripts/migrate.sh current    # Show current database revision
```

### Database Readiness Probing (`scripts/wait-for-db.sh`)

Ensure the database container is accepting connections before starting services or running migrations:

```bash
./scripts/wait-for-db.sh        # Polls pg_isready with 30s timeout (default)
DB_TIMEOUT=60 ./scripts/wait-for-db.sh  # Configurable timeout
```

### Manual Host Setup (Alternative)

If you prefer running services across separate terminals:

#### 1. Backend Setup
```bash
# Start and wait for DB
./scripts/dev.sh db

# Setup Python virtual environment
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run migrations
../scripts/migrate.sh up

# Start FastAPI dev server with reload
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

---

## 🔑 Web Push & VAPID Configuration Guide

The app uses standard Web Push with VAPID keys to send push notifications directly to browsers and mobile PWAs.

### Generating VAPID Keys

You can generate a new VAPID keypair using `pywebpush` or `web-push`:

```bash
# Using Python pywebpush in the backend virtual environment:
backend/.venv/bin/python -c "from pywebpush import webpush; from cryptography.hazmat.primitives.asymmetric import ec; from cryptography.hazmat.primitives import serialization; import base64; pk = ec.generate_private_key(ec.SECP256R1()); print('VAPID_PRIVATE_KEY=' + base64.urlsafe_b64encode(pk.private_numbers().private_value.to_bytes(32, 'big')).decode('utf-8').rstrip('=')); print('VAPID_PUBLIC_KEY=' + base64.urlsafe_b64encode(pk.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)).decode('utf-8').rstrip('='))"
```

Or using `npx web-push`:
```bash
npx web-push generate-vapid-keys
```

### Environment Variables

Set the keys in your `.env` or in `docker-compose.yml`:

```env
VAPID_PRIVATE_KEY=your_base64_encoded_private_key
VAPID_PUBLIC_KEY=your_base64_encoded_public_key
VAPID_CLAIMS_EMAIL=mailto:admin@example.com
JWT_SECRET=your_super_secret_jwt_key
DATABASE_URL=postgresql+asyncpg://chores:chores_secret@localhost:5433/chores_db
```

---

## 📖 REST API & WebSocket Reference

### Authentication & Household
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/households` | Create new household (returns admin token & invite code) |
| `POST` | `/api/v1/households/join` | Join household using 6-character invite code |
| `POST` | `/api/v1/auth/login` | Login with nickname and 4-digit PIN |
| `GET` | `/api/v1/auth/me` | Fetch currently authenticated member profile |
| `PATCH` | `/api/v1/members/me/status` | Toggle status (`active` / `away`) |
| `PATCH` | `/api/v1/households/invite-code` | Regenerate household invite code (Admin only) |
| `DELETE` | `/api/v1/members/{member_id}` | Remove member from household (Admin only) |

### Chores & Duties
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/chores` | List all household chores |
| `POST` | `/api/v1/chores` | Create a new chore definition |
| `GET` | `/api/v1/chores/{id}` | Retrieve a single chore definition |
| `PATCH` | `/api/v1/chores/{id}` | Update chore title, weight, or active state |
| `DELETE` | `/api/v1/chores/{id}` | Delete chore definition |
| `GET` | `/api/v1/chores/assignments` | Get weekly chore assignments (auto-generates rotation) |
| `POST` | `/api/v1/chores/rotation/activate` | Activate effort-balanced weekly chore rotation |
| `POST` | `/api/v1/chores/rotation/deactivate` | Pause weekly chore rotation |
| `POST` | `/api/v1/chores/rotation/reshuffle` | Reshuffle weekly chore buckets |
| `POST` | `/api/v1/chores/assignments/{id}/complete` | Mark single weekly chore completed |
| `POST` | `/api/v1/chores/assignments/{id}/uncomplete` | Revert a completed single weekly chore to pending |
| `POST` | `/api/v1/chores/assignments/{id}/log` | Log continuous duty instance (e.g. emptied trash) |
| `GET` | `/api/v1/chores/assignments/{id}/logs` | Get activity log entries for duty |
| `GET` | `/api/v1/chores/up-for-grabs` | List unassigned or away member chores |
| `POST` | `/api/v1/chores/assignments/{id}/claim` | Claim an up-for-grabs chore |
| `POST` | `/api/v1/chores/assignments/{id}/unclaim` | Return a claimed chore to the pool |
| `PATCH` | `/api/v1/chores/assignments/{id}/reassign` | Reassign a weekly chore to another active member |
| `POST` | `/api/v1/chores/assignments/{id}/swap` | 1-to-1 swap between two pending chore assignments |

### Appliances
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/appliances` | List household appliances with current states |
| `POST` | `/api/v1/appliances` | Register custom appliance with 2–5 linear cycle steps |
| `GET` | `/api/v1/appliances/{id}` | Retrieve a single appliance |
| `PUT` | `/api/v1/appliances/{id}` | Update appliance metadata, timer settings, or cycle steps |
| `DELETE` | `/api/v1/appliances/{id}` | Delete appliance and cascade-delete state logs (`204 No Content`) |
| `POST` | `/api/v1/appliances/{id}/state` | Advance appliance to next linear cycle state (with timer duration when entering `running`) |
| `POST` | `/api/v1/appliances/{id}/reset` | Abort/reset an active cycle back to `state_step_1` |
| `GET` | `/api/v1/appliances/{id}/history` | Retrieve full state change audit log |

### Web Push, Health & WebSockets
| Protocol / Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/ws/ticket` | Issue single-use 30s WebSocket auth ticket |
| `WS` | `/api/v1/ws/{household_id}?ticket={ticket}` | Real-time WebSocket connection for live event streaming |
| `GET` | `/healthz` / `/readyz` | Liveness and readiness probes (DB + timer sweeper status + runtime mode metadata) |
| `GET` | `/api/v1/meta` | Unauthenticated runtime metadata (`app_mode`, `git_ref`, `boot_id`; `Cache-Control: no-store`) |
| `GET` | `/api/v1/push/vapid-public-key` | Retrieve server's public VAPID key |
| `POST` | `/api/v1/push/subscribe` | Register browser push subscription |
| `DELETE` | `/api/v1/push/unsubscribe` | Remove browser push subscription |

#### Real-Time WebSocket Events
- `APPLIANCE_STATE_CHANGED`: Broadcast when an appliance state transitions or resets.
- `APPLIANCE_DELETED`: Broadcast when an appliance is deleted.
- `CHORE_UPDATED`: Broadcast on chore creation, completion, log, claim, unclaim, reassignment, rotation, or swap.
- `MEMBER_STATUS_CHANGED`: Broadcast when a roommate toggles active/away status.
- `INVITE_CODE_REGENERATED`: Broadcast when an admin rotates the household invite code.

---

## 🧪 Testing

Both backend and frontend are built strictly following Test-Driven Development (TDD):

```bash
# Backend pytest suite (263 tests covering models, CRUD, auth, rotations, UTC schemas, push, websockets, daemon runtime/CLI, & concurrency)
backend/.venv/bin/pytest backend/tests -v

# Frontend Vitest suite (211 tests across 36 suites covering Carbon v11 UI, hooks, modals, & utilities)
npm --prefix frontend test -- --run

# Frontend TypeScript check & production build
npm --prefix frontend run build
```
