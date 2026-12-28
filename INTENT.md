# Household Coordination App — Document of Intent

> **Status**: Canonical North Star (Product, Design, and Engineering Intent)  
> **Last Aligned**: 2026-12-28  
> **Companion Documents**: [`DESIGN.md`](./DESIGN.md) (IBM Carbon v11 Visual & Interaction System), [`ROADMAP.md`](./ROADMAP.md) (Exploratory Future Vision), [`README.md`](./README.md) (Setup & API Reference), [`docs/architecture-review-report.md`](./docs/architecture-review-report.md) (Historical Hardening Audit), [`openspec/specs/`](./openspec/specs/) (Behavioral Contracts)

---

## 1. Purpose & Precedence

This document defines the **canonical intent** of the Household Coordination App (`sabetsain/chore-tracking`). Its purpose is to give contributors and AI agents an unambiguous North Star for making product, UX, and architectural decisions.

When living documents in this repository disagree, use this precedence order:

1. **`INTENT.md`** (this file) — governs product scope, trust model, strategic priorities, and non-goals.
2. **`DESIGN.md`** — governs visual language, color system, typography, tactile primitives, and interaction ergonomics.
3. **`openspec/specs/`** — governs exact behavioral requirements for implemented capabilities.
4. **`docs/architecture-review-report.md`** — governs immediate structural hardening and defect remediation.
5. **`ROADMAP.md`** — serves as a **non-binding catalog of future explorations**; any future module promoted from it must be adapted to `INTENT.md` and `DESIGN.md`.

---

## 2. Executive Statement of Intent

The Household Coordination App is a **self-hosted, mobile-first Progressive Web App (PWA)** designed to make day-to-day shared living **frictionless, equitable, and calm** for roommates and housemates.

Domestic coordination fails when tools feel like corporate project management software (high friction, nagging, administrative overhead) or when shared physical state is invisible ("Is the dishwasher clean or dirty?", "Whose turn is the bathroom this week?", "Who took out the trash?").

This application exists to solve **two high-frequency domestic problems exceptionally well** before expanding into anything else:

1. **Equitable Chore Coordination** — fairly distributing and rotating recurring household duties without spreadsheets, guilt, or manual bookkeeping.
2. **Shared Appliance Visibility** — making the live state and timer status of shared household machines legible in under 200ms from any roommate's phone or kitchen screen.

---

## 3. Target Audience, Deployment & Trust Model

- **Who it is for**: A **trusted shared household** (roommates, housemates, partners, or small co-living groups) coordinating their own home.
- **Deployment model**: **Self-hosted and single-node friendly** (Docker Compose on a home server, NAS, Raspberry Pi, or personal VPS), with hybrid local development (`./scripts/dev.sh`) backed by PostgreSQL 16.
- **Zero-friction identity**:
  - Households are created with a name, IANA timezone, and an auto-generated 6-character alphanumeric invite code.
  - Roommates join using the invite code, a unique household nickname, and an optional 4-digit PIN—no email verification, passwords, or third-party OAuth walls.
  - Lightweight roles (`admin` vs. `member`) guard destructive or household-wide actions (regenerating invite codes, removing members) without imposing enterprise RBAC complexity.
- **Calibrated security hygiene**: Operating for a trusted household does **not** excuse preventable bugs. The app still intends to enforce clean tenant scoping, prevent admin self-lockout, avoid leaking JWTs in URLs/logs, and preserve household history when members leave—without over-engineering for multi-tenant SaaS scale.

---

## 4. Core Product Capabilities

### 4.1 Household & Presence Core
- Instant household creation and invite-code onboarding.
- **Active / Away status**: Roommates can mark themselves `away` (with an optional return date) so they are excluded from upcoming weekly chore rotations and their uncompleted chores automatically surface in the **Up for Grabs** pool.

### 4.2 Equitable Chore Coordination
- **Effort-weighted definitions**: Chores carry a title, optional description, effort weight (`1–5`), and completion mode:
  - `single_weekly`: Periodic task completed once per week (reversible check-off by the assigned member or an admin).
  - `continuous_duty`: Ongoing duty (e.g., emptying trash, wiping counters) tracked via multiple timestamped log entries and weekly tallies.
- **Fair weekly rotation (Sunday-anchored)**: Active chores are partitioned into $N$ effort-balanced buckets using Greedy LPT (Longest Processing Time) partitioning across active members, rotating cyclically each week. New chores added mid-week slot into the lowest-weight bucket.
- **Flexible human overrides**:
  - **Up for Grabs Pool**: Unassigned, orphaned, or away-member chores can be claimed in one tap by any active roommate.
  - **1-to-1 Swaps**: Roommates can trade pending weekly assignments for the same week.
  - **Transient Reassignment**: Any active member can reassign a weekly duty for the current week without distorting long-term rotation buckets.

### 4.3 Shared Appliance Lifecycle Tracking
- **Deterministic linear cycles**: Each appliance (seeded defaults for Washer, Dryer, Dishwasher, plus custom user-defined appliances) follows an ordered cycle of 2 to 5 unique canonical states drawn from `{empty, dirty, running, needs_attention, clean}` ($S_1 \to S_2 \to \dots \to S_k \to S_1$).
- **Human-in-the-loop timers**: Appliances with timers enabled require a positive duration when entering `running`. When a timer elapses, the system alerts the household (in-app and via Web Push) and **holds in `running` until a human explicitly confirms completion** to advance to the next state.
- **Safe recovery**: Any active cycle can be aborted/reset back to `state_step_1` with an audit log entry, and editing an appliance's cycle steps safely resets it to its new starting state.

### 4.4 Real-Time Sync & Mobile-First PWA
- Household-scoped WebSocket updates keep all connected devices in sync in real time.
- Standards-compliant Web Push (VAPID) notifications alert roommates when appliance timers finish, appliances need attention, or weekly chores rotate.
- Installable PWA with touch-ergonomic mobile layout, app icon badging for pending attention, and optional countertop wake-lock mode.

---

## 5. Aesthetic & Experience Intent

The canonical visual and interaction standard is **IBM Carbon Design System v11** as defined in [`DESIGN.md`](./DESIGN.md):

- **Instinctive utility**: Appliance and chore states are readable at a glance (<200ms) on Carbon's strict neutral layer system — **Gray 10 (`g10`)** light mode (`#f4f4f4` canvas / `#ffffff` `layer-01` tiles) and **Gray 100 (`g100`)** dark mode (`#161616` canvas / `#262626` `layer-01` tiles), with explicit `<Layer>` nesting inside `<Tile>`s.
- **Semantic status discipline**: Color is reserved strictly for semantic state (`Tag`, `ProgressBar`, `InlineNotification`, primary/danger `Button`s) — never decorating idle cards with alarm colors.
- **Unambiguous affordances**:
  - **Carbon `Tag`s** are read-only Sentence-case state *outputs* (never disguised as buttons).
  - **Full-width `size="lg"` (`48px`) Carbon `Button`s** are primary thumb-zone *inputs* with clear domestic verbs (*"Start Cycle"*, *"Mark Emptied"*, *"Mark Done"*, *"Log Duty"*).
  - **Progressive disclosure** keeps infrequent actions (`Edit`, `View history`, `Swap`, `Reassign…`, `Abort / Reset cycle`, `Delete`) inside predictable Carbon `OverflowMenu` (`⋮`) controls behind lifted confirmation modals.
- **Deliberate sensory feedback**: A single, restrained Web Audio + micro-haptic feedback layer (plus optional completion confetti) gated behind Settings `Toggle` controls.
- **Resolution of historical design drift**: Earlier iterations explored skeuomorphic "paper notebook" and Warm Minimalist stationery metaphors (Tailwind utilities, `roughjs`, `framer-motion`, `lucide-react`, rubber stamps, die-cut stickers, Google Fonts `Plus Jakarta Sans`/`JetBrains Mono`). Those artifacts have been retired in favor of official `@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, and IBM Plex typography.

---

## 6. Architectural & Engineering Intent

- **Stack**: FastAPI + async SQLAlchemy 2 + PostgreSQL 16 + Alembic (backend); React + TypeScript + Vite + IBM Carbon v11 (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`) + TanStack Query (frontend).
- **Deep domain services, thin adapters**: HTTP routers remain thin transport adapters delegating to focused domain services (`household`, `chore`, `appliance`, `push`) with explicit domain exceptions, single-transaction boundaries, and decoupled real-time/push side effects.
- **Strict cross-stack contract parity**: Backend Pydantic schemas, OpenAPI enums, frontend TypeScript types, and service-worker push handlers must stay in lockstep—no dead endpoints, silent field mismatches, or dual wire payloads.
- **Spec- and test-driven discipline**: Behavioral changes are specified in `openspec/`, verified via automated backend (`pytest`) and frontend (`vitest`) test suites, and reflected in `graphify-out/`.

---

## 7. Explicit Non-Goals & Deferred Scope

To protect focus and prevent architectural sprawl, the following are **explicitly out of current scope**:

1. **Core stability over feature sprawl**: Core domestic utility (Chores + Appliances), data integrity, contract parity, and self-hosted reliability always take priority over speculative feature expansion.
2. **IoT & ambient hardware are deferred (non-binding future exploration)**: Speculative smart-plug power-monitoring webhooks were intentionally removed in `architectural-deepening`. Smart-plug MQTT/Home Assistant ingestion and ESP32 E-Ink fridge displays remain **deferred indefinitely**. Human-in-the-loop manual confirmation with run timers is the intended appliance model.
3. **`ROADMAP.md` Phases 2–5 are exploratory, not committed**: Culinary/Smart Pantry & Supermarket Pricing, The Digital Kitchen Bench, Chore Karma/Bounties/Photo Proof, and Ambient Hardware are visionary explorations. None should dictate current schema complexity or UI clutter; if any capability is promoted in the future, it must be designed for **IBM Carbon Design System v11** ([`DESIGN.md`](./DESIGN.md)).
4. **Not a corporate task manager**: No punitive overdue streaks, surveillance "last seen" timestamps, complex project hierarchies, or heavy administrative workflows.
5. **Not a multi-tenant public SaaS**: No public account registration, billing, multi-region WebSocket brokers, or cloud-provider lock-in.

---

## 8. Hardening & Alignment Status (Completed)

The gaps originally identified in [`docs/architecture-review-report.md`](./docs/architecture-review-report.md) have been resolved across Phase 0 (Iterations 1–9 of [`docs/iterative-refactor-plan.md`](./docs/iterative-refactor-plan.md)), `container-daemon-tailscale-hosting`, and `carbon-design-system-overhaul` (all archived in [`openspec/changes/archive/`](./openspec/changes/archive/)):

| Priority Area | Historical Defect / Drift | Resolved Target State |
| :--- | :--- | :--- |
| **Data Integrity & Safety** | Deleting a member hard-deletes their chore assignments (`delete-orphan` vs `SET NULL`) and audit logs; admins could lock out the household; duplicate appliance cycle steps could deadlock transitions. | **Resolved**: Member deletion preserves history and returns pending chores to Up-for-Grabs; last-admin/self-delete guarded; appliance steps strictly unique; atomic transactions (`UnitOfWork`) and `passive_deletes=True` appliance deletion cascade. |
| **Cross-Stack Contracts** | Missing `GET /api/v1/members`, missing `duty_instances_count`, broken `sw.js` push action, missing server-side timer-completion push, and timezone offset drift on elapsed timestamps. | **Resolved**: Complete, typed API contracts across backend schemas (`UtcDatetime` ISO 8601 UTC serialization), frontend hooks (`parseUtcDate`), service worker, and idempotent server-side timer sweeper with wake-gap recovery. |
| **Service & Frontend Hygiene** | 858-line `chore_service.py` monolith, 500+ line appliance God components, dual audio engines double-firing sounds, and un-cleared query cache on logout. | **Resolved**: Cohesive domain modules (`services/chores/`, `appliance_service.py`, `household_service.py`, `push_service.py`), `lazy="raise"` across ORM models, unified audio/haptic layer, WebSocket ticket auth, and clean session lifecycle. |
| **Design & Doc Alignment** | Legacy skeuomorphic/stationery UI, placeholder PWA icons, indigo manifest theme, and stale IoT webhook docs in `README.md`. | **Resolved**: Full `DESIGN.md` IBM Carbon v11 (`g10`/`g100`) compliance across every screen, `#161616`/`#f4f4f4` PWA manifest, non-root Podman/Docker + Tailscale daemon packaging, and synced `README.md` / `openspec/specs/`. |

---

## 9. Intent Alignment Decision Log (2026-12-26)

To resolve contradictions found across the repository, the following strategic decisions were explicitly confirmed:

1. **Product Scope**: **Focused domestic utility first** — harden Chores + Appliances per `docs/architecture-review-report.md` before considering any `ROADMAP.md` modules.
2. **Aesthetic Direction**: **IBM Carbon Design System v11 (`g10` / `g100`)** (`DESIGN.md`) governs the entire application; legacy stationery, Tailwind CSS, `roughjs`, `framer-motion`, and `lucide-react` patterns are retired.
3. **Deployment & Trust Model**: **Self-hosted for a trusted household** (Docker/home-server, zero-friction invite code + nickname/PIN, single-node friendly).
4. **IoT & Hardware Posture**: **Explicitly deferred / out of current scope** — human-in-the-loop manual confirmation and timers are the intended model; IoT/E-Ink stays non-binding future exploration.
