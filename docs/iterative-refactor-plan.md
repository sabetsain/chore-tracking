# Iterative Refactor Plan — Household Coordination App

> **Status**: Draft — Pending Intent & Spec Audit (`@verifier`)  
> **Date**: 2026-12-26  
> **Baseline Commit**: `192b6f1` (`docs: rewrite GEMINI.md as plain rules and add swarm model allocation`)  
> **Source Inputs**: [`INTENT.md`](../INTENT.md) · [`DESIGN.md`](../DESIGN.md) · [`openspec/specs/`](../openspec/specs/) · [`docs/architecture-review-report.md`](./architecture-review-report.md) · [`docs/handoff.md`](./handoff.md)  
> **Execution Rule**: No application code changes outside the assigned iteration. No `ROADMAP.md` feature leakage. Every iteration must be committed and pushable independently with both backend (`pytest`) and frontend (`vitest` + `build`) green.

---

## 1. Governing Precedence & Non-Negotiable Invariants

When resolving trade-offs or conflicting claims, follow this strict precedence order:

1. **[`INTENT.md`](../INTENT.md)** — Product scope, trust model, strategic priorities, Warm Minimalist direction, explicit non-goals.
2. **[`DESIGN.md`](../DESIGN.md)** — Visual language, 60-30-10 color system (Slate Navy `#28415C`, Sage Green `#3E6B52`, Muted Crimson `#9B3B42`), Status Stamps vs. 4-State Buttons, Identity Stickers, typography, accessibility.
3. **[`openspec/specs/*/spec.md`](../openspec/specs/)** — Exact behavioral contracts for implemented capabilities (`household-core`, `chore-management`, `appliance-tracking`, `notification-system`, `ambient-hardware-pwa-integration`, `developer-environment`, `stationery-design-system`, `generative-stationery-rendering`, `tactile-physics-and-gestures`).
4. **[`docs/architecture-review-report.md`](./architecture-review-report.md)** — Defect inventory and structural blueprints (remediation input, **never** authority to alter user workflows).

### Core Product & Behavioral Invariants (Must Never Break)

- **Zero-friction trusted household onboarding**: Create Household (name, IANA timezone, 6-char invite code, creator = `admin`), Join via invite code (unique nickname, optional 4-digit PIN, role = `member`), Login (household ID or invite code + nickname + optional PIN). Invalid invite code on **join** continues returning HTTP `404` (`household-core/spec.md:20-22`).
- **Role boundaries**: Only `admin` can regenerate invite codes, update household settings, or remove members (`household-core/spec.md:36`). Regular members remain able to collaborate on chores, duties, swaps, reassignments, and appliances per `chore-management/spec.md` and `appliance-tracking/spec.md`.
- **Member Away & Deletion semantics**: Marking a member `away` excludes them from future rotations and surfaces their pending chores in Up-for-Grabs. Deleting a member returns their assignments to Up-for-Grabs (`member_id = NULL`) and preserves audit history (`ChoreLog.actor_member_id = NULL`).
- **Equitable chore coordination**: Sunday-anchored weekly rotation, Greedy LPT effort-balanced partitioning (`1–5`), `single_weekly` reversible check-offs (assigned member **or admin**, matching `INTENT.md` §4.2 and `test_chore_completion.py`), `continuous_duty` multi-instance logging with accurate weekly tallies, Up-for-Grabs claiming, 1-to-1 same-week swaps with audit log, collaborative reassignment preserving home buckets, dynamic lowest-current-bucket mid-week placement.
- **Deterministic appliance lifecycle**: Linear cycles of 2–5 **unique** canonical states from `{empty, dirty, running, needs_attention, clean}`, seeded defaults (Washer 45m, Dryer 45m, Dishwasher 60m), mandatory positive timer for `running` when `timer_enabled=true`, **human-in-the-loop confirmation** (elapsed timers hold in `running` and alert the household), safe abort/reset to `state_step_1` with audit log, editing cycle steps resets to new `state_step_1`.
- **Tactile Warm Minimalism**: Remove *deprecated skeuomorphic clutter* (`Onboarding.tsx` Moleskine/Kraft/Leather covers, dead `RubberStampBadge`, aliased `font-serif`, dual audio engines, indigo manifest theme, raw button emojis). **Preserve** `DESIGN.md`-aligned tactile delights: `StatusStamp`, `IdentitySticker`, `ScribbleCheckbox`, `TallyCounter`, `canvas-confetti` micro-bursts, `framer-motion` springs, and unified muted-capable Web Audio + micro-haptics.

---

## 2. Explicit Evaluation of Contract & Spec Decisions (`architecture-review-report.md` §8)

All three §8 decisions were audited against `INTENT.md`, `DESIGN.md`, and `openspec/specs/` before sequencing iterations.

| # | Report §8 Proposal | Source-of-Truth Check | Safe Refactor Decision | Rationale & Follow-Up |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Gate chore rotation routes with `require_admin`** (`routers/chores.py:35-43`) | • `INTENT.md` §3: roles guard *"destructive or household-wide actions (regenerating invite codes, removing members) without imposing enterprise RBAC complexity."*<br>• `household-core/spec.md:36`: restricts invite-code regen, household settings, and member removal — **not** rotation.<br>• `chore-management/spec.md`: does **not** restrict rotation routes to admins; emphasizes collaborative member control.<br>• `test_chore_rotation.py`: tests rotation flows with household members. | **KEEP `get_current_member` (do NOT gate with `require_admin`).** Keep Re-shuffle / Pause buttons visible to active household members in `ChoreDutyView.tsx`. | Switching to `require_admin` would silently restrict an existing user workflow without authorization from `INTENT.md` or `openspec/specs/`. **Still fix** the real bug in `reshuffle_chore_rotation` (no-op/error when `chore_rotation_active` is `False` + push notifications). Revisit admin gating only in a separate OpenSpec feature proposal if desired. |
| **2** | **Migrate `NicknameConflictError` from HTTP `400` → `409`** (`routers/households.py:22-23`) | • `household-core/spec.md:70`: explicitly specifies `NicknameConflictError` translates to HTTP **`400`**.<br>• `backend/tests/test_households.py:156`: explicitly asserts `assert response.status_code == 400` and `"already" in detail.lower()`.<br>• `INTENT.md` §6: keep cross-stack contracts in lockstep. | **PRESERVE HTTP `400` for `NicknameConflictError` throughout this refactor.** Introduce `ConflictError(409)` in `exceptions.py` for future endpoints, but keep `NicknameConflictError.status_code = 400` (with `"already"` in message). | Changing `400` → `409` breaks an explicit spec contract (`household-core/spec.md:70`) and existing tests without fixing a user-facing defect. Track optional `409` migration as a separate future spec-change PR, not inside this refactor. |
| **3** | **Server-side appliance timer alerts (`timer_sweeper.py` + `timer_notified_at`)** (`push_service.py:109-132`) | • `INTENT.md` §4.3–4.4: explicitly intends Web Push alerts when appliance timers finish while **holding in `running` until a human confirms**.<br>• `appliance-tracking/spec.md:66-83`: explicitly **requires** dispatching a Web Push notification when `timer_ends_at` elapses and maintaining `current_state = 'running'`. | **IMPLEMENT Blueprint 1.4 (`timer_sweeper.py` + `timer_notified_at` in migration `0004`).** Strictly hold `current_state = 'running'` (never auto-advance). | Unlike Decisions 1 & 2, this does **not** alter any contract — it **fulfills** an existing broken requirement in both `INTENT.md` and `openspec/specs/appliance-tracking/spec.md`. Single-worker safe (`--workers 1`, matching `INTENT.md` §3 self-hosted model). |

### Additional Spec-Safety Decisions

- **`login_member` enumeration (`household-core/spec.md:24-33, 68-70`)**: Unify unknown household, unknown member, and wrong PIN on **`POST /api/v1/auth/login`** into uniform `401 Invalid credentials` (`INTENT.md` §3 calibrated security hygiene; no existing `test_auth.py` test asserts `404` on login). **Keep `404`** on `POST /api/v1/households/join` for invalid invite codes (`household-core/spec.md:20-22` explicitly requires `404`).
- **`complete_chore` / `uncomplete_chore` / `unclaim_chore` admin override**: Preserve admin override alongside assigned member (`INTENT.md` §4.2, `test_chore_completion.py:117,157`, `test_chore_unclaim_and_management.py:131`). Block unassigned (`member_id = None`) completion and non-assigned non-admin completion.
- **`DELETE /appliances/{id}`**: `appliance-tracking/spec.md` does **not** specify deleting appliances, and no UI invokes it. Remove the dead `api.deleteAppliance` method from `client.ts` rather than inventing a new destructive endpoint.
- **`sw.js` push action (`ambient-hardware-pwa-integration/spec.md:37-42`)**: Fix payload keys (`appliance_id`, `to_state`), HTTP method (`POST /api/v1/appliances/{id}/state`), and body (`{ to_state }`), remove silent `.catch(() => {})`, and use an explicit open/focus deep-link fallback (`/?action=empty&applianceId=...`) when no SW auth token is available rather than issuing unauthenticated `fetch` calls that always fail `401`. (Full background-only token bridge via IndexedDB is documented as an optional follow-up if needed without launching a window.)
- **Legacy `clean_needs_emptying` alias**: Retain read-only input normalization (`clean_needs_emptying` → `needs_attention`, including when `force=True`) through Phases 0–2 so no existing client or spec scenario hits a `CheckConstraint` `500`. Remove write-side/UI clutter only after tests migrate in Phase 3 (leaving safe server-side input normalization if any external client still sends it).
- **Explicitly Out of Scope (Zero Roadmap Leakage)**: Do **not** implement Culinary/Smart Pantry, Digital Kitchen Bench, Chore Karma/Bounties/Photo Proof, E-Ink read-only API tokens, `GET /api/v1/households/summary`, MQTT/Home Assistant webhooks, Redis pub/sub brokers, or `state_step_1..5` → JSON state-graph schema migration.

---

## 3. Iteration Roadmap Overview

| Iter | Phase | Title | Risk | Parallel Tracks? | Key Outcome |
| :-: | :---: | :--- | :---: | :--- | :--- |
| **1** | 0A | Data Integrity, ORM Cascades, Schema Validation & Migration `0004` | Low–Med | Backend + tiny FE contract sync | Fixes member-delete data loss, last-admin lockout, cycle deadlock, `ChoreLog.log_type`, timezone/partial-update bugs, `0003` downgrade, `0004` schema. |
| **2** | 0B | Cross-Stack Contracts, Chore Spec Guards, Session Cache & PWA Fixes | Low–Med | **Yes** (Backend / Frontend disjoint) | Adds `GET /api/v1/members`, SQL `duty_instances_count` (filtered by `log_type='duty_instance'`), invite-code WS broadcast, chore workflow guards, push unsubscribe safety, `AuthContext` cache clear, `sw.js` & real PWA icons. |
| **3** | 0C | Ops/Proxy Ordering, Auth Enumeration/Rate-Limit & DB Lifecycle | Low | **Yes** (Ops / Backend disjoint) | Fixes `nginx.conf` forwarding & `Dockerfile` `--proxy-headers` **before** IP-aware login rate limit + uniform `401`; adds DB pooling/rollback/lifespan/CORS & `requirements-dev.txt`. |
| **4** | 1A | Unified Domain Exceptions, `UnitOfWork`, Post-Commit `EventBus` & Push Service | Medium | Backend only (sequential) | Replaces 5 `APIRoute` classes with `DomainError` handler (`NicknameConflictError` stays `400`), introduces atomic `UnitOfWork` (fixes `create_chore` double-commit) & injectable isolated background push; moves push CRUD out of router. |
| **5** | 1B | Decompose `chore_service.py`, Slim ORM/Schemas (`lazy="raise"`) & `timer_sweeper` | Medium | **Yes** (`chores/` / `timer_sweeper` disjoint) | Splits 858L monolith into `services/chores/{queries,rotation,service}.py`, extracts shared appliance/schema helpers, flips `lazy="raise"` model-by-model, ships idempotent server-side timer alerts (Decision 3). |
| **6** | 2A | WebSocket Ticket Auth, Member-Scoped Tracking & Reconnect Resync | Medium | **Yes** (Backend / Frontend disjoint) | Eliminates 30-day JWT in WS URLs, tracks `member_id` for `disconnect_member`, post-accept `4001`/`4003` codes, exponential backoff, heartbeat, `setQueriesData` + `onopen` reconnect resync. |
| **7** | 2B | Direct TanStack Query Hooks, Shared UI Primitives, Unified Audio & Theme | Medium | **Yes** (Hooks+Audio+Theme / `components/ui/`) | Drops redundant `/up-for-grabs` query (`useMemo`), exposes `ChoreDomain`/`ApplianceDomain` + `pendingIds` + `useApplianceHistory`, merges dual audio engines into `audioService.ts`, adds `<Modal>`, `<Button>`, `<Toast>`, `<ErrorBanner>`, `<FormField>`, `<ConfirmDialog>`, `<ThemeProvider>`. |
| **8** | 2C | Component Decomposition, Modal Consolidation & Warm Minimalist Alignment | Medium | **Yes** (Appliances / Chores+Settings / Onboarding+Stationery) | Splits `ApplianceCard` & `AddApplianceModal`, merges `Create/EditChoreModal` → `ChoreFormModal`, single-owner modals in `ChoreDutyView`, adds Settings Member Admin UI, removes union props & dual-audio/double-fire, modernizes `Onboarding.tsx` & removes dead `RubberStampBadge`. |
| **9** | 3 | Test Factories, Coverage Gaps, Stale Sensor Cleanup & Doc Sync | Low | **Yes** (Backend Tests / Frontend Tests) | Eliminates duplicated test setup & mocks, deletes stale sensor-webhook tests, adds full hook/modal/client/worker coverage, updates `docs/handoff.md` + `ROADMAP.md` (and notes graphify staleness if CLI unavailable). |

### Standard Verification Gate (Required at the End of Every Iteration)

Baseline on `192b6f1` (verified by `@env-setup`): **118 backend tests passed**, **154 frontend tests passed (24 files)**, **`tsc && vite build` passed**.

Every iteration must pass all three commands and leave the working tree clean after committing:

```bash
# 1. Backend tests (SQLite with PRAGMA foreign_keys=ON — already configured in conftest.py:28-32)
backend/.venv/bin/pytest backend/tests -v

# 2. Frontend tests
npm --prefix frontend test -- --run

# 3. Frontend typecheck & production build
npm --prefix frontend run build
```

> **Knowledge Graph Note**: `graphify` CLI is **not installed** in this VM (`@env-setup` `#4`). Do **not** treat `/graphify --update` as a blocking verification gate here; run it when working in an environment with `graphify` installed, and record `graphify-out/` staleness in `docs/handoff.md` when updating docs.

---

## 4. Detailed Iteration Specifications

---

### Iteration 1 (Phase 0A) — Data Integrity, ORM Cascades, Schema Validation & Migration `0004`

**Goal**: Close all critical data-loss, admin-lockout, appliance state-machine deadlock, timezone, and missing-constraint defects, and add `ChoreLog.log_type` so future swap audit logs never corrupt continuous-duty tallies.

#### Parallel Tracks (Disjoint File Ownership)
- **Backend Track**: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/services/household_service.py`, `backend/app/services/appliance_service.py`, `backend/app/services/chore_service.py`, `backend/app/routers/members.py`, `backend/alembic/versions/0003_custom_appliance_engine.py`, `backend/alembic/versions/0004_integrity_and_timer_notified.py` *(new)*, `backend/tests/test_member_admin.py`, `backend/tests/test_appliances_crud.py`, `backend/tests/test_appliance_state.py`, `backend/tests/test_households.py`, `backend/tests/test_migrations.py`.
- **Frontend Track** *(lockstep contract change for nullable `ChoreLog.actor_member_id` & `log_type`)*: `frontend/src/types/index.ts`, `frontend/src/components/ApplianceDashboard.tsx` *(lines 231–244 `"Former Member"` fallback)*, and matching test assertion if any.

#### Concrete Changes
1. **ORM Cascade / FK Fix & `ChoreLog.log_type` (`backend/app/models.py`)**:
   - Remove `cascade="all, delete-orphan"` from `Member.chore_assignments` (`L122`) and add `passive_deletes=True` to align with `ChoreAssignment.member_id` FK `ondelete="SET NULL"` (`L220`).
   - Change `ChoreLog.actor_member_id` (`L280-285`) to `Mapped[Optional[uuid.UUID]]`, `nullable=True`, `ondelete="SET NULL"`; remove `cascade="all, delete-orphan"` from `Member.chore_logs` (`L134`) and add `passive_deletes=True`.
   - Add `log_type: Mapped[str] = mapped_column(String(20), nullable=False, default="duty_instance", server_default="duty_instance")` + `CheckConstraint("log_type IN ('duty_instance', 'swap')", name="ck_chore_log_type")` on `ChoreLog` (`models.py:268-295`) so swap audit logs inserted in Iteration 2 are never counted as continuous-duty completions.
   - Add `UniqueConstraint("chore_id", "week_start_date", name="uq_chore_assignment_week")` on `ChoreAssignment.__table_args__`.
   - Add `unique=True` on `PushSubscription.endpoint` (`L470`).
   - Add `timer_notified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)` on `Appliance` (prepares Iteration 5 `timer_sweeper.py` with a single migration).
   - Remove unused `PG_UUID` import if touching imports.
2. **Alembic Migrations**:
   - Fix `backend/alembic/versions/0003_custom_appliance_engine.py` `downgrade()` (`L107-125`) to update rows `'needs_attention'`/`'clean'` → `'clean_needs_emptying'` before restoring `ck_appliance_current_state`.
   - Add `backend/alembic/versions/0004_integrity_and_timer_notified.py`:
     - Pre-dedup SQL keeping latest `ChoreAssignment` per `(chore_id, week_start_date)` (preferring `completed`, then most recent/lowest tiebreak) and latest `PushSubscription` per `endpoint`.
     - Add `uq_chore_assignment_week`, unique constraint on `push_subscriptions.endpoint`, nullable `chore_logs.actor_member_id` with `ON DELETE SET NULL`, non-null `chore_logs.log_type` (`server_default='duty_instance'`, `ck_chore_log_type`), and nullable `appliances.timer_notified_at`.
     - Implement clean reversible `downgrade()` (re-checking/handling null `actor_member_id` safely).
3. **Member Deletion Guards (`backend/app/services/household_service.py`, `backend/app/routers/members.py`)**:
   - Pass `actor_member_id=current_member.id` to `household_service.delete_member()`.
   - Block **self-deletion** (`member_id == actor_member_id`) and **last-admin deletion** (`admin_count <= 1` when target `role == "admin"`), returning `400` validation error (or explicit domain error mapped cleanly in `MemberRoute`).
4. **Appliance State-Machine & Schema Validation (`backend/app/schemas.py`, `backend/app/services/appliance_service.py`)**:
   - Reject duplicate states in `cycle_steps` (`len(set(steps)) != len(steps)` → `ValueError`) in both `ApplianceCreate` and `ApplianceUpdate`.
   - Unify `icon` ↔ `type` precedence to **`type` primary, `icon` deprecated alias** across both `schemas.py` and `appliance_service.py` (fixing the conflicting flip at `appliance_service.py:51,221-222`).
   - Ensure `clean_needs_emptying` → `needs_attention` normalization runs **even when `force=True`**, preventing `CheckConstraint` `500` errors.
   - Enforce timer upper bound (`1 <= timer_minutes <= 720`).
   - Reset `timer_notified_at = None` whenever starting a new `running` cycle, resetting an appliance, clearing timers, or editing `cycle_steps`.
   - Fix partial-update nullability: allow explicit `default_timer_minutes=None`, positional `state_step_3..5=None`, and `ChoreUpdate.description=None` using `model_fields_set`.
5. **Timezone Safety (`backend/app/schemas.py`, `backend/app/services/chore_service.py`)**:
   - Validate `HouseholdCreate.timezone` with `zoneinfo.ZoneInfo` (reject invalid IANA names with `422`).
   - Update `get_current_week_start()` in `chore_service.py:33-38` to use `ZoneInfo(household.timezone)` (falling back to `UTC` with a warning log on legacy invalid values) rather than server-local `date.today()`.
6. **Nullable `actor_member_id` & `log_type` Cross-Stack Sync**:
   - `backend/app/schemas.py`: `ChoreLogOut.actor_member_id: Optional[uuid.UUID] = None`, `ChoreLogOut.log_type: str = "duty_instance"`.
   - `frontend/src/types/index.ts`: `ChoreLog.actor_member_id: string | null`, `ChoreLog.log_type?: 'duty_instance' | 'swap'`.
   - `frontend/src/components/ApplianceDashboard.tsx:231-244`: update the null `actor_member` fallback for manual/reset logs to render `"Former Member"` (rather than `'System'` / legacy `'IoT Sensor'`). *(Note: `ChoreLogModal.tsx` is only a note-entry form and does not render `ChoreLog` history.)*
7. **SQLite Foreign Key Enforcement (`backend/tests/conftest.py:28-32`)**:
   - **Already present** — `conftest.py:28-32` already registers the SQLite `connect` event listener executing `PRAGMA foreign_keys=ON`. Preserve it and verify our new member-delete `SET NULL` regression tests pass under it.

#### Intent & Spec Invariants Preserved
- Deleted member's pending assignments return to Up-for-Grabs (`member_id = NULL`) and household audit history is preserved (`ChoreLog` kept with `actor_member_id = NULL`).
- Existing valid appliance presets and cycles (`['empty', 'running', 'needs_attention']`, `['dirty', 'running', 'needs_attention']`) stay valid; only deadlock-inducing duplicates are rejected.
- `clean_needs_emptying` inputs still normalize gracefully (no breaking API change).
- Invalid `HouseholdCreate.timezone` fails cleanly instead of causing `500` later.

#### Verification Criteria
- New regression tests pass: member delete retains `ChoreAssignment` (`member_id=None`) & `ChoreLog` (`actor_member_id=None`); self-delete rejected; last-admin delete rejected; `ChoreLog.log_type` defaults to `'duty_instance'` and enforces `ck_chore_log_type`; duplicate `cycle_steps` rejected on create & update; `type` wins over `icon`; `timer_duration_minutes > 720` rejected; `force=True` with `clean_needs_emptying` succeeds against DB constraint; invalid IANA timezone rejected; `0003` downgrade on populated rows succeeds; `0004` upgrade/downgrade succeeds; duplicate `(chore_id, week_start_date)` and `endpoint` constrained by DB.
- Standard Verification Gate passes.
- **Suggested Commit**: `fix(integrity): preserve chore history on member delete, add ChoreLog.log_type, and add migration 0004`

---

### Iteration 2 (Phase 0B) — Cross-Stack Contracts, Chore Spec Guards, Session Cache & PWA Fixes

**Goal**: Repair broken API/UI contracts (`GET /members`, `duty_instances_count`, invite-code sync, `sw.js`, PWA assets), fix chore workflow spec bugs, and close `AuthContext` cache-leak & double-fetch bugs.

#### Contract Locked Before Parallel Dispatch
- `GET /api/v1/members` → `200 OK`, `list[MemberOut]` scoped to `current_member.household_id`.
- `ChoreAssignmentOut.duty_instances_count: int = 0` (computed via SQL `COUNT(chore_logs.id)` filtered by `log_type = 'duty_instance'`).
- `INVITE_CODE_REGENERATED` WS event → `{ "household_id": str, "invite_code": str }`.
- `DELETE /api/v1/push/unsubscribe` → requires `{ "endpoint": str }` body OR `?all=true` query param (`400` if neither).
- Push notification payload `data` → includes `"appliance_id"` and `"to_state"` (alongside existing `"type"` and `"appliance_name"`).

#### Parallel Tracks (Disjoint File Ownership)
- **Backend Track**: `backend/app/routers/members.py`, `backend/app/services/household_service.py`, `backend/app/schemas.py`, `backend/app/services/chore_service.py`, `backend/app/services/push_service.py`, `backend/app/routers/push.py`, `backend/tests/test_member_admin.py`, `backend/tests/test_chore_completion.py`, `backend/tests/test_chore_up_for_grabs.py`, `backend/tests/test_chore_swap.py`, `backend/tests/test_chore_rotation.py`, `backend/tests/test_push_notifications.py`.
- **Frontend & PWA Track**: `frontend/src/types/index.ts` *(add `duty_instances_count` if missing/optional sync)*, `frontend/src/api/client.ts`, `frontend/src/hooks/useMembers.ts` *(new)*, `frontend/src/hooks/useChores.ts`, `frontend/src/hooks/useWakeLock.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/App.tsx`, `frontend/src/components/SettingsView.tsx`, `frontend/src/components/ChoreDutyView.tsx`, `frontend/src/components/AddApplianceModal.tsx`, `frontend/public/sw.js`, `frontend/public/manifest.json`, `frontend/public/icon-192.png`, `frontend/public/icon-512.png`, `frontend/index.html`, plus matching frontend unit test updates.

#### Concrete Changes — Backend Track
1. **`GET /api/v1/members`**: Add endpoint in `routers/members.py` delegating to `household_service.list_members(db, current_member.household_id)` returning `list[MemberOut]`.
2. **`INVITE_CODE_REGENERATED` WS broadcast**: In `household_service.regenerate_invite_code()`, broadcast `INVITE_CODE_REGENERATED` with `{"household_id": str(household_id), "invite_code": new_invite_code}` (`household-core/spec.md:40`).
3. **`duty_instances_count` via SQL aggregate**: Add `duty_instances_count: int = 0` to `ChoreAssignmentOut`. Populate via a single SQL `SELECT assignment_id, COUNT(id) FROM chore_logs WHERE log_type = 'duty_instance' AND assignment_id IN (...) GROUP BY assignment_id` query (**never** `len(assignment.logs)` so it excludes `'swap'` logs, avoids N+1, and stays compatible with `lazy="raise"` in Iteration 5).
4. **Chore Workflow Spec Guards (`chore_service.py`)**:
   - **Keep `get_current_member` on rotation routes** (Decision 1 — do **not** add `require_admin`).
   - `claim_chore`: reject claiming another **active** member's pending chore; allow claiming only unassigned (`member_id is None`) or `away` member's chores.
   - `complete_chore`: reject completing unassigned (`member_id is None`) chores without claiming first; keep assigned-member **and admin** completion/uncompletion allowed (`INTENT.md` §4.2, `test_chore_completion.py`).
   - `log_duty`: verify `chore.completion_type == "continuous_duty"` and assignment `status == "pending"`; explicitly persist `log_type="duty_instance"`.
   - `reassign_chore`: allow any active member (`chore-management/spec.md:66-71`); reject completed/non-pending assignments and `away` target members; send push alert to the new assignee.
   - `swap_chore`: verify caller owns source assignment (or is admin) and target is pending, same week, different member, active target; write a `ChoreLog` audit entry with **`log_type="swap"`** describing the swap (`chore-management/spec.md:62-64`); broadcast both `assignment` (singular, backward-compat) and `assignments: [a1, a2]`.
   - `reshuffle_chore_rotation`: guard against `chore_rotation_active == False` (raise validation error); send push notifications on reshuffle.
   - Mid-week `create_chore`: place into lowest *current* cumulative-weight bucket (`chore-management/spec.md:73-78`) rather than recomputing LPT from scratch.
5. **Push Payload & Unsubscribe Safety**:
   - Include `"appliance_id": str(appliance_id)` and `"to_state": next_state` in `create_appliance_payload` / `create_appliance_timer_payload` (add optional kwargs with safe defaults so any existing callers/tests stay compatible during transition).
   - `DELETE /api/v1/push/unsubscribe`: require `data.endpoint` or query param `all=true` (`400` otherwise) so an empty request cannot accidentally wipe all of a member's devices.

#### Concrete Changes — Frontend & PWA Track
1. **`client.ts` & `useMembers.ts`**:
   - Export `ApiError`.
   - Add `api.listMembers()` (`GET /api/v1/members`) and new `frontend/src/hooks/useMembers.ts` (`queryKey: ['members']`).
   - Remove dead `api.deleteAppliance` (not in `appliance-tracking/spec.md`).
   - Update `api.unsubscribePush` to always pass `{ endpoint }` (or `?all=true` when explicitly requested).
2. **`AuthContext.tsx`**:
   - Skip redundant `api.getMe()` immediately after `handleAuthSuccess` (hydrate directly from `AuthResponse`; fetch on boot only when `token && !member`).
   - Clear token **only** on HTTP `401` (not transient network failures/5xx).
   - Call `queryClient.clear()` on `logout()` to prevent cross-session cache leakage.
   - Remove dead `useAuthSafe` if zero callers remain.
3. **`App.tsx`, `SettingsView.tsx`, `ChoreDutyView.tsx`**:
   - In `App.tsx`, call `refreshMe()` immediately after `api.regenerateInviteCode()` **before** removing stale `useState(household.invite_code)` copy in `SettingsView.tsx:51`.
   - Filter `swapTargets` in `App.tsx:39` to exclude caller's own chores and unassigned chores (`a.member_id !== null && a.member_id !== swapSource.member_id`).
   - Wire `push.error` display in `SettingsView.tsx`.
   - Update `ChoreDutyView.tsx` reassign dropdown to source active members from `useMembers()` so 0-chore roommates are selectable!
4. **Targeted Hook & Modal Bug Fixes**:
   - `useChores.ts`: fix render-closure read of `assignments` (`L81-86`) by reading fresh cache via `queryClient.getQueryData`.
   - `useWakeLock.ts`: handle OS `release` event so `isActive` returns to `false`.
   - `AddApplianceModal.tsx`: keep `<AnimatePresence>` mounted (move early `return null` inside), use stable `step.id` keys instead of `key={idx}` (`L362`), guard `Number.isNaN` on timer input (`L459`).
5. **PWA Assets & Service Worker**:
   - `frontend/public/sw.js`: update action handler to read `data.appliance_id` (fallback `data.applianceId`), target `POST /api/v1/appliances/${id}/state` with `{ to_state: data.to_state || 'empty' }` only if an auth header is available, and otherwise open/focus app with `/?action=empty&applianceId=${id}`. Remove silent `.catch(() => {})` (log failure / fallback to opening window).
   - Generate real `icon-192.png` and `icon-512.png` from `frontend/public/icon.svg` (replacing 70-byte placeholders).
   - Update `frontend/public/manifest.json`: `theme_color` `#4f46e5` → `#28415C` (Slate Navy), `background_color` `#f8fafc` → `#F4EFEA` (Warm Oatmeal per `DESIGN.md`).
   - Fix missing `/vite.svg` reference in `frontend/index.html` (point to `/icon.svg`).

#### Intent & Spec Invariants Preserved
- Rotation routes remain usable by all household members (Decision 1).
- Admin chore completion/uncompletion override stays intact (`test_chore_completion.py`).
- All 0-chore roommates appear in reassign dropdown; continuous-duty tally counts come directly from persisted `ChoreLog` rows.
- `logout()` guarantees no previous member's household data flashes on screen.

#### Verification Criteria
- Backend tests cover `GET /api/v1/members`, `INVITE_CODE_REGENERATED` WS broadcast, `duty_instances_count` SQL accuracy (0, 1, 5+ logs), `claim_chore` anti-steal, `complete_chore` unassigned rejection, `log_duty` `continuous_duty` + status check, `reassign_chore` away/completed rejection, `swap_chore` audit log + ownership + dual `assignments[]` broadcast, `reshuffle_chore_rotation` inactive guard, mid-week lowest-current-bucket placement, and `unsubscribe` requiring `endpoint` or `?all=true`.
- Frontend tests confirm `AuthContext` skips redundant `getMe()`, clears cache on logout, survives transient errors, `ChoreDutyView` displays 0-chore members, and `manifest.json` / `index.html` reference valid assets and `DESIGN.md` colors.
- Standard Verification Gate passes.
- **Suggested Commit**: `fix(contracts): add members endpoint, duty counts, chore guards, auth cache clear, and PWA fixes`

---

### Iteration 3 (Phase 0C) — Ops/Proxy Ordering, Auth Enumeration/Rate-Limit & DB Lifecycle

**Goal**: Harden container/proxy configuration **first**, then deploy IP-aware PIN rate limiting, uniform login errors, JWT household check, non-blocking `bcrypt`, and resilient SQLAlchemy engine/session lifecycle.

#### Parallel Tracks (Disjoint File Ownership)
- **Ops & Config Track**: `frontend/nginx.conf`, `backend/Dockerfile`, `docker-compose.yml`, `backend/requirements.txt`, `backend/requirements-dev.txt` *(new)*, `backend/app/config.py`.
- **Backend Auth & DB Track**: `backend/app/database.py`, `backend/app/main.py`, `backend/app/security.py`, `backend/app/services/household_service.py`, `backend/tests/test_auth.py`, `backend/tests/test_households.py`.

#### Concrete Changes — Ops & Config Track (**MUST merge before or with Auth rate limiting!**)
1. **`frontend/nginx.conf`**: Add `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, `proxy_set_header X-Forwarded-Proto $scheme;`, `proxy_read_timeout 3600s;` on `/api/` (keeps WebSockets alive), and `Cache-Control: no-cache` location rules for `/sw.js` and `/index.html`.
2. **`backend/Dockerfile`**: Remove `--reload`, add `--proxy-headers` and explicit `--workers 1` comment noting in-memory WS/ticket/sweeper single-node scope (`INTENT.md` §3).
3. **`docker-compose.yml`**: Replace hardcoded `pg_isready -U chores -d chores_db` with `${POSTGRES_USER:-chores}` / `${POSTGRES_DB:-chores_db}`; add `--proxy-headers` to `backend` command (keeping `--reload` documented for dev only).
4. **Dependencies**: Remove unused `passlib[bcrypt]` from `backend/requirements.txt`. Move test deps (`pytest`, `pytest-asyncio`, `httpx`, `aiosqlite`) into `backend/requirements-dev.txt` starting with `-r requirements.txt` (update `README.md` or scripts only if strictly needed — avoid unrelated doc edits).
5. **`backend/app/config.py`**: Add `ENVIRONMENT: str = "development"`, `CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]`, and a startup warning/error if `ENVIRONMENT != "development"` and `JWT_SECRET` equals the default dev string (never breaks local dev or pytest!).

#### Concrete Changes — Backend Auth & DB Track
1. **`backend/app/database.py`**: Configure `pool_pre_ping=True` and `pool_recycle=1800` for non-SQLite URLs (avoid `TypeError` on SQLite `StaticPool`/`NullPool` test engines). Wrap `yield session` in `get_db()` with `try / except Exception: await session.rollback(); raise`.
2. **`backend/app/main.py`**: Add `lifespan` context manager calling `await engine.dispose()` on shutdown; register `CORSMiddleware` from `settings.CORS_ORIGINS`; configure structured logging baseline.
3. **`backend/app/security.py`**: Verify `payload.get("household_id") == str(member.household_id)` in `get_current_member()`; offload `bcrypt.hashpw`/`checkpw` via `asyncio.to_thread` so PIN hashing never blocks the asyncio loop; remove unused `pwd_context` and `string` imports.
4. **`backend/app/services/household_service.py` & `backend/app/routers/auth.py`**:
   - Extract shared `_generate_unique_invite_code()` helper with `IntegrityError` retry guard (dedup `create_household` & `regenerate_invite_code`).
   - Unify `login_member` unknown-household / unknown-member / invalid-PIN errors into uniform `InvalidCredentialsError("Invalid credentials")` → HTTP **`401`**. (**Do NOT change `join_household`** — invalid invite code on join MUST stay HTTP `404` per `household-core/spec.md:20-22`.)
   - Add lightweight in-memory sliding-window rate limiter on `login_member` keyed on `(household_key, nickname)` + forwarded client IP (reading `request.client.host` after `--proxy-headers` / `X-Forwarded-For` — never throttling the whole household behind nginx's container IP).

#### Intent & Spec Invariants Preserved
- Self-hosted single-node Docker setup (`./scripts/dev.sh` and `docker compose --profile full`) stays clean and functional.
- `join_household` still returns `404` on invalid invite code; `login_member` returns `401` on invalid credentials (stopping enumeration while protecting trusted households).

#### Verification Criteria
- Tests confirm: unknown household, unknown nickname, and wrong PIN on `POST /api/v1/auth/login` all return uniform `401` with identical generic detail; repeated bad PINs trigger `429` scoped to `(household_key, nickname)` + forwarded IP without blocking another roommate; `join_household` invalid code still returns `404`; mismatched `household_id` in JWT is rejected with `401`; `get_db()` rolls back on exception; `nginx -t` syntax valid (if nginx installed, else visual config verification); `docker-compose.yml` valid YAML.
- Standard Verification Gate passes.
- *(Optional, when `graphify` CLI is available)*: run `/graphify --update` at end of Phase 0.
- **Suggested Commit**: `chore(ops,security): harden proxy headers, login rate limit, uniform 401, and DB lifecycle`

---

### Iteration 4 (Phase 1A) — Unified Domain Exceptions, `UnitOfWork`, Post-Commit `EventBus` & Push Service

**Goal**: Eliminate copy-pasted `APIRoute` classes, remove the `create_chore` double-commit window, decouple services from `ws_manager` and mid-loop push commits, and move raw SQL out of `routers/push.py`.

*(Sequential single backend track — touches shared router/service interfaces.)*

#### Target Files
- New: `backend/app/exceptions.py`, `backend/app/events.py`.
- Updated: `backend/app/main.py`, `backend/app/database.py`, `backend/app/security.py`, `backend/app/routers/{appliances,auth,chores,households,members,push}.py`, `backend/app/services/{appliance_service,chore_service,household_service,push_service}.py`, `backend/tests/conftest.py` *(override `session_factory` for isolated push tests)*, `backend/tests/test_households.py`, `backend/tests/test_push_notifications.py`.

#### Concrete Changes
1. **Blueprint 1.1 — Unified Domain Exceptions (`backend/app/exceptions.py`)**:
   - Define `DomainError(status_code=500, code="domain_error", default_headers=None)`, `ValidationError(400)`, `UnauthorizedError(401, default_headers={"WWW-Authenticate": "Bearer"})`, `ForbiddenError(403)` (never shadows builtin `PermissionError`), `NotFoundError(404)`, `ConflictError(409)`.
   - **Decision 2 preserved**: Keep `NicknameConflictError` returning **`status_code = 400`** (subclassing `ValidationError` or overriding `status_code = 400`, with message containing `"already"`), preserving `household-core/spec.md:70` and `test_households.py:156`.
   - Map all existing `*NotFoundError`, `*ValidationError`, `ApplianceTransitionError`, `ChorePermissionError`, `InvalidCredentialsError`, `InviteCodeGenerationError` onto this hierarchy. Delete unused `AppliancePermissionError`.
   - Register single `@app.exception_handler(DomainError)` in `main.py` returning `{"detail": exc.message, "code": exc.code, "details": exc.details}` with `exc.headers`.
   - Remove all 5 copy-pasted `APIRoute` subclasses (`ApplianceRoute`, `AuthRoute`, `ChoreRoute`, `HouseholdRoute`, `MemberRoute`).
   - Update `security.decode_access_token()` to raise `UnauthorizedError` instead of FastAPI `HTTPException` (cleanly decouples non-HTTP callers like `websocket.py`).
   - Replace raw `ValueError` in `login_member` / `AuthRoute` with `ValidationError`.
2. **Blueprint 1.2 — `UnitOfWork` & Post-Commit `EventBus` (`backend/app/events.py`)**:
   - Define frozen `DomainEvent(household_id, event, payload, push_targets=())`, `PushTarget` descriptor, `EventPublisher` Protocol (`publish_ws`, `schedule_push`), `InMemoryWebSocketPublisher`, and `UnitOfWork(session, publisher, bg)` injected via FastAPI `get_uow` dependency.
   - `UnitOfWork.commit()`: ONE `await self.session.commit()` → publish WS events post-commit → schedule push delivery via `BackgroundTasks` (or tracked `asyncio.Task`s drained during `lifespan` shutdown).
   - Implement `dispatch_push_isolated(..., session_factory=async_session_maker)` accepting an **injectable `session_factory`** on `EventPublisher` / `dispatch_push_isolated()` so production opens its own `async_session_maker()` session while `backend/tests/conftest.py` overrides it with the test SQLite `session_factory` (preventing `BackgroundTasks` and `test_push_notifications.py:210-256` from querying the wrong DB). Inside the isolated session, call `asyncio.to_thread(pywebpush.webpush, ...)` and batch-delete `404`/`410` expired endpoints in a single separate commit (no mid-loop commits inside caller session!).
   - Migrate `chore_service.py`, `appliance_service.py`, and `household_service.py` to mutate + `flush()` + `uow.record(...)` instead of calling `db.commit()` or `ws_manager.broadcast()` directly.
   - **`create_chore` is now strictly atomic**: chore row + mid-week assignment flush inside one `UnitOfWork`; if assignment fails, neither row commits and no WS event fires.
3. **Push Service Boundary (`backend/app/services/push_service.py`, `backend/app/routers/push.py`)**:
   - Move subscription upsert, delete (`endpoint` / `all=True`), and duplicate-query cleanup out of `routers/push.py` into `push_service.py` using `UnitOfWork`.

#### Intent & Spec Invariants Preserved
- All HTTP status codes, JSON `detail` strings, and `WWW-Authenticate: Bearer` headers remain backward-compatible (including `NicknameConflictError` = `400`!).
- All WS event names and payloads stay identical to Iteration 3.
- Push notifications fire reliably without stalling HTTP responses or leaking DB transactions.

#### Verification Criteria
- Verify `create_chore` rollback test: simulating an error during mid-week assignment leaves zero orphan `Chore` rows and emits zero WS events.
- Verify `dispatch_push_isolated()` hits the injected test `session_factory` deterministically in `test_push_notifications.py` (`mock_webpush.called` asserted after `client.post(...)`) and batches `410 Gone` cleanup cleanly without blocking the HTTP response.
- Verify `routers/push.py` contains zero SQLAlchemy queries or `db.commit()` calls, and zero `APIRoute` subclasses remain in `routers/`.
- Verify `NicknameConflictError` still returns `400` with `"already"` in `detail`, and `401` responses include `WWW-Authenticate: Bearer`.
- Standard Verification Gate passes.
- **Suggested Commit**: `refactor(backend): add DomainError hierarchy, atomic UnitOfWork, and isolated push dispatch`

---

### Iteration 5 (Phase 1B) — Decompose `chore_service.py`, Slim ORM/Schemas (`lazy="raise"`) & `timer_sweeper`

**Goal**: Break up the 858-line `chore_service.py` monolith, eliminate remaining backend duplication, tighten ORM loading to explicit queries (`lazy="raise"`), and fulfill server-side appliance timer push alerts (Decision 3).

#### Parallel Tracks (Disjoint File Ownership)
- **Chores Decomposition Track**: `backend/app/services/chores/__init__.py`, `queries.py`, `rotation.py`, `service.py` *(new)*, `backend/app/services/chore_service.py` *(thin re-export or deleted after updating `routers/chores.py`)*, `backend/app/routers/chores.py`.
- **Timer Sweeper Track** *(Decision 3)*: `backend/app/workers/__init__.py`, `backend/app/workers/timer_sweeper.py` *(new)*, `backend/tests/test_timer_sweeper.py` *(new)*.
- **Appliances, Schemas & ORM Slimming** *(land sequentially after or coordinate `models.py`)*: `backend/app/services/appliance_service.py`, `backend/app/services/household_service.py`, `backend/app/schemas.py`, `backend/app/models.py`, `backend/alembic/env.py`, `backend/app/main.py` *(wire `timer_sweeper` into `lifespan`)*.

#### Concrete Changes
1. **Decompose `chore_service.py` (Blueprint 1.3)**:
   - `services/chores/queries.py`: shared `_get_assignment_for_household()` (replaces 9 copies), `_fetch_week_assignments()` with SQL `COUNT(chore_logs.id)` subquery filtered by `log_type = 'duty_instance'` (replaces 4 copies), `_load_rotation_context()` (replaces 3 copies), validated `get_current_week_start(household)`.
   - `services/chores/rotation.py`: **pure** Greedy LPT partitioning + lowest-current-bucket placement + cyclical shift (zero DB/WS/HTTP imports).
   - `services/chores/service.py`: CRUD and assignment workflow methods recording `DomainEvent`s via `UnitOfWork`; remove unused `current_member` params only where unused; remove deferred `push_service` imports (no cycle exists).
2. **Appliance, Household & Schema Dedup**:
   - `appliance_service.py`: extract `_record_transition_and_emit()` helper (replaces 3 duplicated log/timer-clear/event blocks); centralize `DEFAULT_APPLIANCES`.
   - `household_service.py`: drop redundant `SELECT Household` in `get_me()` (uses loaded `Member.household`), extract single `_build_access_token(member, household_id)` helper (replaces 3 copies).
   - `schemas.py`: extract `_validate_cycle_steps()` helper (replaces 2 copies), subclass `MemberMeOut(MemberOut)`, adopt `StrEnum` for `MemberRole`, `MemberStatus`, `ChoreCompletionType`, `AssignmentStatus`, use `model_fields_set` for partial updates.
   - `alembic/env.py`: deduplicate async/sync event-loop fallback (`L92-103` vs `L107-118`).
3. **Eliminate Silent Eager-Loading Storms (`backend/app/models.py`)**:
   - Flip relationships from `lazy="selectin"` to `lazy="raise"` **one model at a time**, running pytest after each flip and adding explicit `selectinload(...)` options only where queries actually need them:
     `PushSubscription` → `ChoreLog` → `ApplianceStateLog` → `Chore` → `Appliance` → `Household` → `Member`.
   - *(Note: `Member.household` must be explicitly eager-loaded in `get_current_member()` when `Member` flips to `lazy="raise"`.)*
4. **Blueprint 1.4 — Server-Side Appliance Timer Sweeper (`backend/app/workers/timer_sweeper.py`)**:
   - Lightweight `asyncio.Task` started inside FastAPI `lifespan` (30s interval, cancelled cleanly on shutdown).
   - Selects appliances where `timer_ends_at <= now() AND timer_notified_at IS NULL AND current_state = 'running'`.
   - Atomically sets `timer_notified_at = now()`, **maintains `current_state = 'running'` (NEVER auto-advances!)**, commits, broadcasts `APPLIANCE_STATE_CHANGED`, and invokes `notify_household_appliance_timer_complete` via `dispatch_push_isolated(..., session_factory=...)`.
   - Document `--workers 1` default + `SELECT ... FOR UPDATE SKIP LOCKED` seam if ever deployed with `--workers > 1` on PostgreSQL.

#### Intent & Spec Invariants Preserved
- Exact same rotation math (Greedy LPT + lowest-current-bucket mid-week placement + cyclical shift).
- Elapsed timers **hold in `running` and require human confirmation** (`INTENT.md` §4.3, `appliance-tracking/spec.md:81-83`).
- Timer push fires **idempotently once per cycle** even if browser tab is closed (`appliance-tracking/spec.md:66-80`).

#### Verification Criteria
- Pure unit tests for `services/chores/rotation.py` (no DB required).
- `test_timer_sweeper.py`: verifies elapsed `running` appliance triggers exactly 1 push + WS broadcast across repeated sweeps, holds `current_state == "running"`, resets `timer_notified_at` on new cycle/reset, and ignores non-`running` appliances.
- Full `pytest` passes with `lazy="raise"` active across models (zero `InvalidRequestError` / `MissingGreenlet`).
- Standard Verification Gate passes.
- *(Optional, when `graphify` CLI is available)*: run `/graphify --update` at end of Phase 1.
- **Suggested Commit**: `refactor(backend): split chore service, enable lazy=raise, and add idempotent timer sweeper`

---

### Iteration 6 (Phase 2A) — WebSocket Ticket Auth, Member-Scoped Tracking & Reconnect Resync

**Goal**: Eliminate 30-day JWT leakage in WebSocket URLs, track `member_id` per socket for instant disconnect on removal, fix pre-`accept()` `1008`→`1006` masking, and add resilient reconnect/resync with payload patching.

#### Contract Locked Before Parallel Dispatch
- `POST /api/v1/ws/ticket` (Bearer JWT auth) → `200 OK`, `{ "ticket": str, "expires_in": 30 }`. (`401` on invalid/revoked JWT or deleted member.)
- WS endpoint: `/api/v1/ws/{household_id}?ticket=<opaque>` (single-use, 30s TTL; in-memory store with `--workers 1` constraint).
- Post-`accept()` close codes: `4001` (`unauthorized` / member deleted), `4003` (`forbidden` / wrong household).
- Client heartbeat: sends `"ping"` every 30s; server replies `"pong"`.
- Backward-compatible event shapes: `CHORE_ROTATION_CHANGED` preserves `chore_rotation_active`; `CHORE_UPDATED` includes `assignment` and (on swap) `assignments: [a1, a2]`; `MEMBER_STATUS_CHANGED` includes `action` and `member_id`; `INVITE_CODE_REGENERATED` includes `household_id` and `invite_code`.

#### Parallel Tracks (Disjoint File Ownership)
- **Backend Track**: `backend/app/websocket.py`, `backend/app/events.py` *(hook `disconnect_member`)*, `backend/app/services/household_service.py` *(call `disconnect_member` on `delete_member`)*, `backend/tests/test_websockets.py`.
- **Frontend Track**: `frontend/src/api/client.ts`, `frontend/src/types/index.ts` *(update WS payload types)*, `frontend/src/hooks/useHouseholdWebSocket.ts`, `frontend/src/hooks/useHouseholdWebSocket.test.ts`.

#### Concrete Changes
- **Backend**:
  - Add `POST /api/v1/ws/ticket` validating JWT + member existence in DB + household match; mint cryptographically random single-use 30s opaque ticket.
  - Accept `?ticket=<opaque>` on `/api/v1/ws/{household_id}` (do **not** accept JWT in URL in new clients; drop `?token=` after test migration or keep strictly gated by short rollout note if needed — preferred: migrate client + backend tests in this commit so no JWT ever hits URLs).
  - Change `ConnectionManager.active_connections` from `dict[UUID, set[WebSocket]]` to `dict[UUID, dict[WebSocket, UUID]]` (`socket -> member_id`); add `disconnect_member(household_id, member_id, code=4001)`.
  - Close invalid post-`accept()` connections with `4001`/`4003` (never pre-`accept()` `1008`).
  - Handle `"ping"` text frame with `"pong"`.
- **Frontend**:
  - Add `api.createWsTicket()` in `client.ts`.
  - Update `useHouseholdWebSocket.ts`: fetch ticket before opening socket; never retry on `4001`/`4003`; exponential backoff (`1s * 2^attempt` + 0–500ms jitter, cap `30s`, max 8 attempts) reset on `onopen`; immediate reconnect on `online` / `visibilitychange`; `ReturnType<typeof setTimeout>` (no `NodeJS.Timeout`); clear existing `reconnectTimeoutRef` before scheduling; remove redundant `socket.onerror -> socket.close()`; 30s `ping`/`pong` heartbeat; payload-aware patching using **`setQueriesData({ queryKey: ['chores', 'assignments'] }, ...)`** (because `useChores.ts:47-53` keys assignments as either `['chores', 'assignments']` or `['chores', 'assignments', weekStartDate]`), fallback invalidate when ID missing or deleted, **and keep invalidating `['chores', 'up-for-grabs']`** until Iteration 7 removes that second query; `hasConnectedOnceRef` catch-up invalidating `['appliances']`, `['chores']`, `['members']` + `refreshMe()` on reconnect; call `onHouseholdChangedRef.current()` on `MEMBER_STATUS_CHANGED` & `INVITE_CODE_REGENERATED` (and `logout()` if current member deleted).

#### Intent & Spec Invariants Preserved
- Live household sync stays real-time (<200ms) with zero stale UI after laptop sleep or mobile tab backgrounding.
- 30-day JWTs never appear in proxy access logs, uvicorn logs, or browser history (`INTENT.md` §3).
- Removed members are immediately disconnected from household WebSockets.

#### Verification Criteria
- Backend WS tests cover ticket minting (`200` valid, `401` invalid/deleted), single-use ticket replay rejection, wrong-household `4003`, deleted-member `disconnect_member(..., 4001)`, `ping`/`pong`, and `INVITE_CODE_REGENERATED`.
- Frontend WS tests cover ticket flow, stop-retry on `4001`/`4003`, exponential backoff, reconnect resync (`hasConnectedOnceRef`), `setQueriesData` matching keyed `['chores', 'assignments', weekStartDate]`, `['chores', 'up-for-grabs']` invalidation, `CHORE_ROTATION_CHANGED`, `MEMBER_STATUS_CHANGED` (incl. self-delete logout), `INVITE_CODE_REGENERATED`, unmount cleanup, and malformed JSON resilience.
- Standard Verification Gate passes.
- **Suggested Commit**: `feat(ws): switch to single-use ticket auth, member tracking, and reconnect resync`

---

### Iteration 7 (Phase 2B) — Direct TanStack Query Hooks, Shared UI Primitives, Unified Audio & Theme

**Goal**: Replace shallow `mutateAsync` wrappers and redundant `/up-for-grabs` fetches with direct TanStack Query domain hooks, unify the dual audio engines, add persistent `<ThemeProvider>`, and build accessible `DESIGN.md`-compliant UI primitives (`frontend/src/components/ui/`).

#### Parallel Tracks (Disjoint File Ownership)
- **Hooks, Audio & Theme Track**: `frontend/package.json` *(remove unused `@use-gesture/react`)*, `frontend/src/hooks/useChores.ts`, `frontend/src/hooks/useAppliances.ts`, `frontend/src/utils/audioService.ts` *(new)*, `frontend/src/context/AudioContext.tsx` *(new)*, `frontend/src/context/ThemeContext.tsx` *(new)*, `frontend/src/utils/cn.ts` *(new)*, `frontend/src/hooks/useCopyToClipboard.ts` *(new)*. *(Keep `soundEngine.ts`/`soundEffects.ts` as thin re-export shims during this commit ONLY if existing unmigrated components import them; delete cleanly in Iteration 8 once all callers switch!)*
- **UI Primitives Track**: `frontend/src/components/ui/index.ts`, `Modal.tsx`, `Button.tsx`, `ErrorBanner.tsx`, `Toast.tsx`, `FormField.tsx`, `ConfirmDialog.tsx` *(all new)*.

#### Concrete Changes
1. **Direct TanStack Query Hooks (Blueprint 2.2 — no redundant React Contexts over QueryClient!)**:
   - `useChores.ts`: drop `api.listUpForGrabs()` query; derive `upForGrabs` via `useMemo` from `assignments` (halves weekly DB reads and prevents pool drift!). Expose `ChoreDomain` (`assignments`, `upForGrabs`, `myPendingChoresCount`, `isLoading`, `error`, `pendingIds: ReadonlySet<string>`, `actions`). Deduplicate rotation `onSuccess` handlers. Fire audio **once** inside `onSuccess` (never inside `mutationFn`, never on API failure).
   - `useAppliances.ts`: expose `ApplianceDomain` (`appliances`, `pendingAttentionCount`, `isLoading`, `error`, `pendingIds`, `actions`). Export `useApplianceHistory(applianceId: string | null, enabled: boolean)` TanStack Query hook (replaces raw `fetchHistory` promise). Fire audio **once** inside `onSuccess`.
   - Maintain backward-compatible temporary return shape only if strictly needed until Iteration 8 updates consumers — keep zero failing callers in this commit.
2. **Unified Audio & Haptics (`audioService.ts`, `AudioContext.tsx`)**:
   - Merge `soundEngine.ts` (366L) + `soundEffects.ts` (74L) into ONE `AudioContext` instance and ONE persistence key (`chores_audio_enabled`).
   - Parameterized white-noise helper that always calls `noise.stop()` (fixes leak).
   - Gate `triggerHaptic()` behind unmuted state (preserving `[20, 40, 30]` stamp double-thud and `[12]` checkbox micro-tick from `stationery-design-system/spec.md`).
   - Drop dead `playChimeSound()`.
3. **Theme & Utilities**:
   - `ThemeContext.tsx`: `<ThemeProvider>` syncing `.dark` class on `<html>` with `localStorage` + `prefers-color-scheme`.
   - `utils/cn.ts`: `clsx` + `tailwind-merge` helper. Remove unused `@use-gesture/react` from `package.json`.
   - `hooks/useCopyToClipboard.ts`: safe copy helper cleaning up `setTimeout` on unmount.
4. **Accessible `DESIGN.md` Primitives (`frontend/src/components/ui/`)**:
   - `<Modal>`: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` handler, backdrop click, focus trap/restore, proper `<AnimatePresence>` exit transition.
   - `<Button>`: 4-state ergonomic spec (`DESIGN.md` §5.2–5.3 — Resting, Hover/Focus ring, Active depression `translate-y-[1px]`, Disabled/Loading spinner), primary (`#28415C` Slate Navy / `#3E6B52` Sage Green), secondary (stone outline), destructive (Muted Crimson `#9B3B42` outline), optional `fullWidth` `min-h-[46px]`.
   - `<ErrorBanner>`: consistent inline form error banner.
   - `<Toast>` / `<ToastProvider>`: non-blocking error/status toast for inline card actions.
   - `<FormField>`: consistent label, helper text, error association (`htmlFor`/`aria-describedby`).
   - `<ConfirmDialog>`: accessible modal confirmation replacing `window.confirm()`.

#### Intent & Spec Invariants Preserved
- Audio remains zero-dependency Web Audio synthesis, easily muted, honoring `stationery-design-system/spec.md` haptic signatures.
- Eliminates double-API-load for Up-for-Grabs while keeping identical pool contents.
- App stays fully runnable and green while Iteration 8 switches all consumer components over.

#### Verification Criteria
- Unit tests for `audioService` (single context, mute gates audio + haptics, `noise.stop()`), `ThemeContext` (persists across reload), `useCopyToClipboard` (unmount cleanup), `Modal` (`role="dialog"`, `Escape`, focus restore), `Button` (loading/disabled states), `ConfirmDialog`, `Toast`, `useChores` (`upForGrabs` `useMemo` derivation + `pendingIds`), `useAppliances`, `useApplianceHistory`.
- Standard Verification Gate passes.
- **Suggested Commit**: `feat(frontend): add direct query hooks, UI primitives, unified audioService, and ThemeProvider`

---

### Iteration 8 (Phase 2C) — Component Decomposition, Modal Consolidation & Warm Minimalist Alignment

**Goal**: Decompose God components, unify chore modals under single ownership, remove dual-mode union props & silent failures, add Settings Member Admin UI, migrate all callers to `audioService` / `ThemeProvider` / `ui/` primitives, and complete Warm Minimalist alignment (`INTENT.md` §5, `DESIGN.md`).

#### Parallel Tracks (Disjoint File Ownership)
- **Track A — Appliances**: `frontend/src/utils/applianceState.ts` *(new)*, `frontend/src/utils/appliancePresets.ts` *(new)*, `frontend/src/components/CycleDurationModal.tsx` *(new)*, `frontend/src/components/CycleStepsEditor.tsx` *(new)*, `frontend/src/components/ApplianceCard.tsx`, `frontend/src/components/AddApplianceModal.tsx`, `frontend/src/components/ApplianceDashboard.tsx`.
- **Track B — Chores & Settings**: `frontend/src/components/ChoreFormModal.tsx` *(new, replaces `CreateChoreModal.tsx` + `EditChoreModal.tsx`)*, `frontend/src/components/ChoreLogModal.tsx`, `frontend/src/components/ChoreSwapModal.tsx`, `frontend/src/components/ChoreCard.tsx`, `frontend/src/components/ChoreDutyView.tsx`, `frontend/src/components/UpForGrabsPool.tsx`, `frontend/src/components/SettingsView.tsx`, `frontend/src/components/Header.tsx`, `frontend/src/App.tsx`.
- **Track C — Onboarding, Stationery & Cleanup** *(coordinate `soundEngine`/`soundEffects` deletion last after Tracks A & B merge)*: `frontend/src/components/Onboarding.tsx`, `frontend/src/components/stationery/IdentitySticker.tsx`, `frontend/src/components/stationery/PaperCard.tsx`, `frontend/src/components/stationery/index.ts`, delete `RubberStampBadge.tsx` + `RubberStampBadge.test.tsx`, `frontend/src/index.css` (`font-serif` cleanup), delete `soundEngine.ts` + `soundEffects.ts` once zero imports remain.

#### Concrete Changes
1. **Decompose Appliance God Components**:
   - Split `ApplianceCard.tsx` (539L) → `utils/applianceState.ts`, `CycleDurationModal.tsx` (`<Modal>`, `max=720`), pure prop-driven `ApplianceCard.tsx` (`<Button>`, `<Toast>` on failure, remove raw `api.resetAppliance` fallback, fix `bg-amber-100 text-accent-ochre` contrast clash at `L347`).
   - Split `AddApplianceModal.tsx` (501L) → `utils/appliancePresets.ts` (align preset names `'washer'`/`'dishwasher'`/`'dryer'` with backend), `CycleStepsEditor.tsx` (stable step IDs, client-side duplicate-state warning matching server rule), slim `AddApplianceModal.tsx` (`<Modal>`, `<ErrorBanner>`, `<FormField>`).
   - `ApplianceDashboard.tsx`: call `useAppliances()` and `useApplianceHistory()` directly; drop union props and dead `else` branches; surface history errors cleanly.
2. **Consolidate Chore Modals & Views**:
   - Merge `CreateChoreModal.tsx` + `EditChoreModal.tsx` → single `ChoreFormModal.tsx` (create/edit modes, `<Modal>`, `<ErrorBanner>`, `<FormField>`, `<ConfirmDialog>` for delete).
   - Migrate `ChoreLogModal.tsx` & `ChoreSwapModal.tsx` onto `<Modal>`, `<ErrorBanner>`, `<FormField>`.
   - Move `ChoreSwapModal` & edit `ChoreFormModal` ownership into `ChoreDutyView.tsx` (removing `swapSource`/`editingChore` and prop drilling from `App.tsx`).
   - Drop dual-mode union props & silent no-op callbacks on `ChoreDutyView.tsx` and `UpForGrabsPool.tsx` — views call `useChores()` & `useMembers()` directly while `ChoreCard.tsx` remains pure and prop-driven.
   - Replace all 3 `window.confirm()` calls (`ChoreCard.tsx:122`, `SettingsView.tsx:95`, `EditChoreModal.tsx:60` → `ChoreFormModal.tsx`) with `<ConfirmDialog>`.
   - **Mutation Error Channel**: modal forms catch rejections → inline `<ErrorBanner>` (preserving user input); inline card/rotation actions catch rejections → `<Toast>`. Zero unhandled rejections or silent failures.
3. **Settings Member Admin, Header & Single Audio/Theme**:
   - Wrap app root in `<ThemeProvider>`, `<AudioProvider>`, `<ToastProvider>` (`App.tsx` / `main.tsx`).
   - Switch `Header.tsx`, `SettingsView.tsx`, `ChoreCard.tsx`, `ChoreDutyView.tsx`, `ApplianceCard.tsx`, `App.tsx` to `useAudio()`, `useTheme()`, and `useCopyToClipboard()`; **stop double-firing audio & confetti** in components (audio plays once from hook `onSuccess`!).
   - In `SettingsView.tsx`: add **Household Members list** backed by `useMembers()` with admin-only **Remove Member** button (using `<ConfirmDialog>`, disabling self-delete and last-admin delete to match Iteration 1 backend guards) and remove stale `useState(household.invite_code)` copy.
4. **Warm Minimalist Design Alignment (`INTENT.md` §5, `DESIGN.md`)**:
   - Modernize `Onboarding.tsx` off deprecated Moleskine/Kraft/Leather skeuomorphic covers to Warm Minimalist Functionalism while preserving all 3 auth flows (Create, Join, Login) and using `useTheme()`.
   - Delete dead `RubberStampBadge.tsx` (+ export from `stationery/index.ts` and `RubberStampBadge.test.tsx`).
   - Deduplicate DJB2 hash in `IdentitySticker.tsx` and pass real member glyphs from callers (instead of defaulting everyone to `'🌿'`).
   - Fix identical `card`/`sheet` variants in `PaperCard.tsx`.
   - Remove aliased `font-serif` usage across components (`Plus Jakarta Sans` / `JetBrains Mono` per `DESIGN.md` §7).
   - Replace raw emojis in action buttons (e.g. `ChoreDutyView.tsx:198,211`) with `lucide-react` icons.
   - Delete legacy `soundEngine.ts` & `soundEffects.ts` (and their superseded tests once `audioService.test.ts` covers them).
   - **Preserve** `ScribbleCheckbox`, `TallyCounter`, `StatusStamp`, `IdentitySticker`, `confetti.ts`, and `framer-motion` spring physics.

#### Intent & Spec Invariants Preserved
- All chore, swap, log, reassignment, rotation, appliance, settings, push, wake-lock, and onboarding user flows work identically with improved clarity, accessibility, and zero silent failures.
- Re-shuffle / Pause rotation buttons remain visible to all household members (Decision 1).
- `DESIGN.md` 60-30-10 Warm Minimalism applied consistently across every screen, including `Onboarding.tsx`.

#### Verification Criteria
- Zero `window.confirm()` calls, zero `RubberStampBadge` references, zero `soundEngine`/`soundEffects` imports, zero `font-serif` drift, and zero dual-mode union props in `ApplianceDashboard`/`ChoreDutyView`/`UpForGrabsPool`.
- All 7 modals use `<Modal>` (`role="dialog"`, `aria-modal`, `Escape`, focus trap).
- Settings displays household members (incl. 0-chore members) and enforces admin-only delete with disabled self/last-admin guards.
- Standard Verification Gate passes (updating tests affected by `window.confirm` → `<ConfirmDialog>`, single audio engine, and `renderWithProviders` where needed).
- *(Optional, when `graphify` CLI is available)*: run `/graphify --update` at end of Phase 2.
- **Suggested Commit**: `refactor(ui): decompose appliance/chore components, consolidate modals, and align with DESIGN.md`

---

### Iteration 9 (Phase 3) — Test Architecture, Coverage Hardening & Living Doc Sync

**Goal**: Eliminate test setup duplication, remove stale IoT/sensor-webhook tests left from `6a57c5b`, fill all backend & frontend coverage blind spots, and sync living docs with `HEAD`.

#### Parallel Tracks (Disjoint File Ownership)
- **Backend Test Track**: `backend/tests/conftest.py`, `backend/tests/test_websockets.py`, `backend/tests/test_e2e_simulation.py`, plus test files migrated to shared factory fixtures (`make_household`, `make_member`, `make_chore`, `make_appliance`).
- **Frontend Test Track**: `frontend/src/test/factories.ts` *(new)*, `frontend/src/test/renderWithProviders.tsx` *(new)*, `frontend/src/hooks/useChores.test.ts` *(new)*, `frontend/src/hooks/useAppliances.test.ts` *(new)*, `frontend/src/hooks/useMembers.test.ts` *(new)*, `frontend/src/api/client.test.ts` *(new)*, `frontend/src/utils/time.test.ts` *(new)*, `frontend/src/components/ChoreFormModal.test.tsx` *(new)*, `frontend/src/components/AddApplianceModal.test.tsx` *(new)*, `frontend/src/components/ChoreSwapModal.test.tsx` *(new)*, `frontend/src/components/ChoreLogModal.test.tsx` *(new)*, `frontend/src/components/CycleDurationModal.test.tsx` *(new)*, updates to `Header.test.tsx`, `SettingsView.test.tsx`, `ChoreCard.test.tsx`, `ChoreDutyView*.test.tsx`, `UpForGrabsPool.test.tsx`, `ApplianceDashboard.test.tsx`, `stationery.test.tsx`.
- **Housekeeping Track** *(after both test tracks pass)*: `docs/handoff.md`, `ROADMAP.md` *(mark Phase 0 complete)*.

#### Concrete Changes
1. **Backend Test Architecture**:
   - Add `make_household`, `make_member`, `make_chore`, `make_appliance` async factory fixtures to `backend/tests/conftest.py` (reducing 104 duplicated `POST /api/v1/households` calls).
   - Unify `MockWebSocket` helper across `test_websockets.py` and `test_e2e_simulation.py`.
   - Remove/rewrite stale smart-plug sensor-webhook tests (`test_websockets.py:118-147`, `test_e2e_simulation.py:33,36,267-281`).
   - Verify any remaining uncovered Phase 0–2 behaviors have focused regression tests: `UnitOfWork` atomicity, `timer_sweeper` idempotency, `lazy="raise"` enforcement, login rate limit + uniform `401`, WS ticket auth + `disconnect_member`.
   - *(Note: repo currently has no `.github/workflows/`; do not add CI config unless requested, just document recommended PostgreSQL 16 test invocation.)*
2. **Frontend Test Architecture**:
   - Add `frontend/src/test/factories.ts` & `frontend/src/test/renderWithProviders.tsx` wrapping `<QueryClientProvider>`, mocked `<AuthContext>`, `<AudioProvider>`, `<ThemeProvider>`, `<ToastProvider>`.
   - Add tests covering previously untested modules: `useChores`, `useAppliances`, `useApplianceHistory`, `useMembers`, `client.ts`, `utils/time.ts`, `ChoreFormModal`, `AddApplianceModal`, `ChoreSwapModal`, `ChoreLogModal`, `CycleDurationModal`.
   - Update `Header.test.tsx`, `SettingsView.test.tsx` (single `audioService`, member list/delete, live invite code), `ChoreCard.test.tsx` (real `duty_instances_count`), `ChoreDutyView*.test.tsx`, `UpForGrabsPool.test.tsx`, `ApplianceDashboard.test.tsx` (use `renderWithProviders` + pre-seeded query cache rather than legacy callback props).
   - Deduplicate `stationery.test.tsx` (remove obsolete `RubberStampBadge` suite and redundant checks already in primitive-specific tests).
3. **Final Housekeeping**:
   - Optional safe cleanup of unused UI-side `clean_needs_emptying` branches once all tests assert canonical `needs_attention` (keep read-only server normalization intact unless specs are updated).
   - Update `docs/handoff.md` and `ROADMAP.md` Phase 0 status; record `graphify-out/` staleness in `docs/handoff.md` (run `/graphify --update` only when `graphify` CLI is available).

#### Verification Criteria
- Full backend `pytest` passes with `PRAGMA foreign_keys=ON` and zero stale sensor-webhook tests.
- Full frontend `vitest` and `npm --prefix frontend run build` pass with zero TypeScript errors and zero skipped/broken legacy tests.
- `docs/handoff.md` updated with completed Phase 0–3 status and `graphify-out/` freshness note.
- **Suggested Commit**: `test: add shared factories, close coverage gaps, remove stale webhook tests, and sync handoff`

---

## 5. Rollout, Migration & Risk Notes

| Risk Area | Mitigation Baked Into Plan |
| :--- | :--- |
| **DB migration `0004` on populated PostgreSQL** | Pre-deduplication SQL runs *before* adding `uq_chore_assignment_week` and `push_subscriptions.endpoint` unique constraint. `0003.downgrade()` rewritten to convert `needs_attention`/`clean` back to `clean_needs_emptying`. |
| **IP rate limiting behind nginx** | `nginx.conf` `X-Forwarded-For` + `Dockerfile` `--proxy-headers` explicitly placed in Iteration 3 Ops track before/alongside `login_member` rate limiting, keyed on `(household_key, nickname)` + forwarded IP. |
| **In-memory WS tickets / rate limiter / timer sweeper** | Documented single-worker (`--workers 1`) deployment matching `INTENT.md` §3 self-hosted single-node model. Clean `EventPublisher` Protocol seam remains ready if multi-worker Redis/MQTT is ever promoted later. |
| **Breaking `ChoreLog.actor_member_id` nullability & `log_type`** | Backend schema, migration `0004`, TS type, and `ApplianceDashboard.tsx:231-244` `"Former Member"` fallback ship together in Iteration 1; `ChoreLog.log_type` prevents Iter 2 swap logs from inflating `duty_instances_count`. |
| **Isolated push dispatch in SQLite tests** | `EventPublisher` / `dispatch_push_isolated()` accept an injectable `session_factory` overridden in `conftest.py` so `BackgroundTasks` push tests hit the in-memory test DB deterministically. |
| **WS `setQueriesData` before `/up-for-grabs` removal** | Iter 6 uses `setQueriesData({ queryKey: ['chores', 'assignments'] }, ...)` for keyed week queries and keeps invalidating `['chores', 'up-for-grabs']` until Iter 7 drops that second query. |
| **Dual audio removal breaking intermediate commits** | `audioService` lands in Iteration 7 with optional compatibility re-exports; old `soundEngine.ts`/`soundEffects.ts` are deleted only in Iteration 8 after every caller migrates. |
| **Regression during `lazy="raise"` flip** | Flipped one ORM model at a time inside Iteration 5, gated by full `pytest` after each model. |
| **Spec drift on Decisions 1 & 2** | Rotation stays `get_current_member` (Decision 1) and `NicknameConflictError` stays HTTP `400` (Decision 2). Neither changes existing contracts without a dedicated future OpenSpec change. |

