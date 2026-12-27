# Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)

> **Date**: 2026-12-27  
> **Branch**: `main`  
> **Primary Reference Docs**: [`INTENT.md`](../INTENT.md) · [`DESIGN.md`](../DESIGN.md) · [`docs/iterative-refactor-plan.md`](./iterative-refactor-plan.md) · [`docs/architecture-review-report.md`](./architecture-review-report.md) · [`ROADMAP.md`](../ROADMAP.md) · [`README.md`](../README.md)

---

## 1. Current State & Completed Hardening (Phase 0 — Iterations 1–9)

The full 9-iteration architectural hardening refactor planned in [`docs/iterative-refactor-plan.md`](./iterative-refactor-plan.md) is **complete**, preserving all product intent (`INTENT.md`), visual language (`DESIGN.md`), and OpenSpec behavioral contracts (`openspec/specs/`):

- **Phase 0A (Iteration 1 — Data Integrity & Migration `0004`)**:
  - Fixed `Member.chore_assignments` and `Member.chore_logs` ORM cascades (`passive_deletes=True`), made `ChoreLog.actor_member_id` nullable `ON DELETE SET NULL`, added `ChoreLog.log_type` (`'duty_instance' | 'swap'`, `ck_chore_log_type`), `uq_chore_assignment_week`, `uq_push_subscriptions_endpoint`, and `Appliance.timer_notified_at` via Alembic migration `0004` (with pre-migration dedup SQL) + fixed `0003` downgrade.
  - Guarded `delete_member()` against self-deletion and deleting the last admin (`400`), rejected duplicate `cycle_steps`, unified `type`-over-`icon` precedence, normalized `clean_needs_emptying` even when `force=True`, capped timers at `720` min, validated IANA timezones via `zoneinfo.ZoneInfo`, and synced `Former Member` fallback in `ApplianceDashboard.tsx`.
- **Phase 0B (Iteration 2 — Cross-Stack Contracts, Chore Guards & PWA)**:
  - Added `GET /api/v1/members`, SQL `COUNT(chore_logs.id) WHERE log_type = 'duty_instance'` for `ChoreAssignmentOut.duty_instances_count`, and `INVITE_CODE_REGENERATED` WS broadcast.
  - Enforced chore workflow guards (`claim_chore` anti-steal, `complete_chore` unassigned check while preserving admin override, `log_duty` `continuous_duty` + `pending`, `reassign_chore` pending + active + push, `swap_chore` audit log `log_type='swap'` + dual `assignments[]` broadcast, `reshuffle_chore_rotation` active guard + push, mid-week lowest-current-bucket placement, rotation kept open to all members per Decision 1).
  - Hardened `DELETE /api/v1/push/unsubscribe` (`{ endpoint }` or `?all=true`), fixed `AuthContext.tsx` cache clearing on logout and redundant `getMe()`, fixed `sw.js` push action handler, and replaced placeholder PWA icons + `manifest.json` theme (`#28415C` / `#F4EFEA`).
- **Phase 0C (Iteration 3 — Ops, Security & DB Lifecycle)**:
  - Hardened `frontend/nginx.conf` (`X-Forwarded-For`, `X-Forwarded-Proto`, `proxy_read_timeout 3600s`, `no-cache` on `sw.js`/`index.html`), `backend/Dockerfile` (`--proxy-headers --workers 1`, no `--reload`), `docker-compose.yml` env-driven healthcheck, and split `requirements-dev.txt` (removed unused `passlib[bcrypt]`).
  - Added uniform `401 Invalid credentials` on `login_member` (keeping `404` on `join_household`), sliding-window per-member+IP login rate limiting (`429` + `Retry-After`), `asyncio.to_thread` bcrypt, JWT `household_id` verification, non-dev `JWT_SECRET` guard, non-SQLite DB pooling + rollback, and FastAPI `lifespan` + `CORSMiddleware`.
- **Phase 1A (Iteration 4 — Exceptions, `UnitOfWork` & EventBus)**:
  - Unified `DomainError` hierarchy in `backend/app/exceptions.py` (preserving `NicknameConflictError = 400` per Decision 2), removed all 5 copy-pasted `APIRoute` subclasses, introduced atomic `UnitOfWork` + post-commit `EventBus` + injectable `dispatch_push_isolated()` in `backend/app/events.py`, and moved all push CRUD out of `routers/push.py` into `push_service.py`.
- **Phase 1B (Iteration 5 — Chore Decomposition, `lazy="raise"` & Timer Sweeper)**:
  - Split `chore_service.py` into `backend/app/services/chores/{rotation,queries,service,__init__}.py` (pure stdlib `rotation.py`), deduplicated `appliance_service.py`, `household_service.py`, `schemas.py` (`StrEnum`), and `alembic/env.py`.
  - Flipped **25/25** ORM relationships in `models.py` to `lazy="raise"` with explicit `selectinload(...)` (cutting backend pytest runtime from ~92s to ~37s).
  - Shipped idempotent server-side `backend/app/workers/timer_sweeper.py` (Decision 3 — holds `current_state = 'running'` for human confirmation, dispatches Web Push once per cycle).
- **Phase 2A (Iteration 6 — WebSocket Ticket Auth & Reconnect Resync)**:
  - Added single-use 30s `POST /api/v1/ws/ticket` (no 30-day JWT in WS URLs), member-scoped `ConnectionManager` with `disconnect_member(..., 4001)` on deletion, post-`accept()` `4001`/`4003` close codes, `ping`/`pong` heartbeat, exponential backoff + jitter, `setQueryData`/`setQueriesData`, and reconnect catch-up resync.
- **Phase 2B (Iteration 7 — Direct Query Hooks, UI Primitives, Unified Audio & Theme)**:
  - Dropped redundant `/up-for-grabs` query in `useChores.ts` (`useMemo`), added `pendingIds` and `useApplianceHistory`, merged dual audio engines into `utils/audioService.ts` + `context/AudioContext.tsx`, added `context/ThemeContext.tsx`, built accessible `frontend/src/components/ui/` primitives (`Modal`, `Button`, `ConfirmDialog`, `ErrorBanner`, `FormField`, `Toast`), and removed unused `@use-gesture/react`.
- **Phase 2C (Iteration 8 — Component Decomposition & `DESIGN.md` Alignment)**:
  - Decomposed `ApplianceCard.tsx`, `AddApplianceModal.tsx`, merged `Create/EditChoreModal` → `ChoreFormModal.tsx`, co-located chore modals in `ChoreDutyView.tsx`, migrated all 7 modals to `<Modal>` and all confirmations to `<ConfirmDialog>`, added Settings **Household Members** admin UI, deleted legacy `RubberStampBadge`/`soundEngine`/`soundEffects`, and aligned `Onboarding.tsx` and surfaces to `DESIGN.md` Warm Minimalism while preserving tactile primitives (`ScribbleCheckbox`, `TallyCounter`, `StatusStamp`, `IdentitySticker`, confetti, springs).
- **Phase 3 (Iteration 9 — Test Architecture & Living Doc Sync)**:
  - Added shared backend factory fixtures + unified `MockWebSocket` in `backend/tests/conftest.py`, removed stale IoT sensor-webhook tests, added frontend test factories (`frontend/src/test/factories.ts`, `renderWithProviders.tsx`) and coverage for previously untested hooks/modals/client/time utilities, and synced `docs/handoff.md` + `ROADMAP.md`.

---

## 2. Architecture Snapshot

- **Backend (`backend/app/`)**: Python 3.12, FastAPI, async SQLAlchemy 2 (`lazy="raise"` across all models), PostgreSQL 16 (port `5433` in hybrid dev), Alembic migrations (`0001`–`0004`), single-worker (`--workers 1`) in-memory WebSockets (`websocket.py` with single-use ticket auth), Web Push (`push_service.py`), and background timer sweeper (`workers/timer_sweeper.py`).
  - Shared primitives: `exceptions.py` (`DomainError`), `events.py` (`UnitOfWork`, `EventPublisher`, `dispatch_push_isolated`).
  - Domain services: `services/chores/{rotation,queries,service}.py`, `services/appliance_service.py`, `services/household_service.py`, `services/push_service.py`.
- **Frontend (`frontend/src/`)**: React, TypeScript, Vite, Tailwind CSS, TanStack Query, Framer Motion, PWA (`public/sw.js`, `manifest.json`, real Slate Navy PNG icons).
  - Contexts & hooks: `AuthContext`, `AudioContext` (`audioService.ts`), `ThemeContext`, `ToastProvider`, `useChores`, `useAppliances` (+ `useApplianceHistory`), `useMembers`, `useHouseholdWebSocket`, `useWakeLock`, `useCopyToClipboard`.
  - Shared primitives: `components/ui/{Modal,Button,ConfirmDialog,ErrorBanner,FormField,Toast}.tsx`.
- **Dev & Test Commands**:
  - Hybrid dev stack: `./scripts/dev.sh` (DB container + Alembic migrate + FastAPI `:8000` + Vite `:5173`)
  - Backend tests (SQLite w/ `PRAGMA foreign_keys=ON`): `backend/.venv/bin/pytest backend/tests -v`
  - Recommended PostgreSQL 16 verification (when Postgres is running): `DATABASE_URL=postgresql+asyncpg://chores:chores_secret@localhost:5433/chores_db backend/.venv/bin/alembic -c backend/alembic.ini upgrade head`
  - Frontend tests: `npm --prefix frontend test -- --run`
  - Frontend build & typecheck: `npm --prefix frontend run build`

---

## 3. Active OpenSpec Change — Ready for Implementation

- **Change**: [`openspec/changes/container-daemon-tailscale-hosting/`](../openspec/changes/container-daemon-tailscale-hosting/) (`proposal.md`, `specs/container-daemon-hosting/spec.md`, `design.md`, `tasks.md`)
- **Status**: **All 4 planning artifacts complete, reviewed, and validated (`openspec validate container-daemon-tailscale-hosting` passes with zero errors/warnings). Ready for `/openspec-apply-change`.**
- **Summary**: Simulates `sabetsain/job-agent`'s hardened laptop container daemon runtime for `chore-tracking`'s 3-container stack (`db`, `backend`, `frontend`) so the server runs whenever the laptop is awake, pauses/recovers cleanly across laptop sleep/wake cycles, serves **≥ 8 concurrent client instances**, and exposes HTTPS/WSS safely via **Tailscale Serve** (`https://<machine>.<tailnet>.ts.net` -> `http://127.0.0.1:${APP_PORT:-3000}`).
- **Iterative TDD Implementation Plan (5 Iterations, 15 Tasks)**:
  1. **Iteration 1 (Tasks 1.1–1.3)**: `DaemonRuntimeStatus` + pure wake/clock/backoff helpers (`backend/app/workers/daemon_runtime.py`), `GET /healthz` + `GET /readyz` (via `Depends(get_db)`), cooperative `SIGTERM` shutdown with `ws_manager.close_all(1001)` and bounded `drain_background_tasks(timeout=...)`.
  2. **Iteration 2 (Tasks 2.1–2.3)**: Laptop sleep/wake gap detection, backward-clock sanity guard, and transient post-wake DB `degraded` backoff/recovery in `timer_sweeper.py`, plus persistent capped-backoff WebSocket reconnect in `useHouseholdWebSocket.ts` for always-open tablets/tabs across multi-hour sleep.
  3. **Iteration 3 (Tasks 3.1–3.3)**: Right-sized async DB pool (`DB_POOL_SIZE=12`, `DB_MAX_OVERFLOW=20`, `DB_POOL_TIMEOUT=15`), concurrent timeout-bounded `ws_manager.broadcast()` with stalled-socket cleanup, `CORS_ORIGIN_REGEX` (blank normalized to `None`), `FORWARDED_ALLOW_IPS` (`ProxyHeadersMiddleware` rate-limit tests), and automated ≥ 8-instance concurrency test suite (`backend/tests/test_concurrency.py`).
  4. **Iteration 4 (Tasks 4.1–4.3)**: Hardened non-root `backend/Dockerfile` (`appuser`, `exec uvicorn`, stdlib `HEALTHCHECK`) & `frontend/Dockerfile` (`nginxinc/nginx-unprivileged:alpine` on `:8080`, BusyBox `wget` `HEALTHCHECK`), Nginx `$connection_upgrade` + `keepalive 32` + `server_name _;` + forwarded-proto preservation, `docker-compose.yml` port `3000:8080` alignment, `compose.daemon.yaml` (with minimal `db` `cap_add` exceptions), `compose.podman.yaml`, and `.env.example`.
  5. **Iteration 5 (Tasks 5.1–5.3)**: Thin zero-app-logic `scripts/daemon.sh` (`start`/`stop`/`restart`/`status`/`logs`/`backup`/`install`/`uninstall`/`tailscale-*` with macOS `launchd` and Linux `systemd --user` login bootstrap), `README.md` self-hosting runbook, and full backend/frontend regression verification.
- **Next Session Entry Point**: Start directly with `openspec instructions apply --change "container-daemon-tailscale-hosting" --json` (or `/openspec-apply-change`) and work through Iterations 1–5 via TDD.

---

## 4. Knowledge Graph & Future Roadmap

- **Knowledge Graph Freshness (`graphify-out/`)**: `graphify` CLI was **not installed** in the remote execution VM during Iterations 1–9 or this OpenSpec planning pass, so `graphify-out/{graph.json,graph.html,GRAPH_REPORT.md,manifest.json}` reflect the pre-refactor baseline (`192b6f1`). Run `/graphify --update` on a machine with `graphify` installed to refresh the graph against current `HEAD`.
- **Future Work**: Any subsequent product capabilities (e.g. Roadmap Phases 2–4) should start with a dedicated OpenSpec proposal grounded in [`INTENT.md`](../INTENT.md) and [`DESIGN.md`](../DESIGN.md).

---

## 5. Working Conventions (`GEMINI.md`)

- Query `graphify-out/graph.json` before exploring or modifying code; refresh with `/graphify --update` after code/spec changes when available.
- Evaluate OpenSpec vs. lightweight plan before starting changes, and delegate code implementation to subagents.
- Always commit completed work with clear messages; never delete git worktrees.
