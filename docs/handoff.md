# Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)

> **Date**: 2026-12-26  
> **Branch**: `main`  
> **Primary Reference Docs**: [`INTENT.md`](../INTENT.md) · [`DESIGN.md`](../DESIGN.md) · [`docs/architecture-review-report.md`](./architecture-review-report.md) · [`ROADMAP.md`](../ROADMAP.md) · [`README.md`](../README.md)

---

## 1. Current State & What Was Completed in This Session

1. **Full Codebase & Living-Doc Analysis**:
   - Audited backend (`models.py`, services, routers), frontend (`App.tsx`, hooks, components), OpenSpec specifications (`openspec/specs/`), knowledge graph (`graphify-out/GRAPH_REPORT.md`), and the 3-iteration architecture review (`docs/architecture-review-report.md`).
2. **Intent Alignment (`/grill-me`) & Canonical `INTENT.md`**:
   - Resolved four strategic contradictions across the repository and established [`INTENT.md`](../INTENT.md) as the top-level North Star with explicit precedence:
     `INTENT.md` → `DESIGN.md` → `openspec/specs/` → `docs/architecture-review-report.md` → `ROADMAP.md` (non-binding explorations).
   - Confirmed decisions:
     - **Product Scope**: Focused domestic utility first (harden Chores + Appliances before considering any Roadmap modules).
     - **Aesthetic Direction**: **Warm Minimalist Functionalism** (`DESIGN.md`) governs all UI; legacy skeuomorphic stationery patterns are deprecated.
     - **Deployment & Trust Model**: Self-hosted, single-node-friendly Docker/home-server deployment for a trusted household (invite code + nickname + optional 4-digit PIN).
     - **IoT & Hardware Posture**: Explicitly deferred indefinitely; human-in-the-loop manual confirmation + run timers is the intended appliance model.
3. **Aligned Living Documentation**:
   - [`README.md`](../README.md): Added canonical doc links, removed stale IoT smart-plug webhook claims (`POST /sensor-event`) and legacy 4-state `clean_needs_emptying` description, and synced the REST API reference with the actual `chores.py` and `appliances.py` routers.
   - [`DESIGN.md`](../DESIGN.md): Linked `INTENT.md`, fixed the leftover Terracotta (`#C25E3E`) / Sage (`#436A54`) button hex contradiction in §5.3 to match Refined Slate Navy (`#28415C`) and Earthy Sage Green (`#3E6B52`), and removed the leftover wattage mention.
   - [`ROADMAP.md`](../ROADMAP.md): Linked `INTENT.md` and relative `./DESIGN.md` (fixing a hardcoded local path), added **Phase 0: Architectural Hardening & Debt Remediation** as Active Priority, demoted Phases 2–4 to Deferred Exploration (must adapt to `DESIGN.md`), and marked Phase 5 (IoT/E-Ink) as explicitly deferred indefinitely.

---

## 2. Architecture Snapshot

- **Backend**: Python 3.12, FastAPI, async SQLAlchemy 2, PostgreSQL 16 (port `5433` in hybrid dev), Alembic migrations, WebSockets (`/api/v1/ws/{household_id}`), Web Push (`pywebpush` / VAPID).
  - Routers are thin (`auth.py`, `members.py`, `households.py`, `appliances.py`, `chores.py`), except `push.py` which still bypasses the service layer.
  - Domain services live in `backend/app/services/` (`chore_service.py` at 858 lines is the main monolith).
- **Frontend**: React, TypeScript, Vite, Tailwind CSS, TanStack Query, Framer Motion, PWA (`sw.js`, `manifest.json`).
  - `App.tsx` is a thin 76-line orchestrator; `ApplianceCard.tsx` (539 lines) and `AddApplianceModal.tsx` (501 lines) are the main God components.
- **Dev & Test Commands**:
  - Hybrid dev stack: `./scripts/dev.sh` (DB container + Alembic migrate + FastAPI `:8000` + Vite `:5173`)
  - Backend tests: `backend/.venv/bin/pytest backend/tests -v`
  - Frontend tests: `npm --prefix frontend test -- --run`

---

## 3. Immediate Next Priorities (Phase 0: Architectural Hardening)

Follow [`docs/architecture-review-report.md`](./architecture-review-report.md) §8 blueprints **before** starting any new feature module. Highest-priority defects to tackle first:

1. **Critical Data Integrity & Safety (Backend)**:
   - Fix `Member.chore_assignments` (`cascade="all, delete-orphan"` contradicting FK `ondelete="SET NULL"`) and `ChoreLog.actor_member_id` (`CASCADE` wiping audit history on member delete).
   - Guard `household_service.delete_member()` against self-deletion and deleting the last admin.
   - Reject duplicate states in `ApplianceCreate`/`ApplianceUpdate` `cycle_steps` to prevent state-machine deadlocks.
   - Add `UniqueConstraint("chore_id", "week_start_date")` on `ChoreAssignment` and `unique=True` on `PushSubscription.endpoint`; enforce `PRAGMA foreign_keys=ON` in SQLite tests.
   - Introduce atomic `UnitOfWork` / single-commit boundaries (eliminating the `create_chore` double-commit window).
2. **Broken Cross-Stack Contracts**:
   - Add `GET /api/v1/members` (unblocks Chore Reassign dropdown for 0-chore members and Settings member management).
   - Expose `duty_instances_count` in `ChoreAssignmentOut` (fixes continuous-duty tallies).
   - Fix `sw.js` push action handler + wire server-side timer completion push (`notify_household_appliance_timer_complete`).
   - Reconcile `icon` ↔ `type` precedence between `schemas.py`, `appliance_service.py`, and `AddApplianceModal.tsx`, and remove legacy `clean_needs_emptying` shims.
3. **Frontend & Design System Cleanup**:
   - Consolidate dual audio engines (`soundEngine.ts` vs `soundEffects.ts`) and stop double-firing sounds across hooks & components.
   - Clear TanStack Query cache on `logout()` and remove redundant `getMe()` re-fetches in `AuthContext.tsx`.
   - Migrate `Onboarding.tsx` off legacy Moleskine/Kraft skeuomorphic covers, fix placeholder 70-byte PWA icons & indigo `manifest.json`, and add accessible `<Modal>` (`role="dialog"`, `Escape`, focus trap).
4. **Housekeeping**:
   - Archive or clean up `openspec/changes/architectural-deepening` once its remaining items are reconciled.
   - Run `/graphify --update` after each refactoring phase so `graphify-out/` stays current with `HEAD`.

---

## 4. Working Conventions (`GEMINI.md`)

- Query `graphify-out/graph.json` before exploring or modifying code; refresh with `/graphify --update` after code/spec changes.
- Evaluate OpenSpec vs. lightweight plan before starting changes, and delegate code implementation to subagents.
- Always commit completed work with clear messages; never delete git worktrees.
