# Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)

> **Date**: 2026-12-28  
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
- **Frontend (`frontend/src/`)**: React 19, TypeScript, Vite 6, **IBM Carbon Design System v11** (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, `sass`, IBM Plex Sans/Mono, `g10` light / `g100` dark), TanStack Query, PWA (`public/sw.js`, `manifest.json`, `#161616` / `#f4f4f4`).
  - Contexts & hooks: `AuthContext`, `AudioContext` (`audioService.ts`), `ThemeContext` (Carbon `<Theme>` + root `.cds--g10`/`.cds--g100` portal zones), `ToastProvider` (Carbon `<ToastNotification lowContrast />`), `useChores`, `useAppliances` (+ `deleteAppliance` & `useApplianceHistory`), `useMembers`, `useHouseholdWebSocket` (+ `APPLIANCE_DELETED`), `useWakeLock`, `useCopyToClipboard`.
  - Components: Carbon `48px` dark UI Shell `<Header>` + `<HeaderPanel>` + semantic mobile bottom 3-tab `<nav>`, Carbon `Onboarding`, `ApplianceDashboard`/`ApplianceCard`/modals (with lifted danger modals & `ApplianceIcon`), `ChoreDutyView`/`ChoreCard`/`UpForGrabsPool`/modals (+ `ChoreReassignModal` & geometric SVG `TallyCounter`), `SettingsView`, `PWAInstallPrompt`.
- **Dev & Test Commands**:
  - Container daemon (Podman/Docker): `./scripts/daemon.sh start|status|logs|restart|stop|install|backup|tailscale-enable`
  - Hybrid dev stack: `./scripts/dev.sh` (DB container + Alembic migrate + FastAPI `:8000` + Vite `:5173`)
  - Backend tests (SQLite w/ `PRAGMA foreign_keys=ON`): `backend/.venv/bin/pytest backend/tests -v` (**209/209 passing**)
  - Recommended PostgreSQL 16 verification (when Postgres is running): `DATABASE_URL=postgresql+asyncpg://chores:chores_secret@localhost:5433/chores_db backend/.venv/bin/alembic -c backend/alembic.ini upgrade head`
  - Frontend tests: `npm --prefix frontend test -- --run` (**35/35 files, 185/185 passing**)
  - Frontend build & typecheck: `npm --prefix frontend run build` (0 errors, 0 Sass warnings)

---

## 3. Completed & Archived OpenSpec Changes

- **Container Daemon & Tailscale Self-Hosting** (archived `openspec/changes/archive/2026-12-28-container-daemon-tailscale-hosting/`, commits `4cf6ebb`, `c80eda6`, `4871fca`, archived `c039534`):
  - Implemented `DaemonRuntimeStatus` + wake/clock/backoff helpers (`backend/app/workers/daemon_runtime.py`), `/healthz` + `/readyz`, cooperative `SIGTERM` shutdown with `ws_manager.close_all(1001)`, sleep/wake gap detection in `timer_sweeper.py`, persistent capped-backoff WS reconnect, right-sized DB pool + concurrent timeout-bounded `ws_manager.broadcast()`, hardened non-root Dockerfiles + Nginx config, `compose.daemon.yaml` / `compose.podman.yaml`, `scripts/daemon.sh`, and automated ≥ 8-instance concurrency tests (`backend/tests/test_concurrency.py`).
  - Hardened Podman compatibility (`4871fca`): switched backend healthcheck to `CMD-SHELL` (avoiding Podman argument splitting) and made `scripts/daemon.sh` `--no-build` empty-array expansion Bash 3.2-safe on macOS.
  - **Local Daemon Active**: Running on Podman (`chores-daemon-db`, `chores-daemon-backend`, `chores-daemon-frontend` healthy on `http://127.0.0.1:3000`, alongside `job-agent` on `:8080`) with macOS LaunchAgent `com.sabetsain.chore-tracking` installed.

- **Carbon v11 Design System Overhaul** (archived `openspec/changes/archive/2026-12-28-carbon-design-system-overhaul/`, commit `7661cdb`, archived `c039534`):
  - **Backend**: Added `DELETE /api/v1/appliances/{appliance_id}` (`204 No Content`, `passive_deletes=True` cascade on `Appliance.state_logs`, `APPLIANCE_DELETED` WS event) and shared `UtcDatetime` ISO 8601 UTC serializer across all `*Out` schemas.
  - **Frontend**: Migrated 100% of views and modals to official `@carbon/react`, `@carbon/styles`, and `@carbon/icons-react` (`g10` light / `g100` dark with root `.cds--g10`/`.cds--g100` portal zones and `<Layer>` nesting), `48px` canonical dark `<Header>` (`.cds--g100`) + semantic mobile bottom 3-tab `<nav>`, `parseUtcDate()` UTC normalization, flush CSS Grid tile tracks, calm Sentence-case `<Tag>`s, `<OverflowMenu>` progressive disclosure with lifted danger `<Modal>`s, single-CTA `single_weekly` chores, 1-tap `continuous_duty` logging (`+ Log Duty` + `Log with note`) with geometric SVG `TallyCounter`, `ChoreReassignModal`, Carbon `<Toggle>` Settings, and `<ToastNotification lowContrast />`.
  - **Cleanup & Docs**: Uninstalled `roughjs`, `framer-motion`, `lucide-react`, Tailwind CSS/PostCSS/Autoprefixer/tailwind-merge; deleted legacy `stationery/` (except `TallyCounter`), superseded `ui/` wrappers, and Tailwind configs; aligned `INTENT.md`, `index.html`, `manifest.json`, and `README.md`.
  - **Full Verification**: **209/209** backend pytest, **185/185** frontend Vitest (35 suites), clean `tsc && vite build`, and **43/43** live full-stack Playwright browser E2E checks across desktop (`1280×800`) and mobile (`390×844`) in both `g10` and `g100` themes (0 console/page/HTTP errors).

- **Mobile UI Audit & Polish (`1619908`) + Daemon Redeploy Convention (`fd3fde0`)**:
  - **Mobile UI Fixes (`1619908`)**: Centered Onboarding tabs (`Join House`, `Create House`, `Log In`) with responsive mobile sizing/padding to prevent clipping at `375px–390px`; reset invite-code `::placeholder` styling to normal sans-serif and shortened `"e.g. Maple Grove"`; set `font-size: 1rem` on Carbon form inputs below `672px` to prevent iOS Safari auto-zoom; tightened Onboarding mobile spacing with `100dvh` so `375×667` fits above the fold; updated `.chores-onboarding__icon` to theme tokens for crisp `g10`/`g100` contrast; added `aria-label="Toggle dark mode"`; polished mobile wrapping/full-width actions in `appliances.scss`, `chores.scss`, and `settings.scss`. Verified with `npm run build && npm test` (35/35 files, 185/185 tests) and live browser checks at `390×844` and `375×667` in both themes.
  - **Daemon Redeploy & Convention (`fd3fde0`)**: Added Section 7 (*Local Daemon Deployment (Tailscale)*) to `GEMINI.md` requiring `./scripts/daemon.sh start` + `./scripts/daemon.sh status` on `main` updates affecting `frontend/`, `backend/`, or container config. Rebuilt and restarted all Podman daemon containers; `/healthz` and `/readyz` return `HTTP 200` on `http://127.0.0.1:3000`. *(Note: commit `fd3fde0` also captured 16 pre-staged auth-cookie files including `backend/tests/test_auth_cookies.py` and `frontend/src/context/AuthContext.tsx`.)*

---

## 4. Next Steps

- Optional mobile accessibility polish: Carbon's `PasswordInput` visibility eye toggle inside the optional PIN field on Onboarding currently lacks an accessible label in the accessibility tree.
- Optional mobile remote access: enable Tailscale Serve (`./scripts/daemon.sh tailscale-enable`, or `tailscale serve --bg --https=8443 http://127.0.0.1:3000` if port `443` is already used by `job-agent`) and set `CORS_ORIGIN_REGEX` in `.env`.
- Next product exploration (if desired): start an OpenSpec proposal for `ROADMAP.md` Phase 2 (Culinary & Smart Pantry), Phase 3 (Digital Kitchen Bench), or Phase 4 (Chore Economics & Proof), designed for IBM Carbon v11 (`DESIGN.md`).

---

## 5. Knowledge Graph & Future Roadmap

- **Knowledge Graph Freshness (`graphify-out/`)**: `graphify` CLI was **not installed** in the remote execution VM during Iterations 1–9 or this OpenSpec planning pass, so `graphify-out/{graph.json,graph.html,GRAPH_REPORT.md,manifest.json}` reflect the pre-refactor baseline (`192b6f1`). Run `/graphify --update` on a machine with `graphify` installed to refresh the graph against current `HEAD`.
- **Future Work**: Any subsequent product capabilities (e.g. Roadmap Phases 2–4) should start with a dedicated OpenSpec proposal grounded in [`INTENT.md`](../INTENT.md) and [`DESIGN.md`](../DESIGN.md).

---

## 6. Working Conventions (`GEMINI.md`)

- Query `graphify-out/graph.json` before exploring or modifying code; refresh with `/graphify --update` after code/spec changes when available.
- Evaluate OpenSpec vs. lightweight plan before starting changes, and delegate code implementation to subagents.
- Always commit completed work with clear messages; never delete git worktrees.
- After merging or committing changes to `main` affecting `frontend/`, `backend/`, or container config, rebuild and restart the Tailscale-serving daemon containers with `./scripts/daemon.sh start` and verify with `./scripts/daemon.sh status`.
