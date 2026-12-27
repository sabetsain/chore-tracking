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

## 3. Recently Completed OpenSpec Change

- **Container Daemon & Tailscale Self-Hosting** (`openspec/changes/container-daemon-tailscale-hosting/`, commit `4cf6ebb` + `c80eda6`):
  - Implemented `DaemonRuntimeStatus` + wake/clock/backoff helpers (`backend/app/workers/daemon_runtime.py`), `/healthz` + `/readyz`, cooperative `SIGTERM` shutdown with `ws_manager.close_all(1001)`, sleep/wake gap detection in `timer_sweeper.py`, persistent capped-backoff WS reconnect, right-sized DB pool + concurrent timeout-bounded `ws_manager.broadcast()`, hardened non-root Dockerfiles + Nginx config, `compose.daemon.yaml` / `compose.podman.yaml`, `scripts/daemon.sh`, and automated ≥ 8-instance concurrency tests (`backend/tests/test_concurrency.py`). *(Ready to archive via `/openspec-archive-change` whenever desired.)*

---

## 4. Active OpenSpec Change — Ready for Implementation

- **Change**: [`openspec/changes/carbon-design-system-overhaul/`](../openspec/changes/carbon-design-system-overhaul/) (`proposal.md`, `design.md`, `tasks.md`, and 6 delta specs under `specs/`)
- **Design System Spec**: [`DESIGN.md`](../DESIGN.md) — **overhauled for IBM Carbon Design System v11** (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, `g10` light / `g100` dark, IBM Plex Sans/Mono, 2x Responsive Grid, Carbon UI Shell + semantic mobile bottom 3-tab bar, progressive-disclosure `OverflowMenu`, `size="lg"` `48px` touch targets, optional Web Audio & confetti).
- **Status**: **All 4 planning artifacts complete, reviewed by parallel Technical & Design reviewers, updated, and validated (`openspec validate carbon-design-system-overhaul` passes with zero errors). Ready for `/openspec-apply-change`.**
- **Live Audit & Review Highlights Captured in Spec**:
  - **Backend fixes (Iteration 1)**: Add `DELETE /api/v1/appliances/{appliance_id}` (`204 No Content`, `passive_deletes=True` cascade on `Appliance.state_logs`, `APPLIANCE_DELETED` WS event) and shared `UtcDatetime` serializer across all `*Out` schemas to eliminate the 1-hour UTC-vs-local timer/elapsed offset bug.
  - **Carbon v11 Foundation (Iteration 1)**: Install `@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, `sass`; emit root `.cds--g10`/`.cds--g100` zone classes for portaled overlays; require `<Layer>` nesting inside `<Tile>`s; disable Tailwind Preflight + global `:focus-visible` during migration; set `test: { css: false }` in `vite.config.ts` and add `ResizeObserver`/`scrollIntoView` shims; add `parseUtcDate()` (with SQLite space separator and `NaN` guards) in `frontend/src/utils/time.ts`.
  - **App Shell & Onboarding (Iteration 2)**: `48px` canonical dark Carbon `<Header>` + `<HeaderPanel>` + semantic mobile bottom `<nav aria-label="Primary navigation">` (`z-index: 5000`, `min-height: 56px`, `aria-current="page"`, safe-area padding) fixing `390px` tab overflow; Carbon Onboarding with always-required Invite Code on `Log In` and `6-character code` placeholder.
  - **Appliances & Chores Overhaul (Iterations 3–4)**: Flush 3-up/2-up/1-up CSS Grid tracks inside `<Column sm={4} md={8} lg={16}>`; calm Sentence-case `<Tag>`s (`Dirty` = `warm-gray`, `Ready to empty` = `teal`); lifted delete/reset confirmation `<Modal danger>`; unambiguous `single_weekly` `Mark Done`/`Undo` CTA; 1-tap `continuous_duty` `+ Log Duty` + `Log with note` single `48px` row with crisp geometric tally marks (zero `roughjs`); `Re-shuffle` confirmation, `1 pt` pluralization, preset name prefill, loading skeletons, and accurate empty states.
  - **Settings & Cleanup (Iteration 5)**: Carbon `<Toggle>` switches & `<Layer>`-wrapped `<CodeSnippet type="inline">`, mobile toasts at `top: 56px`, remove `roughjs`, `framer-motion`, `lucide-react`, Tailwind packages/configs, legacy `stationery/`/`ui/` wrappers, and `index.html` Google Fonts; align `INTENT.md` (§5, §8, §9) and `manifest.json`.
- **Next Session Entry Point**: Start directly with `openspec instructions apply --change "carbon-design-system-overhaul" --json` (or `/openspec-apply-change`) and work through Iterations 1–5 via TDD.

---

## 5. Knowledge Graph & Future Roadmap

- **Knowledge Graph Freshness (`graphify-out/`)**: `graphify` CLI was **not installed** in the remote execution VM during Iterations 1–9 or this OpenSpec planning pass, so `graphify-out/{graph.json,graph.html,GRAPH_REPORT.md,manifest.json}` reflect the pre-refactor baseline (`192b6f1`). Run `/graphify --update` on a machine with `graphify` installed to refresh the graph against current `HEAD`.
- **Future Work**: Any subsequent product capabilities (e.g. Roadmap Phases 2–4) should start with a dedicated OpenSpec proposal grounded in [`INTENT.md`](../INTENT.md) and [`DESIGN.md`](../DESIGN.md).

---

## 6. Working Conventions (`GEMINI.md`)

- Query `graphify-out/graph.json` before exploring or modifying code; refresh with `/graphify --update` after code/spec changes when available.
- Evaluate OpenSpec vs. lightweight plan before starting changes, and delegate code implementation to subagents.
- Always commit completed work with clear messages; never delete git worktrees.
