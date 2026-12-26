# Architecture Review & Refactoring Report — Household Coordination App

> **Repository**: `sabetsain/chore-tracking`  
> **Audited Commit**: `bf29429` (`Merge branch 'main' into agent/mobile-refactor`)  
> **Review Status**: Iteration 3 — **Approved** (`arch-critic` `#12`, 2026-12-26)  
> **Audit Inputs**: Backend Audit (`#5`), Frontend Audit (`#6`), `arch-critic` Reviews 1–2 (`#8`, `#10`), direct source verification, `graphify-out/GRAPH_REPORT.md`, `openspec/`, `DESIGN.md`, `ROADMAP.md`  
> **Scope Constraint**: Read-only codebase audit; no application source files modified in `backend/` or `frontend/`.

---

## 1. Executive Summary & Architectural Health Scorecard

The recent `architectural-deepening` refactor (`6a57c5b`) delivered meaningful structural progress: routers were thinned (`auth.py` 31 lines, `members.py` 37, `households.py` 41, `appliances.py` 61, `chores.py` 89), `App.tsx` shrank to 76 lines, speculative IoT sensor-event ingestion was pruned, and chore card rendering was unified into `ChoreCard.tsx`.

However, code inspection across both stacks — refined through two adversarial review rounds (`#8`, `#10`) — surfaced **critical data-integrity, state-machine, transaction, and security defects** alongside unfinished refactoring seams:

1. **Critical Data-Loss, Lockout & Deadlock Bugs**:
   - **Silent history erasure on member deletion**: `Member.chore_assignments` (`models.py:122`) sets `cascade="all, delete-orphan"`, contradicting `ChoreAssignment.member_id`'s SQL FK `ondelete="SET NULL"` (`models.py:220`). Deleting a member hard-deletes their assignments instead of returning them to Up-For-Grabs; `Member.chore_logs` (`models.py:134`) + `ondelete="CASCADE"` (`models.py:282`) wipes audit history.
   - **Admin lockout**: `household_service.delete_member()` (`L263-283`) has no self-deletion or last-admin guard, and no role-promotion endpoint exists.
   - **Appliance state-machine deadlock**: `ApplianceCreate`/`ApplianceUpdate` (`schemas.py:169-186,226-243`) accept duplicate states in `cycle_steps`, causing `steps.index(target)` (`models.py:396`) to make steps unreachable or deadlock `transition_appliance_state` (`appliance_service.py:110`).
2. **Domain Logic Consolidated into Monoliths, Double-Commits & Shallow Shims**:
   - `chore_service.py` grew to **858 lines** with 9× duplicated household-scoped assignment lookups, 4× duplicated eager-load fetches, 2× duplicated LPT rotation loops, a **double-commit window** in `create_chore` (`L210` + `L155`), and a redundant `get_up_for_grabs_chores` query (`L304-317`). `routers/push.py` (76 lines) bypasses services entirely.
   - 5 copy-pasted `APIRoute` subclasses wrap 12 bare `Exception` classes. Frontend hooks (`useAppliances.ts`, `useChores.ts`) wrap 17 React Query mutations in bare `mutateAsync` shims that strip `isPending`/`error`/`variables`.
3. **Real Cross-Stack Contract, Security & Sync Bugs**:
   - Missing `GET /api/v1/members` breaks reassignment (active members with 0 chores disappear from `ChoreDutyView.tsx:86-97`), leaves `['members']` cache dead, and strands `api.deleteMember`.
   - Missing `duty_instances_count` in `ChoreAssignmentOut` breaks continuous-duty tallies.
   - Triple-broken `sw.js` push action handler (`applianceId` missing, `PATCH` vs `POST`, `{ state }` vs `{ to_state }`, no JWT); dead server-side timer completion push (`push_service.py:109-132`) leaves `ApplianceCard.tsx:178`'s client `setInterval` unable to fire alerts when tabs close.
   - 30-day JWT passed in WebSocket query string (`?token=<jwt>`), pre-`accept()` close returning HTTP 403/code `1006` (breaking client close-code handling), `login_member` 404-vs-401 enumeration with zero rate limiting on 4-digit PINs, unvalidated IANA timezones, and conflicting `icon` ↔ `type` precedence.
   - Dual audio engines (`soundEngine.ts` vs `soundEffects.ts`) with inverted persistence keys and double-firing sounds across hooks and components.
4. **High Migration Friction for `ROADMAP.md`**: Phase 2 (Culinary & Smart Pantry Engine), Phase 3 (Digital Kitchen Bench), Phase 4 (Chore Economics & Proof), and Phase 5 (Ambient Hardware / E-Ink IoT) will amplify every current flaw unless the structural blueprints in §8 are landed first.

### Architectural Health Scorecard

| Dimension | Iter 1 | Iter 2 | Iter 3 | Rating | Key Driver |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Backend Layering & Service Depth** | 6 / 10 | 5.5 / 10 | **5.5 / 10** | Needs Work | Thin routers after `6a57c5b`, but `chore_service.py` (858 lines) is monolithic with double-commits, `push.py` bypasses services, and `GET /api/v1/members` is missing. |
| **Frontend Component & Hook Design** | 5 / 10 | 4.5 / 10 | **4.5 / 10** | Needs Work | `App.tsx` is clean (76 lines), but `ApplianceCard` (539) & `AddApplianceModal` (501) are God components, modal ownership is split across `App`/`ChoreDutyView`, and `AuthContext` double-fetches `getMe()`. |
| **Cross-Stack Contract Integrity** | 4 / 10 | 3.5 / 10 | **3.5 / 10** | Weak | Missing `DELETE /appliances/{id}`, missing `GET /members`, missing `duty_instances_count`, broken `sw.js` push contract, conflicting `icon`/`type` precedence, pre-`accept()` WS close masking `1008`, untyped `str` enums. |
| **DRY / Duplication Hygiene** | 4 / 10 | 4 / 10 | **4 / 10** | Weak | 5× `APIRoute` subclasses, 9× assignment lookup, redundant `/up-for-grabs` query, 2× audio engines, ~90% cloned chore modals, 7× ad-hoc modals, 8× error banners, 104× test setup calls. |
| **Data Integrity, Auth & Concurrency** | 4 / 10 | 3 / 10 | **3 / 10** | Critical | ORM `delete-orphan` wipes assignments on member delete, no last-admin guard, duplicate-step cycle deadlock, WS JWT in URL, PIN brute-force/enumeration, missing unique constraints, no `rollback()`/`pool_pre_ping`/`dispose()`, un-cleared query cache on logout. |
| **Design System & Accessibility (`DESIGN.md`)** | 4 / 10 | 4 / 10 | **4 / 10** | Weak | Zero `role="dialog"`/`Escape`/focus-trap across 7 modals, native `window.confirm()`, 31× aliased `font-serif`, skeuomorphic `Onboarding`, placeholder 70-byte PWA icons. |
| **Test Architecture & Confidence** | 5 / 10 | 4.5 / 10 | **4.5 / 10** | Needs Work | Zero tests for `useChores`, `useAppliances`, `client.ts`, 4 modals; SQLite lacks `PRAGMA foreign_keys=ON`; tests codify dual-audio, fake `duty_instances_count`, and nonexistent `['members']`. |
| **Overall Architectural Health** | 4.6 / 10 | 4.1 / 10 | **4.1 / 10** | **Critical Debt** | Solid MVP foundation recently improved; Blueprints in §8 now include full `UnitOfWork`, background push, WS resync, `nginx` proxy ordering, and SQLite FK enforcement. |

---

## 2. Knowledge Graph & Module Boundary Overview (`graphify-out`)

### Graph Freshness & Drift Note
`graphify-out/GRAPH_REPORT.md:14` lists `Built from commit: 68f68e5f` (4 commits behind `HEAD` `bf29429`). Checking git history confirms commit `6a57c5b` (*"feat: architectural deepening and domain service consolidation"*) **did** refresh `graphify-out/` before committing, so the header records its parent commit (`68f68e5f`). The graph is still missing subsequent commits `01ee2b7` (Postgres port 5433), `84f2009` (archived OpenSpec specs), and merge `bf29429`. Run `/graphify --update` after each refactoring phase.

### Corpus & Structural Metrics (from `GRAPH_REPORT.md`)
- **Scale**: 216 files, ~131,775 words, 1,463 nodes, 2,898 edges across 121 communities (90% `EXTRACTED`, 10% `INFERRED` at avg confidence 0.94; zero import cycles reported).
- **God Nodes (Top Connectivity)**:

| Rank | Node | Edges | Layer | Architectural Implication |
| :---: | :--- | :---: | :--- | :--- |
| 1 | `Member` | 78 | Backend ORM | Cross-community bridge (betweenness `0.028`). Outgoing `lazy="selectin"` amplifies queries; `cascade="all, delete-orphan"` (`models.py:122,134`) causes silent data loss on delete. |
| 2 | `ChoreAssignment` | 37 | Backend ORM | Central workflow entity (betweenness `0.011`) bridging chore CRUD, completion, swap, unclaim, pool, and rotation suites. |
| 3 | `Household` | 33 | Backend ORM | Root tenant scope; eagerly loads members, chores, appliances, and push subscriptions. |
| 4 | `Chore` | 32 | Backend ORM | Template definition tightly coupled to weekly assignment lifecycle. |
| 5 | `react` | 30 | Frontend | Core hub (betweenness `0.007`) connecting `types`, `ChoreCard`, `App`, `client`, `pushNotifications`. |
| 6 | `vitest` | 25 | Frontend Tests | High fan-in reflecting widespread inline mocking. |
| 7 | `Appliance` | 23 | Backend ORM | State machine entity with hardcoded 5-slot step schema. |
| 8 | `PushSubscription` | 22 | Backend ORM | Connects `models` to `push.py` router (missing service boundary) and `push_service.py`. |
| 9 | `@testing-library/react` | 21 | Frontend Tests | UI test hub across 16+ test files. |

### Key Community Boundaries & Size Distribution (Verified via `wc -l`)

| Stack | Module / File | Lines | Role / Boundary Assessment |
| :--- | :--- | :---: | :--- |
| **Backend** | `backend/app/services/chore_service.py` | 858 | **Overloaded monolith**: templates, assignments, logs, swaps, LPT rotation, double-commits, WS/push. |
| **Backend** | `backend/app/models.py` | 483 | 7 ORM models, 25 `lazy="selectin"` relationships, cascade/FK contradiction. |
| **Backend** | `backend/app/schemas.py` | 343 | Redundant fields, duplicate validators, missing duplicate-step & IANA TZ validation, untyped `str` enums. |
| **Backend** | `backend/app/services/appliance_service.py` | 337 | Cohesive intent, duplicated commit/log/broadcast blocks, conflicting `icon`/`type` precedence. |
| **Backend** | `backend/app/services/household_service.py` | 283 | Missing last-admin/self-delete guard, missing invite-code WS broadcast, login enumeration. |
| **Backend** | `backend/app/services/push_service.py` | 133 | Missing subscription CRUD, dead timer functions, sync `pywebpush`, mid-loop `commit()`. |
| **Backend** | `backend/app/routers/{auth,members,households,appliances,chores}.py` | 31–89 | Thin adapters; duplicate `APIRoute` subclasses; `members.py` lacks `GET /api/v1/members`. |
| **Backend** | `backend/app/routers/push.py` | 76 | **Boundary violation**: bypasses service layer & `APIRoute`. |
| **Backend** | `backend/app/websocket.py` | 82 | Household-only `active_connections` (`dict[UUID, set[WebSocket]]`); pre-`accept()` `1008` close. |
| **Backend** | `backend/app/database.py` | 28 | Missing `pool_pre_ping`, `pool_recycle`, explicit `rollback()` on exception. |
| **Frontend** | `frontend/src/components/ApplianceCard.tsx` | 539 | **God component**: state machine + icon registry + 1Hz timer + modal + API fallback. |
| **Frontend** | `frontend/src/components/AddApplianceModal.tsx` | 501 | **God component**: presets + step editor + validation + modal shell. |
| **Frontend** | `frontend/src/components/SettingsView.tsx` | 452 | Mixed household settings, invite code, sound, theme, push, away status, **Log Out** (no member list/deletion UI). |
| **Frontend** | `frontend/src/components/ChoreCard.tsx` | 407 | Unified card with duplicated audio/confetti triggers & raw emojis. |
| **Frontend** | `frontend/src/components/ChoreDutyView.tsx` | 391 | 19-prop dual-mode container, scrapes members from assignments, owns Create/Log modals. |
| **Frontend** | `frontend/src/components/Onboarding.tsx` | 372 | Legacy skeuomorphic covers, unpersisted dark-mode toggle. |
| **Frontend** | `frontend/src/utils/soundEngine.ts` | 366 | Legacy audio engine overlapping `soundEffects.ts` (74 lines). |
| **Frontend** | `frontend/src/hooks/useChores.ts` | 283 | 13 pass-through wrappers, redundant `/up-for-grabs` query, dead `['members']` invalidation, closure bug. |
| **Frontend** | `frontend/src/api/client.ts` | 273 | Unexported `ApiError`, polymorphic params, 4 dead methods. |
| **Frontend** | `frontend/src/hooks/useHouseholdWebSocket.ts` | 102 | JWT in URL, blind invalidation, `NodeJS.Timeout`, leaked timeout ref, no heartbeat. |
| **Frontend** | `frontend/src/App.tsx` | 76 | Thin orchestrator, compressed formatting, split modal ownership, missing `refreshMe()` on regen code. |

---

## 3. Shallow Interfaces & Pass-Through Abstractions

Applying John Ousterhout's *deep vs. shallow module* lens (a deep module offers a simple interface hiding substantial complexity; a shallow module adds indirection without hiding complexity):

### 3.1 Backend Shallow Layers & Dead Abstractions

| Finding | Location | Evidence & Architectural Impact |
| :--- | :--- | :--- |
| **5× copy-pasted `APIRoute` exception mappers** | `routers/appliances.py:15-27`, `routers/auth.py:12-24`, `routers/chores.py:18-30`, `routers/households.py:14-26`, `routers/members.py:13-21` | Bespoke `APIRoute` subclasses solely to map exceptions to `HTTPException`. `AuthRoute` catches raw `ValueError` (L22). `HouseholdRoute` (L22-23) maps `NicknameConflictError` to **HTTP 400** (not 409). 12 bare `class *Error(Exception)` classes lack a common base hierarchy. |
| **Missing service boundary in Push** | `routers/push.py:25-76` | Bypasses both `services/` and `APIRoute`, executing raw SQLAlchemy queries and `db.commit()` (L59, L75) inside route handlers. |
| **Redundant `get_up_for_grabs_chores` endpoint query** | `chore_service.py:304-317` | Calls `get_weekly_assignments()` and filters in Python, so every page load/WS invalidation triggers **2× identical DB queries + 2× `selectin` storms**. |
| **Shallow `_resolve_household` shim** | `chore_service.py:77-83`, `routers/chores.py:37,40,43` | Accepts `Union[Household, uuid.UUID]` purely because callers pass `m.household_id`. |
| **Redundant `SELECT` in `get_me`** | `household_service.py:220-239`, `models.py:115-117` | Queries `Household` explicitly despite `Member.household` already being eagerly loaded (`lazy="selectin"`). |
| **Utility leaking HTTP transport** | `security.py:48-57`, `websocket.py:60` | `decode_access_token()` raises FastAPI `HTTPException` (`headers={"WWW-Authenticate": "Bearer"}`), forcing non-HTTP caller `websocket.py:60` into broad `except Exception`. |
| **Dead code & unimplemented spec stubs** | `appliance_service.py:25`, `push_service.py:109-132`, `security.py:2,20`, `models.py:19`, `requirements.txt:10`, `chore_service.py:472,513` | `AppliancePermissionError` is imported/caught but never raised. `create_appliance_timer_payload`/`notify_household_appliance_timer_complete` have zero callers despite `openspec/specs/appliance-tracking/spec.md:66-70` requiring timer-completion push alerts (resolved explicitly in §8 Blueprint 1.4). Unused `pwd_context`, `string`, `PG_UUID`, `passlib[bcrypt]`. Unused `current_member` params in `reassign_chore` & `swap_chore`. |
| **Unnecessary deferred imports** | `chore_service.py:157,689` | Defers `notify_member_chore_assignment` import though `push_service.py` only imports `app.config` and `app.models` (zero cycle). |

### 3.2 Frontend Shallow Wrappers & Legacy Compatibility Shims

| Finding | Location | Evidence & Architectural Impact |
| :--- | :--- | :--- |
| **17 pure pass-through mutation wrappers** | `useAppliances.ts:78-90` (4), `useChores.ts:240-278` (13) | Each does `async (...) => { await xMutation.mutateAsync(...); }`. Strips React Query's `isPending`, `error`, and `variables`, forcing every component/modal to duplicate local `loading`/`error` state. |
| **Bypassed query cache (`fetchHistory`)** | `useAppliances.ts:90` | Returns raw `api.getApplianceHistory(id)` promise instead of a query hook — no caching, deduplication, or invalidation. |
| **Dual-mode union props & silent no-ops** | `ApplianceDashboard.tsx:23-35,46-65,105-121,277-291`; `ChoreDutyView.tsx:20-44,73-84,378-389`; `UpForGrabsPool.tsx:8-13,23-30,100-110` | Accepts BOTH domain objects and raw arrays + callbacks. `ApplianceDashboard.tsx:105-109,117-121` contain dead `else` branches. `ChoreDutyView.tsx` has a **19-prop interface** defaulting missing callbacks to silent no-op `async () => {}`. Connected wrappers spread `<View domain={domain} {...props} />`, risking `domain={undefined}` override. |
| **Shallow/overloaded API client** | `api/client.ts:17,109-112,117,134-160,223-224,232-235,257-266` | `ApiError` is unexported. `updateApplianceState` takes polymorphic `timerDurationMinutesOrForce?: number \| boolean \| null`. `createAppliance` has a redundant union. `subscribePush` accepts two payload shapes and returns `any`. Four methods (`deleteAppliance`, `deleteMember`, `listChores`, `getChoreLogs`) have zero production callers. |
| **Dead components, hooks & dependencies** | `RubberStampBadge.tsx:1-120`, `AuthContext.tsx:113-130`, `soundEngine.ts:319-362`, `package.json:14,22`, `PaperCard.tsx:34-35` | `RubberStampBadge` superseded by `StatusStamp`. `useAuthSafe` and `playChimeSound()` have zero callers. `@use-gesture/react` and `tailwind-merge` are unused (`clsx` used without `tailwind-merge`). `PaperCard` `card` and `sheet` variants are identical. |
| **Currently dead `['members']` invalidations** | `useChores.ts:203,215,227`, `useHouseholdWebSocket.ts:58,65` | Invalidates `['members']`, which no `useQuery` populates — because `GET /api/v1/members` doesn't exist yet (see §5.2). |

---

## 4. Code Duplication & Copy-Paste Hotspots

### 4.1 Backend Duplication

| Hotspot | Locations | Scope |
| :--- | :--- | :--- |
| **Assignment-by-household lookup** | `chore_service.py`: `claim_chore` (326-337), `unclaim_chore` (359-370), `complete_chore` (402-413), `uncomplete_chore` (438-449), `reassign_chore` (475-486), `swap_chore` (519-543, ×2), `log_duty` (571-582), `get_chore_logs` (605-616) | **9 copies** (~12 lines each ≈ 108 lines) |
| **Weekly assignment fetch w/ `selectinload` + `populate_existing`** | `chore_service.py:161-177, 704-720, 758-774, 842-858` | **4 copies** |
| **Active chores + members + existing assignments setup** | `chore_service.py:94-122, 639-663, 786-810` | **3 copies** |
| **LPT bucket apply loop** | `chore_service.py:665-685` vs `812-827` | **2 copies** |
| **Appliance state-log + timer clear + commit + WS broadcast** | `appliance_service.py:133-158, 185-205, 254-276` | **3 copies** |
| **Cycle step validation & normalization** | `schemas.py:164-206` vs `222-244` | **2 copies** (18-line block) |
| **`next_state` & legacy alias shim (`clean_needs_emptying`)** | `models.py:387-397`, `schemas.py:271-283`, `appliance_service.py:101-108,160` | **4 copies** (plus 4+ frontend files) |
| **Default appliance presets (`dishwasher`, `washer`, `dryer`)** | `schemas.py:188-205`, `appliance_service.py:297-337`, `0003_custom_appliance_engine.py:60-89` | **3 copies** |
| **`icon` ↔ `type` aliasing (with conflicting precedence)** | `schemas.py:166-167,224-225` vs `appliance_service.py:51,221-222` | **4 sites** (see §5.2 #5) |
| **`MemberOut` fields in `MemberMeOut`** | `schemas.py:33-42` vs `45-55` | 7 duplicated fields instead of subclassing |
| **Invite-code retry loop & JWT payload construction** | `household_service.py:40-49,156-166` (×2); `78-84,130-136,204-210` (×3) | **5 duplicated blocks** |
| **Push subscription query + dispatch loop** | `push_service.py:81-92, 95-106, 121-132` | **3 copies** |
| **Alembic async/sync loop fallback** | `alembic/env.py:92-103` vs `107-118` | **2 copies** |

### 4.2 Frontend Duplication

| Hotspot | Locations | Scope & Concrete Bugs |
| :--- | :--- | :--- |
| **Dual audio engines (`soundEngine.ts` vs `soundEffects.ts`)** | `utils/soundEngine.ts` (366 lines, `chores_sound_enabled`, default OFF) vs `utils/soundEffects.ts` (74 lines, `chores_audio_muted`, default ON) | Two `AudioContext` instances, inverted persistence keys, duplicated bootstrap (`26-48` vs `27-43`). `soundEngine.ts` copies white-noise/filter/gain boilerplate **5×** (`93-119,137-163,191-218,236-262,280-309`; only 2 call `noise.stop()`). `triggerHaptic()` runs *before* checking `isEnabled`. `Header.tsx:30-36` & `SettingsView.tsx:55,121-129` sync both in unshared state. |
| **Double-firing sounds & confetti** | `ChoreCard.tsx:76-77,88-89,100-101,112,123,131` + `useChores.ts:75,81-86,93-94,104,114-115,131,187`; `ChoreDutyView.tsx:130,141,152` + `useChores.ts:197,209,221`; `EditChoreModal.tsx:43,68` + `useChores.ts:187`; `ApplianceCard.tsx:215,228` + `useAppliances.ts:43` | Every primary action fires audio twice — once in component, once inside hook `mutationFn` (even if API fails). |
| **Chore modals clone** | `CreateChoreModal.tsx:45-207` (208 lines) vs `EditChoreModal.tsx:78-254` (255 lines) | **~90% identical** JSX/form/state/validation; differs only in labels, initial state, sound calls, and optional delete button (`EditChoreModal.tsx:219-231`). |
| **7 ad-hoc modal shells** | `CreateChoreModal`, `EditChoreModal`, `ChoreLogModal`, `ChoreSwapModal`, `AddApplianceModal`, `ApplianceDashboard:171-264`, `ApplianceCard:435-534` | No shared `<Modal>` primitive. `AddApplianceModal.tsx:217` returns `null` *before* `<AnimatePresence>`, breaking exit animations. |
| **Rotation mutation `onSuccess`** | `useChores.ts:195-229` | 3 identical `onSuccess` handlers. |
| **Stamp primitive duplication** | `RubberStampBadge.tsx:24-116` vs `StatusStamp.tsx:27-129` | Identical labels, rotations, sizes, color switches, and `role="status"` motion span. |
| **DJB2 hash loop** | `IdentitySticker.tsx:28-36` vs `38-47` | Duplicate hash function; all 5 callers omit `glyph`, rendering `'🌿'` for all roommates. |
| **Clipboard copy w/ uncleaned `setTimeout`** | `Header.tsx:38-46` vs `SettingsView.tsx:67-75` | Risks state updates after unmount. |
| **Unpersisted dark-mode toggle** | `Onboarding.tsx:58-63,85-90` vs `SettingsView.tsx:56-61,131-136` | Direct `classList` mutation, no `localStorage`, no shared context. |
| **Error banners & missing primitives** | 8 components (`Onboarding`, `SettingsView`, `UpForGrabsPool`, `AddApplianceModal`, `CreateChoreModal`, `EditChoreModal`, `ChoreLogModal`, `ChoreSwapModal`) | No shared `<Button>`, `<ErrorBanner>`, `<Toast>`, or `<FormField>` despite `DESIGN.md:206-219`. |
| **Appliance step extraction & `computeNextState`** | `ApplianceCard.tsx:44-101`, `AddApplianceModal.tsx:45-55,109-115` | Duplicates backend `schemas.py:181,238,273-283` and `ICON_OPTIONS`. |
| **Design-system drift (`DESIGN.md`)** | 11 components (`font-serif` ×31), `Onboarding.tsx:14-53,137-215`, `index.css:23-32,69-79`, `ApplianceCard.tsx:347`, `ChoreDutyView.tsx:198,211,272`, `ChoreCard.tsx:329` | `font-serif` silently aliases `Plus Jakarta Sans`. `Onboarding` retains Moleskine/Kraft/Leather covers. `ApplianceCard.tsx:347` renders `bg-amber-100 text-accent-ochre` (sage on amber). Raw emojis mixed with `lucide-react`. |

---

## 5. Coupling, God Modules & Cross-Stack Contract Issues

### 5.1 God Modules & Split Ownership
- **`backend/app/services/chore_service.py` (858 lines)**: Combines CRUD, assignments, logs, swaps, LPT rotation math, timezone calculation, `db.commit()` (including double-commit in `create_chore` at `L210` + `L155`), 16 direct `ws_manager.broadcast()` calls, and push alerts.
- **`frontend/src/components/ApplianceCard.tsx` (539 lines)**: Combines state-machine helper, icon/label registries, 1Hz timer interval (`L178`) + audio effect, direct `api.resetAppliance` fallback, card UI, and inline Duration Picker modal.
- **`frontend/src/components/AddApplianceModal.tsx` (501 lines)**: Combines presets/registries, step CRUD/reorder builder (`key={idx}` reorder bug at L362), timer validation (missing `Number.isNaN` guard at L459), payload normalization, and modal shell.
- **`frontend/src/components/SettingsView.tsx` (452 lines)**: Combines invite-code regeneration (stale `useState(household.invite_code)` at L51), sound toggles, theme toggle, push subscription, away status, and **Log Out** (`L439-449`). Has **no member list and no member deletion UI** — `api.deleteMember` is completely unwired.
- **Split chore modal ownership**: `App.tsx:60-61` owns `ChoreSwapModal` & `EditChoreModal` (forcing `onOpenSwap`/`onEditChore` prop drilling through `ChoreDutyView`), while `ChoreDutyView.tsx:359-373` owns `ChoreLogModal` & `CreateChoreModal`.

### 5.2 Cross-Stack Type & Contract Drift

| # | Contract Area | Frontend | Backend | Impact |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`GET /api/v1/members` missing** | `ChoreDutyView.tsx:86-97` scrapes members from `assignmentList`; `['members']` invalidation is a no-op; `api.deleteMember` (`client.ts:109-112`) is dead | Absent from `routers/members.py:1-38` | Active roommates with 0 assigned chores (new joiners, paused rotation) **cannot be selected in Reassign dropdown**; blocks member admin UI in Settings. |
| 2 | **`DELETE /appliances/{id}`** | `api.deleteAppliance` (`client.ts:157-160`) | Absent from `routers/appliances.py:32-59` | Guaranteed HTTP 405 if ever called. |
| 3 | **`duty_instances_count`** | `types/index.ts:123`, `ChoreCard.tsx:271` (`TallyCounter`) | Missing from `ChoreAssignmentOut` (`schemas.py:109-121`) | Continuous-duty tally marks permanently render `0` (or `1` when completed). |
| 4 | **Push action handler (`sw.js`) & background timers** | `sw.js:35,49,52-56`: reads `data.applianceId`, sends `PATCH` `{ state: 'empty' }`, **no `Authorization` header**, swallows errors; `ApplianceCard.tsx:178` runs timer in-tab only | `push_service.py:20-23,114-116`: sends `data: { type, appliance_name }`; route requires `POST` `{ to_state: 'empty' }` + Bearer JWT; `notify_household_appliance_timer_complete` has 0 callers | OS notification "Mark Empty" button is non-functional; closing the tab prevents timer-completion alerts (`appliance-tracking/spec.md:66-70`). |
| 5 | **Appliance `type` / `icon` names & precedence** | `AddApplianceModal.tsx:47,49,60,67` saves `'washing machine'` & `'pot'`; sends both `type` and `icon` | `schemas.py:188,195` expects `'washer'`/`'dishwasher'`; `schemas.py:224-225` prefers `type` over `icon`, while `appliance_service.py:51,221-222` flips precedence to **`data.icon or data.type`** | Preset mismatch **and** silent overwrite of `type="dishwasher"` with `icon="pot"`. |
| 6 | **Redundant wire payload** | `AddApplianceModal.tsx:191-204` sends BOTH `type` & `icon`, AND `cycle_steps` & `state_step_1..5` | `schemas.py:153-160,211-218` mirrors both | Double source of truth complicates `ROADMAP.md` §2 state graphs. |
| 7 | **Push subscribe payload** | `client.ts:257-266` accepts dual shapes, returns `any` | `schemas.py:316-320` allows `p256dh_key`/`auth_key` OR `keys: {p256dh, auth}`, pushes validation into `routers/push.py:31-38` | Runtime validation fragility & missing type safety. |
| 8 | **Unconstrained enums & WS close codes** | `client.ts:237,243` uses `completion_type: string`, omits `is_active`; `types/index.ts:120,122,126` declares unused `'skipped' \| 'swapped'` & `completed_by_member`; `types/index.ts:138-142` defines current WS shapes | `schemas.py:39-40,104,116` types `role`, `status`, `completion_type` as bare `str`; `websocket.py:51-73` closes pre-`accept()` with `1008`, yielding HTTP `403` / browser code `1006` | Drift undetected by TS/OpenAPI; client cannot distinguish auth failure from network drop. |
| 9 | **Legacy `clean_needs_emptying`** | `types/index.ts:32`, `useAppliances.ts:71`, `ApplianceCard.tsx:65,113,135`, `StatusStamp.tsx:10,32,43,80` | `models.py:387-397`, `schemas.py:278,292`, `appliance_service.py:101-108,160` | Alias permeates both stacks; with `force=True` can slip past normalization and hit DB `CheckConstraint` (`500`). |
| 10 | **HTTP conflict status & nullable `actor_member_id`** | `types/index.ts:132` expects non-null `actor_member_id: string` | `routers/households.py:22-23` maps `NicknameConflictError` to **HTTP `400`** (not `409`); `schemas.py:129` types `ChoreLogOut.actor_member_id: uuid.UUID` | Explicit migration required when fixing `ChoreLog` FK (`SET NULL`) and adopting `ConflictError` (§8.5). |

### 5.3 ORM, Data Integrity, Concurrency & Schema/Migration Defects
- **CRITICAL — ORM Cascade vs SQL FK Contradiction (`models.py:118-136` vs `218-223,280-285`)**:
  - `ChoreAssignment.member_id` declares `ForeignKey("members.id", ondelete="SET NULL")` (`L220`), intending deleted members' duties to return to Up-For-Grabs. Yet `Member.chore_assignments` sets `cascade="all, delete-orphan"` (`L122`). When `household_service.delete_member()` calls `await db.delete(member_to_delete)` (`L277`), SQLAlchemy **hard-deletes all of that member's `ChoreAssignment` rows** (and cascades to `ChoreLog`) instead of nulling `member_id`.
  - Similarly, `Member.chore_logs` (`L134`) + `ChoreLog.actor_member_id` (`L282`, `ondelete="CASCADE"`) erases household audit history on member removal.
- **CRITICAL — Appliance State Machine Deadlock (`schemas.py:169-186,226-243`, `models.py:387-397`)**:
  - Neither `ApplianceCreate` nor `ApplianceUpdate` rejects duplicate states in `cycle_steps` (e.g., `["running", "running"]` or `["dirty", "running", "dirty"]`). Because `get_next_state()` uses `steps.index(target)` (`L396`), duplicates make later steps unreachable or permanently deadlock `transition_appliance_state` (`appliance_service.py:110`: `"already in state"`).
- **Eager-loading storm (`models.py:55-482`)**: All **25** relationships use `lazy="selectin"`. Every authenticated request runs `get_current_member` (`security.py:94-96`), triggering cascading loads across `Household`, `ChoreAssignment`, `ChoreLog`, `ApplianceStateLog`, and `PushSubscription`.
- **Missing uniqueness constraints (race conditions)**:
  - `ChoreAssignment` (`models.py:206-242`, `0001_initial_schema.py:73-90`): no `UniqueConstraint("chore_id", "week_start_date")` — concurrent `GET /assignments` calls can insert duplicate weekly rows.
  - `PushSubscription.endpoint` (`models.py:470`, `0001_initial_schema.py:146`): no `unique=True`, yet `routers/push.py:40-42` calls `scalar_one_or_none()` (`MultipleResultsFound` → 500).
  - Invite-code generation (`household_service.py:40-49,156-166`): check-then-insert loop lacks `IntegrityError` retry guard.
- **Redundant unique index**: `0001_initial_schema.py:31-33` creates both `uq_household_invite_code` and unique `ix_households_invite_code` (diverging from `models.py:33-35`).
- **Migration `0003` downgrade bug**: `0003_custom_appliance_engine.py`'s **two** `batch_alter_table` blocks (`L21`, `L92`) are intentional and required (add columns → backfill `L56-89` → add `CHECK` constraints). However, `downgrade()` (`L107-125`) fails on populated DBs because it restores `ck_appliance_current_state` without rewriting `'needs_attention'`/`'clean'` rows back to `'clean_needs_emptying'`.
- **Partial update nullability bug**: Shrinking `state_step_3..5` back to `None` works when passing `cycle_steps` (`appliance_service.py:230-232`). Partial clearing only fails for positional `state_step_3..5=None` with `cycle_steps=None`, `default_timer_minutes=None` (`appliance_service.py:225`), and `ChoreUpdate.description=None` (`chore_service.py:254`).
- **Missing IANA timezone validation**: `HouseholdCreate.timezone` (`schemas.py:11`) accepts any 50-char string without `ZoneInfo` validation; reading it in `get_current_week_start()` would throw `ZoneInfoNotFoundError` (500).
- **Unbounded timers & `DELETE /push/unsubscribe` footgun**: `appliance_service.py:124-128` has no upper bound; `ApplianceCard.tsx:223` lacks `max=720`; `routers/push.py:65-76` deletes *all* subscriptions across devices when body is omitted.

---

## 6. Error Handling, State Sync & Transaction Boundaries

### 6.1 Database Engine, Transaction & Side-Effect Coupling (Backend)
- **DB engine & session lifecycle gaps (`database.py:7-28`)**: `create_async_engine` lacks `pool_pre_ping=True` and `pool_recycle`; `get_db()` yields without `try/except: await session.rollback()`; `main.py` lacks a `lifespan` handler calling `await engine.dispose()`.
- **Double-commit partial-failure window (`chore_service.py:210` + `155`)**: `create_chore` commits the new `Chore` at `L210`, then calls `get_or_generate_weekly_assignments()`, which commits again at `L155` and runs `db.expire_all()` (`L156`). If assignment generation fails, the chore stays persisted without its weekly assignment or WS broadcast; `create_chore` avoids `MissingGreenlet` only accidentally via `L165` `selectinload`.
- **Tight coupling to global `ws_manager`**: 22 direct `ws_manager.broadcast(...)` calls inside services (`chore_service.py`: 16, `appliance_service.py`: 4, `household_service.py`: 2) paired with 24 `db.commit()` sites. `websocket.py:10` tracks only `dict[UUID, set[WebSocket]]` (no `member_id`), preventing targeted disconnect on member deletion and blocking multi-worker scaling.
- **Mid-loop `db.commit()` & sync I/O**: `push_service.py:68-70` commits expired-subscription deletions mid-iteration inside the caller's session; `pywebpush.webpush()` (`push_service.py:57-62`) and `bcrypt.checkpw`/`hashpw` (`security.py:24-34`) block the asyncio event loop.
- **Timezone bug**: `chore_service.py:33-38` (`get_current_week_start`) uses server-local `date.today()` instead of validated `household.timezone`.

### 6.2 Authorization, Spec Compliance, Security & Ops Gaps
- **Admin lockout (`household_service.py:263-283`)**: `delete_member` allows self-deletion and deleting the last admin with no role-promotion endpoint.
- **Rotation route permissions (spec nuance)**: `routers/chores.py:35-43` uses `get_current_member`, not `require_admin`. `openspec/specs/chore-management/spec.md` does **not** restrict rotation to admins — only `openspec/specs/household-core/spec.md:36` restricts "update household settings." Switching to `require_admin` requires explicit spec alignment + UI gating in `ChoreDutyView.tsx:189-213` + test updates.
- **Chore & invite spec violations**:
  - `household_service.regenerate_invite_code` (`L146-170`) omits the WS broadcast (`openspec/specs/household-core/spec.md:40`).
  - `claim_chore` (`chore_service.py:320-350`): can overwrite/steal another active member's pending chore.
  - `complete_chore` (`chore_service.py:415-421`): allows completing unassigned (`member_id=None`) chores without claiming them.
  - `log_duty` (`chore_service.py:564-597`): never verifies `completion_type == "continuous_duty"` or assignment status.
  - `reassign_chore` (`chore_service.py:468-506`): allows reassigning completed/non-pending chores or assigning to away members.
  - `swap_chore` (`chore_service.py:509-561`): no ownership/active-target check, no swap audit log (`chore-management/spec.md:60-64`), broadcasts only `assignment1`, and `App.tsx:39` allows swapping with your own other chores or unassigned chores.
  - `reshuffle_chore_rotation` (`chore_service.py:777-858`): runs LPT even when `chore_rotation_active` is `False`; omits push notifications (also missing on `reassign_chore`).
  - Mid-week chore creation (`chore_service.py:139-152,214-218`): recomputes LPT from scratch rather than placing into the lowest *current* cumulative-weight bucket (`chore-management/spec.md:73-78`).
- **WebSocket & Auth Security**:
  - **JWT in WebSocket query string** (`websocket.py:45-56`, `useHouseholdWebSocket.ts:35`): leaks 30-day Bearer JWTs into nginx/proxy access logs, uvicorn logs, and browser history.
  - **Pre-`accept()` close masking** (`websocket.py:51-73`): closing with `WS_1008_POLICY_VIOLATION` before `accept()` sends HTTP 403; browsers only observe close code `1006`.
  - **PIN enumeration & brute force** (`household_service.py:173-218`): `login_member` returns distinct 404 vs 401 with zero rate limiting on a 10,000-PIN keyspace, enabling enumeration and sync-`bcrypt` CPU DoS.
  - **Deleted-member WS & JWT household check**: `websocket.py` never verifies member existence in DB; `security.py:94-103` never verifies `payload["household_id"] == str(member.household_id)`.
- **Ops & container hygiene**:
  - `main.py:1-25`: no `CORSMiddleware`, global exception handler, `lifespan` hook, or structured logging.
  - `config.py:6` & `docker-compose.yml:27`: weak default `JWT_SECRET` with no non-dev startup guard.
  - `backend/Dockerfile:10`: runs `uvicorn --reload` in production image (missing `--proxy-headers` when behind nginx).
  - `backend/requirements.txt:12-15`: mixes test deps into prod image with unpinned `>=` ranges.
  - `docker-compose.yml:14`: hardcoded `-U chores -d chores_db` healthcheck.
  - `frontend/nginx.conf`: missing `proxy_read_timeout` for `/api/` WebSockets, `X-Forwarded-For`/`X-Forwarded-Proto`, and `Cache-Control: no-cache` for `sw.js`/`index.html`.
  - `frontend/public/`: 70-byte placeholder PNG icons, indigo `#4f46e5` in `manifest.json:7-8` (violates `DESIGN.md:139`), missing `/vite.svg` (`index.html:5`).

### 6.3 Frontend State Convergence, Lifecycle & Error Handling
- **Redundant `getMe()` on every auth action (`AuthContext.tsx:42-55`)**: `handleAuthSuccess` sets `token`, firing `useEffect([token])` → immediately re-fetching `api.getMe()` even though `AuthResponse` already returned `member` & `household`. Paired with aggressive logout on any error (L32-36), a transient blip logs the user out.
- **Cross-session cache leak (`AuthContext.tsx:72-77`)**: `logout()` never calls `queryClient.clear()`.
- **WebSocket hook defects (`useHouseholdWebSocket.ts`)**: discards payloads (blind `invalidateQueries`); infinite hardcoded `3000ms` retry (L77-81) with no backoff/jitter/close-code handling or `online`/`visibilitychange` trigger; Node-only `NodeJS.Timeout` type (L19); fails to clear existing `reconnectTimeoutRef` before scheduling (L79); no ping/pong heartbeat; `socket.onerror` calls `socket.close()` (L83-85); `MEMBER_STATUS_CHANGED` (L64-67) omits `onHouseholdChangedRef.current()`.
- **Stale closures & derived state**: `useChores.ts:81-86` reads `assignments` from render closure; `SettingsView.tsx:51` copies `household.invite_code` into `useState` (while `App.tsx:56` never calls `refreshMe()` after `regenerateInviteCode()`); `usePushNotifications.ts:60` returns closure `isSubscribed` (and `error` is dropped at `App.tsx:56`); `useWakeLock.ts:25-30` leaves `isActive` `true` on OS release.
- **Silent failures**: `ApplianceCard.tsx:213-248`, `ChoreDutyView.tsx:115-157`, `ChoreCard.tsx:72-134`, `SettingsView.tsx:112-119` lack `catch` blocks; `ApplianceDashboard.tsx:81-83` swallows history errors.

---

## 7. Test Architecture & Maintainability

### 7.1 Backend Test Issues
- **Setup duplication**: 104 raw `POST "/api/v1/households"` calls across 14 test files; no shared factory fixtures in `conftest.py`.
- **Duplicate `MockWebSocket`**: `test_websockets.py:71-76` vs `test_e2e_simulation.py:13-20` with divergent constructors.
- **Stale sensor-webhook tests after `6a57c5b`**: `test_websockets.py:118-147` (`test_ws_broadcast_sensor_event`) posts to `/api/v1/appliances/{id}/state` (duplicating L80-114); `test_e2e_simulation.py:33,36,267-281` still describes a deleted smart-plug webhook.
- **SQLite-only test harness (`conftest.py:26`)**: lacks `PRAGMA foreign_keys=ON` listener, masking FK `ON DELETE` cascades, PostgreSQL `IntegrityError` semantics, timezone-aware `DateTime`, concurrency/locking races, and migration constraints.
- **Missing regression tests**: no tests covering member deletion preserving `ChoreAssignment`/`ChoreLog`, last-admin guard, duplicate `cycle_steps` rejection, `GET /api/v1/members`, `regenerate_invite_code` WS broadcast, or `duty_instances_count` accuracy.
- **Environment note**: local venv lacked `httpx` to execute `pytest` directly during this read-only audit.

### 7.2 Frontend Test Issues
- **Coverage blind spots**: zero dedicated tests for `useChores.ts`, `useAppliances.ts`, `api/client.ts`, `utils/time.ts`, `AddApplianceModal.tsx`, `ChoreSwapModal.tsx`, `ChoreLogModal.tsx`, `CreateChoreModal.tsx`, and `EditChoreModal.tsx`.
- **Tests codify bugs & legacy shims**:
  - `SettingsView.test.tsx:208-232` & `Header.test.tsx:117-138` assert syncing *both* `soundEngine` and `soundEffects`.
  - `ChoreCard.test.tsx:64` fakes `duty_instances_count: 2` (backend never returns it).
  - `useHouseholdWebSocket.test.ts:139-141` asserts invalidation of dead `['members']` and omits `CHORE_ROTATION_CHANGED`, backoff, unmount cleanup, malformed JSON.
  - `ChoreDutyView.test.tsx`, `ChoreDutyView.management.test.tsx`, `UpForGrabsPool.test.tsx`, `ApplianceDashboard.test.tsx` test legacy callback props instead of TanStack Query hooks.
- **Fixture duplication & overlapping suites**: Inline mock fixtures across 7 files (no `test/factories.ts`); `stationery.test.tsx` overlaps individual primitive tests.

---

## 8. Prioritized Refactoring Plan & Concrete Target Blueprints

> [!IMPORTANT]
> **Contract & Spec Decisions Required Before Execution**:
> 1. **Rotation Admin Gating (`routers/chores.py:35-43`)**: `chore-management/spec.md` does not restrict rotation to admins, whereas `household-core/spec.md:36` restricts "update household settings." **Decision**: gate rotation routes with `require_admin`, update `chore-management/spec.md`, hide Re-shuffle/Pause controls in `ChoreDutyView.tsx:189-213` for non-admins, and update rotation tests in the same PR.
> 2. **`NicknameConflictError` HTTP Status (`routers/households.py:22-23`)**: Currently returns `400`, not `409`. **Decision**: keep `400` in Phase 0, then migrate deliberately to `409 Conflict` in Phase 1 alongside OpenAPI/client/test updates.
> 3. **Server-Side Appliance Timer Alerts (`push_service.py:109-132`, `openspec/specs/appliance-tracking/spec.md:66-70`)**: Currently dead code; `ApplianceCard.tsx:178` only chimes while tab is open. **Decision**: implement a lightweight `lifespan` DB-polled sweeper (30s interval) with a `timer_notified_at` column added in migration `0004` to guarantee idempotent single push per cycle (directly unlocking `ROADMAP.md` §2.2). *Alternative if scope-constrained*: explicitly defer spec requirement and delete the dead stub until Phase 5.

### Phase 0 — Critical Integrity, Security & Contract Hotfixes (2–3 days | Risk: Low)

| Item | Concrete Fix | Files Impacted |
| :--- | :--- | :--- |
| **0.1 Member Deletion Data Loss, Nullable `actor_member_id` & Admin Lockout** | Remove `cascade="all, delete-orphan"` from `Member.chore_assignments` (`models.py:122`) and add `passive_deletes=True` (aligning with `ondelete="SET NULL"` at `L220`). Change `ChoreLog.actor_member_id` (`L282`) to nullable `ondelete="SET NULL"`, remove `cascade="all, delete-orphan"` from `Member.chore_logs` (`L134`), **and** update `ChoreLogOut.actor_member_id: Optional[uuid.UUID]` (`schemas.py:129`), `ChoreLog.actor_member_id: string \| null` (`types/index.ts:132`), and `"Former Member"` fallback in `ChoreLogModal`. In `household_service.delete_member()`, block self-delete and last-admin delete (`admin_count <= 1`). | `models.py`, `schemas.py`, `household_service.py`, `routers/members.py`, `types/index.ts`, `ChoreLogModal.tsx`, migration `0004` |
| **0.2 Cycle Deadlock, Precedence Drift & Timezone Safety** | Reject duplicate states in `cycle_steps` (`len(set(steps)) != len(steps)` → `ValueError`). Unify `icon`/`type` precedence to `type` primary, `icon` deprecated alias. Validate `HouseholdCreate.timezone` via `zoneinfo.ZoneInfo` on write; guard reads with fallback to `UTC` + warning log. Validate `force=True` alias normalization and timer upper bound `<= 720`. | `schemas.py`, `appliance_service.py`, `chore_service.py` |
| **0.3 `GET /api/v1/members`, `duty_instances_count` SQL & Invite Code Sync** | Add `GET /api/v1/members` returning `list[MemberOut]`. Broadcast `INVITE_CODE_REGENERATED` (`household-core/spec.md:40`). Populate `ChoreAssignmentOut.duty_instances_count` via SQL `COUNT(chore_logs.id)` correlated subquery / `GROUP BY assignment_id` (**never** `len(assignment.logs)`, which causes N+1 and crashes under `lazy="raise"`). On frontend, wire `api.listMembers()` into `['members']`; call `refreshMe()` in `App.tsx:56` after `regenerateInviteCode()` **before** removing `useState(household.invite_code)` in `SettingsView.tsx:51`. | `routers/members.py`, `household_service.py`, `chore_service.py`, `schemas.py`, `api/client.ts`, `App.tsx`, `SettingsView.tsx`, `ChoreDutyView.tsx` |
| **0.4 Ops & Proxy Ordering → Auth, Rate-Limit & Chore Guards** | **Step A (before rate limiting!)**: add `X-Forwarded-For` / `X-Forwarded-Proto` + WS `proxy_read_timeout 3600s` + `sw.js`/`index.html` `Cache-Control: no-cache` to `frontend/nginx.conf`, and pass `--proxy-headers` (removing `--reload`) in `backend/Dockerfile`. **Step B**: verify `payload["household_id"] == str(member.household_id)` in `security.py:94-103`; unify `login_member` 404/401 into generic `401 Invalid credentials` with rate limit keyed on `(household_key, nickname)` + forwarded IP (never shared nginx container IP) and `asyncio.to_thread` for `bcrypt`. Enforce `require_admin` on rotation routes (+ `ChoreDutyView` gating). Fix `claim_chore`, `complete_chore`, `log_duty` (`continuous_duty` + status), `swap_chore` (ownership + active target + `ChoreLog` + dual broadcast + `App.tsx:39` filter), `reshuffle_chore_rotation` (`chore_rotation_active`), and mid-week lowest-current-bucket placement. | `nginx.conf`, `Dockerfile`, `requirements*.txt`, `docker-compose.yml`, `security.py`, `household_service.py`, `routers/chores.py`, `chore_service.py`, `ChoreDutyView.tsx`, `App.tsx` |
| **0.5 Session, Cache, DB Lifecycle & PWA Hotfixes** | Skip redundant `getMe()` right after `handleAuthSuccess` (hydrate from `AuthResponse`; fetch on boot only when `token && !member`). Clear token only on HTTP `401`; call `queryClient.clear()` on `logout()`. Export `ApiError`. Fix `useChores` closure read, `useWakeLock` release event, `AddApplianceModal` `AnimatePresence` + `key={step.id}` + `Number.isNaN`. Add `pool_pre_ping=True`, `pool_recycle=1800`, `await session.rollback()` on exception in `database.py`, and `lifespan` calling `await engine.dispose()` in `main.py`. Fix `sw.js` push action contract (or disable action until SW token storage exists), replace 70-byte icons, fix `manifest.json` indigo `#4f46e5` and missing `/vite.svg`. Require explicit body (or `?all=true`) on `DELETE /push/unsubscribe`. | `AuthContext.tsx`, `api/client.ts`, `useChores.ts`, `useWakeLock.ts`, `AddApplianceModal.tsx`, `database.py`, `main.py`, `routers/push.py`, `push_service.py`, `public/sw.js`, `public/manifest.json`, `index.html` |

### Phase 1 — Backend Architecture Blueprints (4–6 days | Risk: Medium)

#### Blueprint 1.1: Unified Domain Exception Hierarchy (`backend/app/exceptions.py`)
Avoids shadowing Python's builtin `PermissionError` (`OSError`) and preserves `WWW-Authenticate: Bearer` on `401` responses (`routers/auth.py:21`, `security.py:56`):
```python
class DomainError(Exception):
    status_code: int = 500
    code: str = "domain_error"
    default_headers: dict[str, str] | None = None

    def __init__(
        self,
        message: str,
        *,
        details: dict | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}
        self.headers = headers if headers is not None else self.default_headers

class ValidationError(DomainError):    status_code, code = 400, "validation_error"
class UnauthorizedError(DomainError):
    status_code, code = 401, "unauthorized"
    default_headers = {"WWW-Authenticate": "Bearer"}
class ForbiddenError(DomainError):     status_code, code = 403, "forbidden"   # NOT builtin PermissionError
class NotFoundError(DomainError):      status_code, code = 404, "not_found"
class ConflictError(DomainError):      status_code, code = 409, "conflict"
```
```python
# backend/app/main.py — replaces all 5 APIRoute subclasses & security.py HTTPException
@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers,
        content={"detail": exc.message, "code": exc.code, "details": exc.details},
    )
```

| Existing Exception | New Base | HTTP Status | Migration Note |
| :--- | :--- | :---: | :--- |
| `*NotFoundError` | `NotFoundError` | `404` | Non-breaking (except `login_member` → `UnauthorizedError`) |
| `ChoreValidationError`, `ApplianceValidationError`, `ApplianceTransitionError` | `ValidationError` | `400` | Non-breaking |
| `ChorePermissionError`, `AppliancePermissionError` | `ForbiddenError` | `403` | Delete unused `AppliancePermissionError` or raise it explicitly |
| `InvalidCredentialsError`, `decode_access_token` | `UnauthorizedError` | `401` | Preserves `WWW-Authenticate: Bearer` header |
| `NicknameConflictError` | `ConflictError` | **`400` → `409`** | **Breaking change**: update `test_households.py` & frontend check |
| `InviteCodeGenerationError` | `DomainError` | `500` | Non-breaking |

#### Blueprint 1.2: `UnitOfWork`, Post-Commit `EventBus` & Non-Blocking Push (`backend/app/events.py`)
Fixes the `create_chore` double-commit (`chore_service.py:210` + `L155`) and prevents slow FCM/APNs/Mozilla push calls from stalling HTTP responses:
```python
@dataclass(frozen=True)
class DomainEvent:
    household_id: uuid.UUID
    event: str
    payload: dict[str, Any]
    push_targets: tuple[PushTarget, ...] = ()

class EventPublisher(Protocol):
    async def publish_ws(self, events: Sequence[DomainEvent]) -> None: ...
    def schedule_push(self, events: Sequence[DomainEvent], bg: BackgroundTasks) -> None: ...

class UnitOfWork:
    """Single transaction owner per HTTP request (injected via get_uow)."""
    def __init__(self, session: AsyncSession, publisher: EventPublisher, bg: BackgroundTasks):
        self.session = session
        self._publisher = publisher
        self._bg = bg
        self._events: list[DomainEvent] = []

    def record(self, event: DomainEvent) -> None:
        self._events.append(event)

    async def commit(self) -> None:
        await self.session.commit()           # ONE atomic commit per request
        events, self._events = self._events, []
        await self._publisher.publish_ws(events)    # Fast in-process WS fan-out post-commit
        self._publisher.schedule_push(events, self._bg)  # Non-blocking via BackgroundTasks / tracked Tasks
```
**Contract rules**:
- **Services never call `db.commit()` or `ws_manager.broadcast()`**: they mutate ORM objects, call `await uow.session.flush()` (populating PKs/timestamps before serializing `DomainEvent` payloads), and call `uow.record(...)`.
- **`create_chore` is now atomic**: chore insertion + mid-week assignment flush inside one `UnitOfWork`; `await uow.commit()` commits both or rolls back both.
- **Push delivery runs off the HTTP critical path**: `BackgroundTasks` (or tracked `asyncio.Task`s drained during `lifespan` shutdown) invokes `dispatch_push_isolated()`, opening its own `async_session_maker()` session, calling `asyncio.to_thread(pywebpush.webpush, ...)`, and batch-deleting `404`/`410` expired endpoints in a separate commit.
- **Multi-worker / IoT seam**: swap `InMemoryWebSocketPublisher` for `RedisPubSubPublisher` / `MQTTBridge` (`ROADMAP.md` §4.1) without editing any service.

#### Blueprint 1.3: Decompose `chore_service.py`, Move Push Out of Router & Slim ORM/Schemas
- Split `chore_service.py` (858 lines) into `backend/app/services/chores/`:
  - `queries.py`: `_get_assignment_for_household()`, `_fetch_week_assignments()` (with SQL `COUNT(chore_logs.id)` subquery for `duty_instances_count`), `_load_rotation_context()`, validated `get_current_week_start(household)`.
  - `rotation.py`: pure LPT partitioning + lowest-current-bucket placement + cyclical shift (zero DB/WS imports).
  - `service.py`: CRUD & assignment workflow recording `DomainEvent`s via `UnitOfWork`.
- Move raw SQL and `db.commit()` from `routers/push.py` into `push_service.py`.
- Centralize `DEFAULT_APPLIANCES`, extract `_validate_cycle_steps()` (duplicate rejection + `type` precedence), subclass `MemberMeOut(MemberOut)`, adopt `StrEnum` for `MemberRole`/`MemberStatus`/`ChoreCompletionType`/`AssignmentStatus`, use `model_fields_set` for partial updates.

#### Blueprint 1.4: Server-Side Appliance Timer Sweeper (`backend/app/workers/timer_sweeper.py`)
Resolves the dead `notify_household_appliance_timer_complete` stub (`push_service.py:109-132`) vs `openspec/specs/appliance-tracking/spec.md:66-70`:
- Add `timer_notified_at: Mapped[Optional[datetime]]` on `Appliance` (in migration `0004`).
- Start a lightweight `asyncio.Task` in FastAPI `lifespan` (30s interval, cancelled cleanly on shutdown) selecting appliances where `timer_ends_at <= now() AND timer_notified_at IS NULL AND current_state = 'running'`.
- Atomically set `timer_notified_at = now()`, commit, broadcast `APPLIANCE_STATE_CHANGED`, and enqueue `notify_household_appliance_timer_complete` via `dispatch_push_isolated()`. Single-worker safe; under `--workers > 1`, guard with `SELECT ... FOR UPDATE SKIP LOCKED` (PostgreSQL).

### Phase 2 — Co-Evolved WebSocket, Frontend Hooks & Primitive Blueprints (5–7 days | Risk: Medium)

#### Blueprint 2.1: Co-Evolved WebSocket Ticket Auth, Member Tracking & Resync Protocol
1. **Ticket Minting (`POST /api/v1/ws/ticket`, Bearer JWT auth)**:
   - Validates JWT + member DB existence + household match; returns a 30s single-use opaque ticket. Client connects to `/api/v1/ws/{household_id}?ticket=<opaque>` — no 30-day JWT in URLs or logs.
   - **Deployment constraint**: in-memory tickets (like `InMemoryWebSocketPublisher`) require `--workers 1`. For `--workers > 1`, store tickets in Redis or use short-lived HMAC-signed tickets with single-use JTI tracking.
2. **Member-Scoped `ConnectionManager` & Post-Accept Close Codes**:
   - Change `ConnectionManager.active_connections` (`websocket.py:10`) from `dict[UUID, set[WebSocket]]` to `dict[UUID, dict[WebSocket, UUID]]` (mapping each socket to `member_id`) so `disconnect_member(household_id, member_id, code=4001)` can actively close a deleted member's sockets.
   - Return HTTP `401` on `POST /ws/ticket` when JWT is invalid/revoked (prevents WS connect loop entirely). Post-`accept()`, close with `4001` (`unauthorized`/deleted) or `4003` (`forbidden`).
   - Client reconnect policy: **never retry** on `4001`/`4003`; exponential backoff (`1s * 2^attempt` + 0–500ms jitter, cap `30s`, max 8 attempts), reset on `onopen`, immediate reconnect on `online`/`visibilitychange`; use `ReturnType<typeof setTimeout>` (not `NodeJS.Timeout`), clear pending `reconnectTimeoutRef` before scheduling, and add 30s `ping`/`pong` heartbeat.
3. **Reconnect Resync & Wire-Compatible WS Payloads**:
   - **Eliminate redundant `/up-for-grabs` query**: `useChores()` drops `api.listUpForGrabs()` and derives `upForGrabs` via `useMemo` from `assignments` (matching `chore_service.py:304-317`). This cuts weekly DB load in half and eliminates stale pool UI bugs.
   - **Reconnect catch-up**: Track `hasConnectedOnceRef`; whenever `socket.onopen` fires on a **reconnect** (`hasConnectedOnceRef.current === true`), invalidate `['appliances']`, `['chores']`, `['members']`, and call `refreshMe()` to recover events missed while offline/sleeping.

| Event | Server Payload (Backward-Compatible Where Marked) | Client Reconciliation |
| :--- | :--- | :--- |
| `APPLIANCE_STATE_CHANGED` | `ApplianceOut` (or `{ action, appliance }` — breaking, see §8.5) | `setQueryData(['appliances'], patchById)`; fallback invalidate if ID unknown or deleted. |
| `CHORE_UPDATED` | `{ action, assignment?, assignments?: ChoreAssignmentOut[], chore?, log? }` (**`assignments`** carries both sides on `swapped`) | Patch `['chores', 'assignments']` via `setQueryData` (`upForGrabs` auto-derives via `useMemo`!); invalidate on `created`/`deleted`/`logged`. |
| `CHORE_ROTATION_CHANGED` | `{ household_id, chore_rotation_active: bool, assignments?: ChoreAssignmentOut[] }` *(keeps existing `chore_rotation_active` key!)* | `setQueryData` if `assignments` present else invalidate `['chores']`; always call `refreshMe()`. |
| `MEMBER_STATUS_CHANGED` | `{ action: "updated" \| "joined" \| "deleted", member?: MemberOut, member_id }` | Invalidate `['members']` & `['chores']`; if `member_id === currentMember.id`, call `refreshMe()` (or `logout()` on `deleted`). |
| `INVITE_CODE_REGENERATED` | `{ household_id, invite_code: string }` | Update `AuthContext` household `invite_code` (or call `refreshMe()`). |

#### Blueprint 2.2: Direct TanStack Query Hooks (No Redundant Context), Error Channel & Primitives
**Avoid wrapping TanStack Query in React Context**: `<QueryClientProvider>` is already the shared reactive store; adding `<ChoresProvider>`/`<AppliancesProvider>`/`<MembersProvider>` triggers whole-subtree re-renders on unrelated updates. Instead:
- View components call `useChores()`, `useAppliances()`, `useMembers()` directly.
- Tests use `renderWithProviders(ui, { queryClient, auth })` with pre-seeded `queryClient.setQueryData(...)` (or MSW) — eliminating all dual-mode union props (`chores?: Domain | ChoreAssignment[]`) and `domain={undefined}` spread bugs while keeping leaf cards (`ChoreCard`, `ApplianceCard`) pure and prop-driven.

```ts
// Direct TanStack Query hook signatures (no mutateAsync pass-through shims stripping state)
export interface ChoreDomain {
  assignments: ChoreAssignment[];
  upForGrabs: ChoreAssignment[];            // Derived via useMemo from assignments (no 2nd query!)
  isLoading: boolean;
  error: ApiError | null;
  pendingIds: ReadonlySet<string>;          // Per-card disabled/spinner state (DESIGN.md §5.2)
  actions: {
    claim: (assignmentId: string) => Promise<void>;
    unclaim: (assignmentId: string) => Promise<void>;
    complete: (assignmentId: string) => Promise<void>;
    uncomplete: (assignmentId: string) => Promise<void>;
    reassign: (assignmentId: string, memberId: string) => Promise<void>;
    swap: (sourceId: string, targetId: string) => Promise<void>;
    logDuty: (assignmentId: string, note?: string) => Promise<void>;
    create: (data: ChoreCreate) => Promise<void>;
    update: (id: string, data: ChoreUpdate) => Promise<void>;
    remove: (id: string) => Promise<void>;
    activateRotation: () => Promise<void>;
    deactivateRotation: () => Promise<void>;
    reshuffleRotation: () => Promise<void>;
  };
}

export interface ApplianceDomain {
  appliances: Appliance[];
  pendingAttentionCount: number;
  isLoading: boolean;
  error: ApiError | null;
  pendingIds: ReadonlySet<string>;
  actions: {
    transitionState: (id: string, toState: string, opts?: { timerMinutes?: number; force?: boolean }) => Promise<void>;
    reset: (id: string) => Promise<void>;
    create: (data: ApplianceCreate) => Promise<void>;
    update: (id: string, data: ApplianceUpdate) => Promise<void>;
  };
}

export function useApplianceHistory(applianceId: string | null, enabled: boolean): UseQueryResult<ApplianceStateLog[], ApiError>;
export function useMembers(): UseQueryResult<Member[], ApiError>;  // Key: ['members'], backed by GET /api/v1/members
```
- **Explicit Mutation Error Propagation Contract**:
  - **Modal forms** (`ChoreFormModal`, `AddApplianceModal`, `ChoreLogModal`, `ChoreSwapModal`) `catch` rejected promises and display inline `<ErrorBanner>` (preserving user input).
  - **Card inline actions** (`ChoreCard`, `ApplianceCard`, `UpForGrabsPool`, rotation controls) `catch` rejected promises and dispatch a shared `<Toast>` error notification — zero unhandled rejections and zero silent failures.
- **Single-owner modals & primitives**:
  - Co-locate all chore modals inside `ChoreDutyView` (or `ChoreModals` calling `useChores()`), removing `swapSource`/`editingChore` and `onOpenSwap`/`onEditChore` drilling from `App.tsx`.
  - Create `frontend/src/components/ui/`: `<Modal>` (`role="dialog"`, `aria-modal`, `Escape`, backdrop click, focus trap, proper `AnimatePresence`), `<Button>` (4-state spec, `DESIGN.md:206-219`), `<ErrorBanner>`, `<Toast>`, `<FormField>`, `<ConfirmDialog>` (replaces all 3 `window.confirm()` calls).
  - Merge `soundEngine.ts` + `soundEffects.ts` into `audioService.ts` + `<AudioProvider>` (single `AudioContext`, single `chores_audio_enabled` key, parameterized noise helper w/ `noise.stop()`, haptics gated on mute, audio fired **once** inside hook `onSuccess` callbacks).
  - Add `<ThemeProvider>` (`localStorage` + `prefers-color-scheme`).
  - Split `ApplianceCard.tsx` (`utils/applianceState.ts` + `<CycleDurationModal>`) and `AddApplianceModal.tsx` (`appliancePresets.ts` + `<CycleStepsEditor>`).
  - Delete dead `RubberStampBadge.tsx`, `useAuthSafe`, unused `@use-gesture/react`; add `tailwind-merge` `cn()`; align `DESIGN.md` (`font-serif` cleanup, fix `bg-amber-100 text-accent-ochre`, pass real `glyph` to `IdentitySticker`, modernize `Onboarding.tsx`, replace raw button emojis with `lucide-react`).

### Phase 3 — Test Architecture & Verification Hardening (2–3 days | Risk: Low)
- **Backend**:
  - Enable SQLite FK enforcement in `backend/tests/conftest.py` via SQLAlchemy `connect` event listener executing `PRAGMA foreign_keys=ON` (ensures cascade/`SET NULL` regressions fail locally, not just in PG CI).
  - Add `conftest.py` factory fixtures (`make_household`, `make_member`, `make_chore`, `make_appliance`); unify `MockWebSocket`; delete/rewrite stale sensor-webhook tests (`test_websockets.py:118-147`, `test_e2e_simulation.py:33,36,267-281`); add PostgreSQL CI service job alongside SQLite.
  - Add regression tests for member deletion retaining `ChoreAssignment`/`ChoreLog` (`actor_member_id=None`), last-admin guard, duplicate `cycle_steps` rejection, `GET /api/v1/members`, `INVITE_CODE_REGENERATED`, `duty_instances_count` SQL accuracy, `login_member` uniform 401 + rate limit, and `timer_sweeper` idempotency.
- **Frontend**:
  - Create `frontend/src/test/factories.ts` and `renderWithProviders(ui, { queryClient, auth })`.
  - Add tests for `useChores` (incl. `upForGrabs` derivation), `useAppliances`, `useApplianceHistory`, `useMembers`, `client.ts`, `time.ts`, `ChoreFormModal`, `AddApplianceModal`, `ChoreSwapModal`, `ChoreLogModal`.
  - Update `Header`/`SettingsView`/`ChoreCard`/`useHouseholdWebSocket` tests (single audio, reconnect resync, `4001`/`4003` stop-retry, `INVITE_CODE_REGENERATED`); deduplicate `stationery.test.tsx`.
- **Knowledge Graph**: Run `/graphify --update` after each merged phase so `GRAPH_REPORT.md` matches `HEAD`.

### Migration, Rollout & Trade-Off Matrix

| Change | Breaking? | Safe Rollout / Deduplication Pre-Check | Key Trade-Off |
| :--- | :---: | :--- | :--- |
| **Migration `0004` (`ChoreAssignment` unique, `PushSubscription.endpoint` unique, `ChoreLog.actor_member_id` nullable, `Appliance.timer_notified_at`, `0003` downgrade fix)** | DB Schema | Run pre-migration dedup SQL: keep latest `ChoreAssignment` per `(chore_id, week_start_date)` and latest `PushSubscription` per `endpoint` before creating unique constraints; backfill `'needs_attention'`/`'clean'` → `'clean_needs_emptying'` in `0003.downgrade()`. | One-time dedup step vs permanently preventing duplicate rows and 500s. |
| **`ChoreLogOut.actor_member_id` nullable (`schemas.py:129`, `types/index.ts:132`)** | REST / TS Contract | Ship ORM FK, Pydantic `Optional[UUID]`, TS `string \| null`, and `"Former Member"` UI fallback in the same commit. | Small nullable check vs preserving audit history on member removal. |
| **`login_member` `404` → `401` + rate limit** | REST Contract | Land **after** `nginx.conf` `X-Forwarded-For` + Uvicorn `--proxy-headers`; update `test_auth.py` assertions expecting `404` to expect `401`. | Slightly less specific error message vs stopping household/nickname enumeration & PIN brute-force. |
| **Rotation `require_admin` + `ChoreDutyView` gating** | REST / UX Contract | Update `openspec/specs/chore-management/spec.md`, `routers/chores.py:35-43`, `ChoreDutyView.tsx:189-213`, and rotation tests together. | Slightly tighter access control vs preventing non-admins from disrupting household-wide schedule. |
| **`DELETE /push/unsubscribe` explicit body / `?all=true`** | REST Contract | Update `api.unsubscribePush` (`client.ts`) and tests to always pass `{ endpoint }` (or `?all=true` for explicit device reset). | Eliminates accidental cross-device wipe on empty request body. |
| **WS Ticket Auth + Post-Accept Close Codes** | WS Protocol | Briefly accept `?ticket=` alongside deprecated `?token=` during rollout, then drop `?token=`. Note `--workers 1` constraint for in-memory tickets. | One extra `POST /ws/ticket` RTT vs eliminating 30-day JWT leakage and broken reconnect loops. |
| **WS Payload Shapes (`CHORE_UPDATED.assignments[]`, `INVITE_CODE_REGENERATED`)** | WS Contract | Keep `assignment` (singular) alongside `assignments` (plural) and keep `chore_rotation_active` key name for backward compatibility; document `APPLIANCE_STATE_CHANGED` change if wrapped. | Minor payload redundancy vs zero-downtime upgrade for open browser tabs. |
| **`NicknameConflictError` `400` → `409`** | REST Contract | Land in Phase 1 alongside `test_households.py` and frontend `ApiError.status === 409` checks. | Minor status-code bump vs accurate HTTP semantics. |
| **`lazy="raise"` on `models.py` collections** | Internal ORM | Flip **one model at a time** (`PushSubscription`, `ChoreLog`, `ApplianceStateLog`, `Chore`, `Appliance`, `Household`, `Member`) gated by full pytest suite + SQL `COUNT` subquery for `duty_instances_count`. | Explicit `selectinload` options vs eliminating silent eager-loading storms. |
| **Removing `clean_needs_emptying` alias** | REST Contract | Retain read-only normalization until all clients upgrade past Phase 2, then prune in Phase 3. | Temporary small shim vs zero-downtime PWA upgrade. |
| **Appliance `state_step_1..5` → JSON state graph** | Deferred | **Do NOT migrate in Phases 0–3**; defer until `ROADMAP.md` §2 arbitrary state-graph builder. | Keeps focus on stability while removing deadlocks and `icon`/`type` friction now. |

### `ROADMAP.md` Phase 2–5 Unlock Mapping

| Roadmap Phase | Prerequisite Refactors & New Seams |
| :--- | :--- |
| **Phase 2: Culinary & Smart Pantry Engine** (`ROADMAP.md` §5) | `<Modal>`, `<Button>`, `<FormField>`, `<ErrorBanner>`, `<Toast>` (Phase 2.2), unified `audioService` (Phase 2.2), `UnitOfWork` + `EventBus` (Phase 1.2) for pantry updates. |
| **Phase 3: Digital Kitchen Bench** (`ROADMAP.md` §6) | WS Ticket Auth + backoff + reconnect resync + `setQueryData` (Phase 2.1), `EventBus` Redis/pub-sub seam (Phase 1.2), single `<AudioProvider>` for kettle bell chime (Phase 2.2), `GET /api/v1/members` for bench presence (Phase 0.3). |
| **Phase 4: Chore Economics & Proof** (`ROADMAP.md` §3) | **Strict dependency**: Phase 0.1 `ChoreAssignment`/`ChoreLog` retention fix (required for accurate 52-week Karma ledger!), decomposed `services/chores/` (Phase 1.3), `ChoreAssignment` uniqueness (Phase 0.2), SQL `duty_instances_count` (Phase 0.3). |
| **Phase 5: Ambient Hardware & E-Ink IoT** (`ROADMAP.md` §4) | `EventPublisher` adapter seam for MQTT/webhooks (Phase 1.2), `timer_sweeper` (`timer_notified_at`) (Phase 1.4), real PWA icons/offline `sw.js` (Phase 0.5), `lazy="raise"` (Phase 1.3), duplicate-free cycle validation (Phase 0.2), **plus new seam**: scoped read-only household API token + `GET /api/v1/households/summary` snapshot endpoint for ESP32 E-Ink kiosk clients (cannot perform interactive PIN login). |

---

## 9. Iteration & Review Log

| Iteration | Date | Author | Summary of Changes | Review Status |
| :---: | :--- | :--- | :--- | :--- |
| **Iteration 1** | 2026-12-26 | `@report-author` | Initial synthesis of backend (`#5`) and frontend (`#6`) audits, `graphify-out/GRAPH_REPORT.md` commit nuance, `openspec/changes/architectural-deepening/`, `DESIGN.md`, and `ROADMAP.md`; verified `wc -l` metrics; drafted scorecard, contract matrix, and 4-phase plan. | Reviewed (`#8`) — changes required |
| **Iteration 2** | 2026-12-26 | `@report-author` | Resolved all **7 Review 1 corrections** (removed false `SettingsView` member-deletion claim & `0003` two-rebuild false positive, narrowed partial-update bug, fixed WS pre-`accept()` `1008`→`1006` proposal, coupled `invite_code` fix to `refreshMe()` + WS broadcast, noted `require_admin` spec nuance, flagged `NicknameConflictError` `400`→`409`) and integrated all **10 missed issues** (ORM `delete-orphan` data loss, last-admin lockout, duplicate `cycle_steps` deadlock, missing `GET /members`, WS JWT URL + PIN enumeration, IANA TZ validation, `icon`/`type` precedence, chore/invite spec gaps, `AuthContext` double `getMe()` + split modals + WS leaks, `database.py` lifecycle). Added 5 concrete §8 blueprints; re-scored `4.6` → `4.1 / 10`. | Reviewed (`#10`) — changes required |
| **Iteration 3** | 2026-12-26 | `@report-author` | Resolved all **7 Review 2 items (`#10`)**, verified against source (`chore_service.py:210,304-317`, `schemas.py:129`, `websocket.py:10`, `routers/auth.py:21`, `security.py:56`, `types/index.ts:132,138-142`, `ApplianceCard.tsx:178`): renamed `PermissionError`→`ForbiddenError` & added `headers`/`WWW-Authenticate` to `DomainError`/`domain_error_handler`; introduced explicit `UnitOfWork` (single commit, fixing `create_chore` double-commit) + non-blocking push via `BackgroundTasks`/tracked tasks; removed redundant `/up-for-grabs` query (derive via `useMemo`), added `socket.onopen` reconnect resync, updated `ConnectionManager` to track `member_id`, noted `--workers 1` WS ticket constraint & backward-compat WS payload keys; removed redundant React Contexts over TanStack Query (added `ApplianceDomain`, `useApplianceHistory`, `useMembers` signatures + `<ErrorBanner>` vs `<Toast>` error contract); propagated `ChoreLogOut`/`ChoreLog` nullable `actor_member_id` + `"Former Member"`, sequenced `nginx.conf` `X-Forwarded-For` before login rate limiting, specified SQL `COUNT(chore_logs.id)` subquery for `duty_instances_count`, completed Migration Matrix with all breaking changes; resolved dead timer push stub with Blueprint 1.4 (`timer_sweeper` + `timer_notified_at`) and added E-Ink token/summary & Karma retention seams in `ROADMAP.md` mapping; added `PRAGMA foreign_keys=ON` listener to Phase 3 `conftest.py`. | Approved (`#12`) |
