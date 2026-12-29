# Graph Report - chores  (2026-12-29)

## Corpus Check
- 264 files · ~189,023 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2238 nodes · 4423 edges · 153 communities (134 shown, 19 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 88 edges (avg confidence: 0.74)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2d6f5e56`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- models.py
- test_push_notifications.py
- MVP System Architecture & Design
- ApplianceIcon.tsx
- /opsx-archive Command
- test_appliance_state.py
- TallyCounter.tsx
- service.py
- 4. Detailed Iteration Specifications
- App.tsx
- ADDED Requirements
- Household Coordination App — Future Features & Product Roadmap
- Requirements
- Household Coordination App — Design System Specification
- ADDED Requirements
- Requirements
- package.json
- compilerOptions
- ChoreDutyView.tsx
- Requirements
- dev.sh
- devDependencies
- Requirement: Hybrid Completion Tracking
- Member
- test_chores_crud.py
- test_chore_rotation.py
- Architecture Review & Refactoring Report — Household Coordination App
- Requirements
- tactile-physics-and-gestures Specification
- MockWebSocket
- Requirements
- 4. Responsive Layout & Mobile-First Ergonomics
- ADDED Requirements
- ADDED Requirements
- NEW Requirements
- generative-stationery-rendering Specification
- timer_sweeper.py
- Decisions
- test_auth.py
- dependencies
- upsert_subscription
- UnitOfWork
- pushNotifications.ts
- 2026-08-26-paper-notebook-design-system/design.md
- Requirement: Core Appliance State Machine
- 2026-08-27-tactile-ui-revamp/design.md
- ADDED Requirements
- ADDED Requirements
- Requirement: Core Appliance State Machine
- Skill: openspec-apply-change
- Settings
- manifest.json
- 2026-08-26-paper-notebook-design-system/tasks.md
- Decisions
- Decisions
- test_chore_up_for_grabs.py
- compilerOptions
- 2026-08-27-tactile-ui-revamp/tasks.md
- Requirements
- test_migrations.py
- types/index.ts
- get_vapid_public_key
- 2026-08-26-paper-notebook-design-system/proposal.md
- 2026-08-27-refine-appliances-and-chores/proposal.md
- 2026-08-27-tactile-ui-revamp/proposal.md
- 2026-08-28-chore-bucket-rotation-and-uncheck/proposal.md
- ADDED Requirements
- Decisions
- Decisions
- Requirement: Progressive-Disclosure Appliance Tile Presentation
- REMOVED Requirements
- update_my_status
- env.py
- Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)
- DaemonRuntimeStatus
- test_daemon_cli.py
- ADDED Requirements
- AudioService
- factories.ts
- Q: Why does Member connect Core Database Models & Chore Service to Backend API Routers & Alembic Environment, Household Creation & Join Tests, Member Admin & Permissions Tests, and Web Push Subscriptions & Notification Service?
- Requirement: Chore Definition and Configuration
- 2026-08-27-refine-appliances-and-chores/tasks.md
- /opsx-explore Command
- /opsx-sync Command
- test_health.py
- appliance_service.py
- 2026-08-28-chore-bucket-rotation-and-uncheck/tasks.md
- Decisions
- Household Coordination App — Document of Intent
- test_daemon_runtime.py
- MockWebSocket
- Technical Design: Warm Minimalist UI Revamp
- Requirement: Core Appliance State Machine
- Decisions
- Backend Python Dependencies
- Requirement: Unified Chore Card Component
- 2026-09-12-custom-appliance-engine/proposal.md
- Frontend HTML Entrypoint
- 2026-12-26-architectural-deepening/proposal.md
- PWA 192px Icon
- PWA 512px App Icon
- App Vector SVG Icon (House with Checkmark Badge)
- Agent Instructions
- MVP Household Coordination Archive OpenSpec Metadata
- 2026-09-12-hybrid-development-setup/proposal.md
- 2026-09-12-warm-minimalist-ui-revamp/proposal.md
- Decisions
- 2026-09-12-custom-appliance-engine/tasks.md
- Implementation Tasks: Warm Minimalist UI Revamp
- 2026-09-12-hybrid-development-setup/tasks.md
- 3. Feature Specification: Advanced Chore Economics & Ledger
- @testing-library/user-event
- Docker Compose Profiles
- @types/node
- @types/react
- typescript
- pwaAssets.test.ts
- Iterative Refactor Plan — Household Coordination App
- appliances.py
- Requirement: Test Environment Indicator Badge and Mode-Switch Resilience
- 2026-12-26-architectural-deepening/tasks.md
- daemon.sh
- schemas.py
- 2026-12-29-daemon-test-environment/proposal.md
- test_households.py
- Requirement: Unified Household Onboarding and Authentication Service
- 2026-12-29-daemon-test-environment/tasks.md
- 0004_integrity_and_timer_notified.py
- 5. Feature Specification: Culinary Coordination, Smart Pantry & Recipe Cost Engine
- .__init__
- workers/__init__.py
- security.py
- events.py
- Requirement: Unified Chore Card Component
- entrypoint.sh
- regenerate_invite_code
- Tasks
- 2026-12-28-carbon-design-system-overhaul/proposal.md
- 2026-12-28-carbon-design-system-overhaul/tasks.md
- REMOVED Requirements
- REMOVED Requirements
- test_auth_cookies.py
- websocket.py
- household_service.py

## God Nodes (most connected - your core abstractions)
1. `UnitOfWork` - 78 edges
2. `Member` - 33 edges
3. `DaemonRuntimeStatus` - 31 edges
4. `Settings` - 30 edges
5. `MockWebSocket` - 27 edges
6. `AudioService` - 27 edges
7. `Household` - 25 edges
8. `PushSubscription` - 24 edges
9. `api` - 24 edges
10. `PushTarget` - 23 edges

## Surprising Connections (you probably didn't know these)
- `4-State Shared Appliance Tracking` --semantically_similar_to--> `Requirement: 4-State Core Appliance State Machine`  [INFERRED] [semantically similar]
  README.md → openspec/specs/appliance-tracking/spec.md
- `Intelligent Chore Rotation & Tracking` --semantically_similar_to--> `Requirement: Weekly Duty Assignment and Fair Rotation`  [INFERRED] [semantically similar]
  README.md → openspec/specs/chore-management/spec.md
- `Zero-Friction Roommate Onboarding & Auth` --semantically_similar_to--> `Requirement: Roommate Join via Invite Code`  [INFERRED] [semantically similar]
  README.md → openspec/specs/household-core/spec.md
- `Real-Time Live Sync & Web Push Notifications` --semantically_similar_to--> `Requirement: Real-Time In-App WebSocket Broadcasting`  [INFERRED] [semantically similar]
  README.md → openspec/specs/notification-system/spec.md
- `openspec-onboard Skill` --semantically_similar_to--> `/opsx-onboard Command`  [INFERRED] [semantically similar]
  .opencode/skills/openspec-onboard/SKILL.md → .opencode/commands/opsx-onboard.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **OpenSpec Core Domain Capabilities** — openspec_specs_household_core_spec_household_core, openspec_specs_chore_management_spec_chore_management, openspec_specs_appliance_tracking_spec_appliance_tracking, openspec_specs_notification_system_spec_notification_system [EXTRACTED 1.00]
- **OpenSpec Change Lifecycle Flow** — _agent_skills_openspec_new_change_skill_skill, _agent_skills_openspec_continue_change_skill_skill, _agent_skills_openspec_apply_change_skill_skill, _agent_skills_openspec_verify_change_skill_skill, _agent_skills_openspec_sync_specs_skill_skill, _agent_skills_openspec_archive_change_skill_skill [EXTRACTED 1.00]
- **OpenSpec Ideation to Specification Transition** — _agent_skills_openspec_explore_skill_skill, _agent_skills_openspec_explore_skill_discovery_mindset, _agent_skills_openspec_explore_skill_artifact_decision_capture, _agent_skills_openspec_new_change_skill_skill [EXTRACTED 1.00]
- **OpenSpec Verification Dimensions Framework** — _agent_skills_openspec_verify_change_skill_three_dimensional_verification, _agent_skills_openspec_verify_change_skill_issue_severity_classification, _agent_skills_openspec_verify_change_skill_graceful_degradation [EXTRACTED 1.00]
- **Appliance IoT Sensor & Push Notification Flow** — openspec_specs_appliance_tracking_spec_four_state_machine, openspec_specs_appliance_tracking_spec_sensor_webhook, openspec_specs_notification_system_spec_appliance_push_notifications, openspec_specs_notification_system_spec_websocket_broadcasting [INFERRED 0.85]
- **OpenSpec Alternative Workflows** — _opencode_commands_opsx_explore_explore_command, _opencode_commands_opsx_ff_ff_command, _opencode_commands_opsx_sync_sync_command, _opencode_commands_opsx_bulk_archive_bulk_archive_command [INFERRED 0.85]
- **OpenSpec Core Skills Suite** — _opencode_skills_openspec_new_change_skill_new_change_skill, _opencode_skills_openspec_continue_change_skill_continue_change_skill, _opencode_skills_openspec_apply_change_skill_apply_change_skill, _opencode_skills_openspec_verify_change_skill_verify_change_skill, _opencode_skills_openspec_archive_change_skill_archive_change_skill, _opencode_skills_openspec_onboard_skill_onboard_skill [INFERRED 0.95]
- **OpenSpec Standard Change Pipeline** — _opencode_commands_opsx_new_new_command, _opencode_commands_opsx_continue_continue_command, _opencode_commands_opsx_apply_apply_command, _opencode_commands_opsx_verify_verify_command, _opencode_commands_opsx_archive_archive_command [INFERRED 0.95]

## Communities (153 total, 19 thin omitted)

### Community 0 - "models.py"
Cohesion: 0.08
Nodes (71): Base, Appliance, ApplianceStateLog, Chore, ChoreAssignment, ChoreLog, Household, Member (+63 more)

### Community 1 - "test_push_notifications.py"
Cohesion: 0.10
Nodes (44): dispatch_push_isolated(), DomainEvent, PushTarget, Any, UUID, _build_vapid_sub_claim(), create_appliance_payload(), create_appliance_timer_payload() (+36 more)

### Community 2 - "MVP System Architecture & Design"
Cohesion: 0.05
Nodes (44): Decision: Python FastAPI Backend, Decision: Invite Code + Nickname & PIN Authentication, Decision: Multi-Household Scoped PostgreSQL Database, Decision: In-Memory WebSocket Rooms per Household, Decision: Weekly Duty Responsibility Shifts, Database Schema Design (ERD), MVP System Architecture & Design, MVP Household Coordination Proposal (+36 more)

### Community 3 - "ApplianceIcon.tsx"
Cohesion: 0.10
Nodes (35): AddApplianceModal(), AddApplianceModalProps, ApplianceCard(), ApplianceCardProps, formatUpdatedLabel(), ApplianceDashboard(), APPLIANCE_PRESET_TEMPLATES, ApplianceGlyphProps (+27 more)

### Community 4 - "/opsx-archive Command"
Cohesion: 0.07
Nodes (35): /opsx-apply Command, Store Selection Mechanism, Task-Driven Implementation Flow, /opsx-archive Command, Change Archival Workflow, Pre-Archive Validation Check, Batch Change Archival Workflow, /opsx-bulk-archive Command (+27 more)

### Community 5 - "test_appliance_state.py"
Cohesion: 0.33
Nodes (15): AsyncClient, asyncio, AsyncSession, test_appliance_forced_state_transition(), test_appliance_invalid_transition_without_force_fails(), test_appliance_reset_cycle_endpoint(), test_appliance_sequential_state_transitions(), test_appliance_state_cross_household_returns_404() (+7 more)

### Community 6 - "TallyCounter.tsx"
Cohesion: 0.38
Nodes (4): TallyCluster(), TallyCounter(), TallyCounterProps, VERTICAL_X

### Community 7 - "service.py"
Cohesion: 0.12
Nodes (60): ChoreNotFoundError, ChorePermissionError, ChoreValidationError, ChoreAssignmentOut, attach_duty_counts(), get_assignment_for_household(), load_current_member_weights(), load_rotation_context() (+52 more)

### Community 8 - "4. Detailed Iteration Specifications"
Cohesion: 0.04
Nodes (49): 4. Detailed Iteration Specifications, Concrete Changes, Concrete Changes, Concrete Changes, Concrete Changes, Concrete Changes, Concrete Changes, Concrete Changes (+41 more)

### Community 10 - "App.tsx"
Cohesion: 0.10
Nodes (19): App(), MainAppProps, queryClient, RootView(), ThemedRoot(), NavTab, formatErrorMessage(), Onboarding() (+11 more)

### Community 11 - "ADDED Requirements"
Cohesion: 0.08
Nodes (25): ADDED Requirements, Purpose, Requirement: Daemon runtime health, readiness observability, and cooperative SIGTERM shutdown, Requirement: Hardened non-root container daemon packaging with Podman and Docker parity, Requirement: Laptop sleep/wake resilience, timer-sweeper catch-up, and persistent client reconnect, Requirement: Multi-instance concurrency for at least 8 simultaneous clients, Requirement: Tailscale Serve HTTPS/WSS ingress and reverse-proxy compatibility, Requirement: Thin host daemon lifecycle CLI and OS login auto-start bootstrap (+17 more)

### Community 12 - "Household Coordination App — Future Features & Product Roadmap"
Cohesion: 0.13
Nodes (15): 1. Executive Roadmap Vision & Philosophy, 2.1 Overview & Motivation, 2.2 Functional Architecture & State Graph Builder, 2. Feature Specification: Fully Customizable Appliance Engine *(Phase 1 — Core Shipped)*, 4.1 Home Assistant & MQTT Webhook Ingestion, 4.2 Fridge Magnet E-Ink Dashboard (Hardware Client), 4. Feature Specification: Ambient Hardware & Local IoT Bridge, 6.1 Design Philosophy: "The Internet as a Bench" (+7 more)

### Community 13 - "Requirements"
Cohesion: 0.17
Nodes (11): Purpose, Requirement: Micro-Haptic Signatures, Requirement: Zero-Dependency Web Audio Synthesizer, Requirement: Zero-Latency Optimistic UI Mutations, Requirements, Scenario: Appliance state advancement haptic pulse, Scenario: Audio click on primary completion, Scenario: Audio muting control (+3 more)

### Community 14 - "Household Coordination App — Design System Specification"
Cohesion: 0.11
Nodes (19): 1. Core Vision & Design Philosophy, 2.1 Official Theme Pairing & Layer Nesting, 2.2 Semantic Status Mapping (Carbon `Tag` & Support Tokens), 2. Themes & Color Token Architecture, 3. Typography (IBM Plex), 5.1 Desktop (`>= 672px`): Carbon UI Shell (`48px` Header), 5.2 Mobile (`< 672px`): Slim `48px` Header + Fixed Bottom Tab Bar, 5. Application Shell & Navigation (+11 more)

### Community 15 - "ADDED Requirements"
Cohesion: 0.09
Nodes (21): ADDED Requirements, Requirement: Interactive Component Presentation & Functional Integrity, Requirement: Lightweight CSS 3D Page Turn Engine, Requirement: Procedural Web Audio Sound Engine, Requirement: Reusable Stationery Primitives, Requirement: Stationery Color Palette and Theme Tokens, Requirement: Typographic Hierarchy and 24px Baseline Grid, Scenario: 1-tap appliance state advancement with stamp animation (+13 more)

### Community 16 - "Requirements"
Cohesion: 0.10
Nodes (20): Purpose, Requirement: 4-State Ergonomic Button System, Requirement: 60-30-10 Warm Anti-Glare Color Palette, Requirement: IdentitySticker Primitive for Roommates and Chores, Requirement: Intentional Negative Space and Seamless Unified Canvas, Requirement: StatusStamp Primitive for System State Output, Requirement: Zero-Dependency Web Audio Synthesizer, Requirements (+12 more)

### Community 17 - "package.json"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, dev, preview, test, type (+1 more)

### Community 18 - "compilerOptions"
Cohesion: 0.05
Nodes (26): ResizeObserverShim, compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution (+18 more)

### Community 19 - "ChoreDutyView.tsx"
Cohesion: 0.11
Nodes (33): ChoreCard(), ChoreCardProps, ChoreCardVariant, formatChorePoints(), ChoreDutyView(), mockUpdateStatus, mockRefreshMe, mockUpdateStatus (+25 more)

### Community 20 - "Requirements"
Cohesion: 0.10
Nodes (20): developer-environment Specification, Purpose, Requirement: Containerized Database Isolation and Service Profiles, Requirement: Database Readiness Verification, Requirement: Graceful Local Process Lifecycle and Signal Trapping, Requirement: Modular Developer Orchestration Runner, Requirement: Standalone Database Migration Pipeline, Requirements (+12 more)

### Community 21 - "dev.sh"
Cohesion: 0.23
Nodes (11): cleanup(), resolve_frontend(), resolve_uvicorn(), run_migrations(), dev.sh script, start_backend(), start_db(), start_frontend() (+3 more)

### Community 22 - "devDependencies"
Cohesion: 0.12
Nodes (17): devDependencies, jsdom, @testing-library/jest-dom, @testing-library/react, @types/canvas-confetti, @types/react-dom, vite, @vitejs/plugin-react (+9 more)

### Community 23 - "Requirement: Hybrid Completion Tracking"
Cohesion: 0.12
Nodes (15): ADDED Requirements, MODIFIED Requirements, Requirement: Collaborative Weekly Chore Reassignment, Requirement: Dynamic Bucket Placement for New Chores, Requirement: Hybrid Completion Tracking, Requirement: Weekly Duty Assignment and Fair Rotation, Scenario: Adding a chore mid-week, Scenario: Away member handling in bucket rotation (+7 more)

### Community 24 - "Member"
Cohesion: 0.11
Nodes (27): Header(), HeaderProps, NAV_ITEMS, SettingsView(), SettingsViewProps, AudioContextValue, AudioProvider(), AudioReactContext (+19 more)

### Community 25 - "test_chores_crud.py"
Cohesion: 0.34
Nodes (14): AsyncClient, asyncio, AsyncSession, test_chore_unauthenticated_returns_401(), test_create_chore_auto_generates_weekly_assignment(), test_create_chore_continuous_duty(), test_create_chore_success(), test_create_chore_validation_effort_weight() (+6 more)

### Community 26 - "test_chore_rotation.py"
Cohesion: 0.31
Nodes (16): AsyncClient, asyncio, AsyncSession, test_cyclical_rotation_across_multiple_weeks(), test_get_assignments_default_current_week(), test_greedy_lpt_partitioning_varied_weights(), test_mid_week_create_chore_places_in_lowest_current_bucket(), test_mid_week_new_chore_placement_in_lowest_bucket() (+8 more)

### Community 27 - "Architecture Review & Refactoring Report — Household Coordination App"
Cohesion: 0.05
Nodes (38): 1. Executive Summary & Architectural Health Scorecard, 2. Knowledge Graph & Module Boundary Overview (`graphify-out`), 3.1 Backend Shallow Layers & Dead Abstractions, 3.2 Frontend Shallow Wrappers & Legacy Compatibility Shims, 3. Shallow Interfaces & Pass-Through Abstractions, 4.1 Backend Duplication, 4.2 Frontend Duplication, 4. Code Duplication & Copy-Paste Hotspots (+30 more)

### Community 28 - "Requirements"
Cohesion: 0.14
Nodes (13): ambient-hardware-pwa-integration Specification, Purpose, Requirement: Countertop Screen Wake Lock Kiosk Mode, Requirement: Dynamic App Icon Badging, Requirement: Interactive Push Notification Action Handlers, Requirement: Native Web Share API Export, Requirements, Scenario: Clearing app badge when no action required (+5 more)

### Community 29 - "tactile-physics-and-gestures Specification"
Cohesion: 0.50
Nodes (3): Purpose, Requirements, tactile-physics-and-gestures Specification

### Community 30 - "MockWebSocket"
Cohesion: 0.08
Nodes (52): client(), db_session(), make_appliance(), make_chore(), make_household(), make_member(), MockWebSocket, Any (+44 more)

### Community 31 - "Requirements"
Cohesion: 0.05
Nodes (40): container-daemon-hosting Specification, Purpose, Requirement: Daemon runtime health, readiness observability, and cooperative SIGTERM shutdown, Requirement: Hardened non-root container daemon packaging with Podman and Docker parity, Requirement: Isolated container daemon test environment overlay and project separation, Requirement: Laptop sleep/wake resilience, timer-sweeper catch-up, and persistent client reconnect, Requirement: Multi-instance concurrency for at least 8 simultaneous clients, Requirement: Reboot-safe production recovery and mode-aware daemon lifecycle switching (+32 more)

### Community 32 - "4. Responsive Layout & Mobile-First Ergonomics"
Cohesion: 0.50
Nodes (4): 4.1 Carbon 2x Responsive Grid, 4.2 Touch Ergonomics & Mobile-Friendly Carbon Variants, 4.3 Spacing Scale & Vertical Rhythm (Proximity Rules), 4. Responsive Layout & Mobile-First Ergonomics

### Community 33 - "ADDED Requirements"
Cohesion: 0.17
Nodes (11): ADDED Requirements, Requirement: Countertop Screen Wake Lock Kiosk Mode, Requirement: Dynamic App Icon Badging, Requirement: Interactive Push Notification Action Handlers, Requirement: Native Web Share API Export, Scenario: Clearing app badge when no action required, Scenario: Disabling countertop kiosk mode or tab visibility lost, Scenario: Emptying appliance directly from OS notification (+3 more)

### Community 34 - "ADDED Requirements"
Cohesion: 0.17
Nodes (11): ADDED Requirements, Requirement: Inertial Touch Gesture Page Turns, Requirement: Spring Physics and Shared Element Transitions, Requirement: Tension-Based Drag to Claim, Scenario: Dragging sticky note past tear-off threshold, Scenario: Expanding appliance card into detailed slip, Scenario: Morphing chore card into swap proposal slip, Scenario: Releasing drag below threshold (+3 more)

### Community 35 - "NEW Requirements"
Cohesion: 0.11
Nodes (18): NEW Requirements, Requirement: Containerized Database Isolation and Service Profiles, Requirement: Database Readiness Verification, Requirement: Graceful Local Process Lifecycle and Signal Trapping, Requirement: Modular Developer Orchestration Runner, Requirement: Standalone Database Migration Pipeline, Scenario: Detecting missing Python dependencies, Scenario: Gating on database readiness during container boot (+10 more)

### Community 36 - "generative-stationery-rendering Specification"
Cohesion: 0.33
Nodes (5): generative-stationery-rendering Specification, Purpose, Requirement: Micro-Particle Paper Fleck Bursts, Requirements, Scenario: Triggering celebration on all weekly chores completed

### Community 37 - "timer_sweeper.py"
Cohesion: 0.14
Nodes (26): EventPublisher, get_uow(), InMemoryWebSocketPublisher, async_sessionmaker, AsyncSession, Protocol, async_sessionmaker, AsyncSession (+18 more)

### Community 38 - "Decisions"
Cohesion: 0.10
Nodes (19): 1. Separate `compose.daemon.yaml` + `compose.podman.yaml` with Service-Specific Hardening, 2. In-Process `DaemonRuntimeStatus` + `/healthz` & `/readyz` in FastAPI, 3. Monotonic vs. Wall-Clock Wake Detection + Persistent Frontend Reconnect, 4. Concurrent Timeout-Bounded WebSocket Broadcasts + Right-Sized Async Pool for ≥ 8 Instances, 5. Host Tailscale Serve + Loopback Binding (`127.0.0.1:${APP_PORT:-3000}`), 6. Thin Host Lifecycle Script (`scripts/daemon.sh`) with OS Auto-Start, Context, Decisions (+11 more)

### Community 39 - "test_auth.py"
Cohesion: 0.24
Nodes (19): reset_login_rate_limiter(), AsyncClient, asyncio, fixture, _reset_rate_limiter(), test_cors_origin_regex_allows_tailscale_and_blank_disables_wildcard(), test_get_current_member_me_authenticated(), test_get_current_member_me_invalid_token() (+11 more)

### Community 40 - "dependencies"
Cohesion: 0.11
Nodes (19): canvas-confetti, @carbon/icons-react, @carbon/react, @carbon/styles, clsx, dependencies, canvas-confetti, @carbon/icons-react (+11 more)

### Community 41 - "upsert_subscription"
Cohesion: 0.29
Nodes (8): delete, Member, post, subscribe(), unsubscribe(), PushSubscriptionCreate, Member, upsert_subscription()

### Community 42 - "UnitOfWork"
Cohesion: 0.22
Nodes (27): UnitOfWork, activate_rotation(), claim_chore_assignment(), complete_chore_assignment(), create_chore(), deactivate_rotation(), delete_chore(), get_chore() (+19 more)

### Community 43 - "pushNotifications.ts"
Cohesion: 0.53
Nodes (7): MainApp(), usePushNotifications(), getPushSubscription(), isPushSupported(), subscribeToPush(), unsubscribeFromPush(), urlBase64ToUint8Array()

### Community 44 - "2026-08-26-paper-notebook-design-system/design.md"
Cohesion: 0.20
Nodes (9): Context, Decision 1: Pure CSS 3D Transforms over Three.js / WebGL, Decision 2: Procedural Web Audio API over Audio Asset Bundling, Decision 3: Modular Stationery Component Primitives (`frontend/src/components/stationery/`), Decision 4: CSS Variable Token Bridge with Tailwind Config Extension, Decisions, Goals / Non-Goals, Migration Plan (+1 more)

### Community 45 - "Requirement: Core Appliance State Machine"
Cohesion: 0.20
Nodes (9): MODIFIED Requirements, Requirement: Core Appliance State Machine, Requirement: Preset and Custom Appliance Management, Scenario: Adding a preset appliance, Scenario: Advancing dishwasher through streamlined cycle, Scenario: Advancing washer or dryer through cycle with ready stamp, Scenario: Creating a household with default appliance presets, Scenario: Disallowing custom appliance type creation in standard UI (+1 more)

### Community 46 - "2026-08-27-tactile-ui-revamp/design.md"
Cohesion: 0.20
Nodes (9): 1. Framer Motion for Spring Physics and Layout Morphing, 2. Rough.js for Procedural Hand-Drawn Inking & Tally Marks, 3. Procedural Multi-Sensory Audio & Micro-Haptics, 4. Progressive Enhancement for Hardware & PWA APIs, Context, Decisions, Goals / Non-Goals, Migration Plan (+1 more)

### Community 47 - "ADDED Requirements"
Cohesion: 0.20
Nodes (9): ADDED Requirements, Requirement: Micro-Particle Paper Fleck Bursts, Requirement: Organic Continuous Duty Tally Mark Clusters, Requirement: Procedural Hand-Drawn Inking, Scenario: Animating pencil scribble strikethrough, Scenario: Rendering diagonal crossbar on fifth tally, Scenario: Rendering organic hand-drawn checkboxes, Scenario: Rendering tally mark vertical strokes (+1 more)

### Community 48 - "ADDED Requirements"
Cohesion: 0.20
Nodes (9): ADDED Requirements, Requirement: Micro-Haptic Signatures, Requirement: Velocity-Sensitive Multi-Sensory Audio, Requirement: Zero-Latency Optimistic UI Mutations, Scenario: Heavy action resonance modulation, Scenario: Optimistic appliance state advancement, Scenario: Pencil checkbox toggle haptic tick, Scenario: Rapid sequential checkoff sound variation (+1 more)

### Community 49 - "Requirement: Core Appliance State Machine"
Cohesion: 0.11
Nodes (17): ADDED Requirements, MODIFIED Requirements, Requirement: Core Appliance State Machine, Requirement: Mandatory Run Timers and Human Confirmation, Requirement: Preset and Custom Appliance Management, Scenario: Aborting / Resetting an active cycle, Scenario: Advancing appliance to its deterministic next state, Scenario: Creating a custom appliance with a linear cycle (+9 more)

### Community 50 - "Skill: openspec-apply-change"
Cohesion: 0.07
Nodes (35): Change Selection & Prompting, Task Implementation Loop, Planning Context & Artifact Loader, Skill: openspec-apply-change, Task Progress Tracking & Checkbox Updates, Change Archival Sequence, Pre-Archive Verification Guard, Skill: openspec-archive-change (+27 more)

### Community 51 - "Settings"
Cohesion: 0.14
Nodes (9): field_validator, model_validator, Settings, build_engine_kwargs(), test_settings_rejects_default_jwt_secret_in_production(), parametrize, TestConcurrencyAndProxyConfig, TestRuntimeModeMetadata (+1 more)

### Community 52 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, description, display, icons, name, short_name, start_url, theme_color

### Community 53 - "2026-08-26-paper-notebook-design-system/tasks.md"
Cohesion: 0.22
Nodes (8): 1. Foundation & Asset Setup, 2. Stationery Component Primitives, 3. Procedural Sound Engine & CSS 3D Navigation, 4. Appliance Dashboard Refactoring, 5. Chore Duty View & Ruled Paper Refactoring, 6. Up-For-Grabs Memo Board & Paperclipped Modals, 7. Onboarding Cover & Settings Refactoring, 8. Verification & Visual Audit

### Community 54 - "Decisions"
Cohesion: 0.22
Nodes (8): Context, Decision 1: Restrict Appliance Creation in Frontend vs. Backend Schema, Decision 2: Dishwasher State Machine Streamlining, Decision 3: Washer & Dryer Stamp Clarity, Decision 4: Chore Creation UI & Current Week Assignment Seeding, Decisions, Goals / Non-Goals, Risks / Trade-offs

### Community 55 - "Decisions"
Cohesion: 0.22
Nodes (8): 1. Partitioning Strategy: Greedy LPT (Longest Processing Time) Bucket Partitioning, 2. Cyclical Weekly Rotation, 3. Separation of Persistent Buckets and Transient Weekly Overrides, 4. Assigned Member Check / Uncheck Authorization, Context, Decisions, Goals / Non-Goals, Risks / Trade-offs

### Community 56 - "test_chore_up_for_grabs.py"
Cohesion: 0.44
Nodes (8): AsyncClient, asyncio, AsyncSession, test_claim_active_member_chore_rejected(), test_claim_completed_chore_fails(), test_up_for_grabs_cross_household_returns_404(), test_up_for_grabs_pool_and_claim_unassigned(), test_up_for_grabs_pool_includes_away_member_chores()

### Community 57 - "compilerOptions"
Cohesion: 0.22
Nodes (8): compilerOptions, allowSyntheticDefaultImports, composite, module, moduleResolution, skipLibCheck, include, vite.config.ts

### Community 58 - "2026-08-27-tactile-ui-revamp/tasks.md"
Cohesion: 0.25
Nodes (7): 1. Dependencies and Foundation Setup, 2. Spring Physics and Layout Animations, 3. Generative Inking, Checkboxes and Tally Clusters, 4. Gesture Physics and Swipe Navigation, 5. Multi-Sensory Audio and Micro-Haptics, 6. Ambient Hardware and PWA Integrations, 7. Verification and Testing

### Community 59 - "Requirements"
Cohesion: 0.08
Nodes (25): carbon-design-system Specification, Purpose, Requirement: Carbon 2x Responsive Grid and Mobile Touch Ergonomics, Requirement: Carbon UI Shell with Mobile Bottom Navigation, Requirement: Geometric Continuous Duty Tally Indicators, Requirement: Official Carbon v11 Foundation and Theme Pairing, Requirement: Onboarding Clarity and Validation, Requirement: Standardized Carbon Feedback, Modals, Loading States, and Toggles (+17 more)

### Community 60 - "test_migrations.py"
Cohesion: 0.22
Nodes (4): alembic_config(), asyncio, fixture, test_async_migration_upgrade_and_downgrade()

### Community 61 - "types/index.ts"
Cohesion: 0.17
Nodes (17): api, ApiError, getStoredToken(), request(), setStoredToken(), AuthContext, AuthProvider(), useHouseholdWebSocket() (+9 more)

### Community 63 - "2026-08-26-paper-notebook-design-system/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 64 - "2026-08-27-refine-appliances-and-chores/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 65 - "2026-08-27-tactile-ui-revamp/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 66 - "2026-08-28-chore-bucket-rotation-and-uncheck/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 67 - "ADDED Requirements"
Cohesion: 0.11
Nodes (18): ADDED Requirements, Requirement: Carbon 2x Responsive Grid and Mobile Touch Ergonomics, Requirement: Carbon UI Shell with Mobile Bottom Navigation, Requirement: Geometric Continuous Duty Tally Indicators, Requirement: Official Carbon v11 Foundation and Theme Pairing, Requirement: Onboarding Clarity and Validation, Requirement: Standardized Carbon Feedback, Modals, Loading States, and Toggles, Scenario: Confirming destructive or household-wide actions (+10 more)

### Community 68 - "Decisions"
Cohesion: 0.17
Nodes (11): Context, Decision 1: Positional Step Slots (`state_step_1` .. `state_step_5`) on `appliances`, Decision 2: Canonical Universe of Supported States, Decision 3: Deterministic Next-State Computation, Decision 4: Mandatory Run Timer & Confirmation Gate, Decision 5: Cycle Interruption / Abort Action, Decision 6: Editing Cycle Steps with Auto-Reset Safeguard, Decision 7: Legacy Appliance Migration Strategy (+3 more)

### Community 69 - "Decisions"
Cohesion: 0.15
Nodes (12): Context, Decision 1: Official `@carbon/react` + `@carbon/styles` + `@carbon/icons-react` and Safe Incremental Tailwind Retirement, Decision 2: Carbon `g10` (Light) + `g100` (Dark), Portal Theme Zones, and `<Layer>` Nesting, Decision 3: Carbon `48px` UI Shell on Desktop + Semantic Carbon-Tokenized Fixed Bottom Bar on Mobile, Decision 4: Progressive Disclosure via `OverflowMenu`, Lifted Confirmation Modals, and Unambiguous Card CTAs, Decision 5: Backend `DELETE /api/v1/appliances/{appliance_id}` & Full `UtcDatetime` Serialization, Decision 6: Geometric Tally Counter (Zero `roughjs`), Domestic Icons & Retained Optional Audio/Confetti, Decisions (+4 more)

### Community 70 - "Requirement: Progressive-Disclosure Appliance Tile Presentation"
Cohesion: 0.15
Nodes (12): ADDED Requirements, MODIFIED Requirements, Requirement: Appliance Deletion Lifecycle, Requirement: Progressive-Disclosure Appliance Tile Presentation, Requirement: Real-Time Elapsed Time and Activity Logging, Scenario: Aborting a running or mid-cycle appliance with confirmation, Scenario: Attempting to delete an appliance from another household, Scenario: Deleting an appliance via UI and API (+4 more)

### Community 71 - "REMOVED Requirements"
Cohesion: 0.15
Nodes (12): MODIFIED Requirements, REMOVED Requirements, Requirement: 4-State Ergonomic Button System, Requirement: 60-30-10 Warm Anti-Glare Color Palette, Requirement: IdentitySticker Primitive for Roommates and Chores, Requirement: Intentional Negative Space and Seamless Unified Canvas, Requirement: Micro-Haptic Signatures, Requirement: StatusStamp Primitive for System State Output (+4 more)

### Community 72 - "update_my_status"
Cohesion: 0.67
Nodes (4): patch, update_my_status(), MemberStatusUpdate, update_member_status()

### Community 73 - "env.py"
Cohesion: 0.26
Nodes (11): do_run_migrations(), Run migrations in 'online' mode., Run migrations in 'offline' mode., Run migrations in 'online' mode using async engine., Run migrations in 'online' mode using sync engine., run_async_migrations(), _run_async_migrations_sync(), run_migrations_offline() (+3 more)

### Community 74 - "Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)"
Cohesion: 0.29
Nodes (7): 1. Current State & Completed Hardening (Phase 0 — Iterations 1–9), 2. Architecture Snapshot, 3. Completed & Archived OpenSpec Changes, 4. Next Steps, 5. Knowledge Graph & Future Roadmap, 6. Working Conventions (`GEMINI.md`), Session Handoff — Household Coordination App (`sabetsain/chore-tracking`)

### Community 75 - "DaemonRuntimeStatus"
Cohesion: 0.10
Nodes (7): DaemonRuntimeStatus, Any, datetime, Concurrency-safe tracker for daemon lifecycle and background health., MonkeyPatch, TestDaemonRuntimeStatus, DaemonState

### Community 76 - "test_daemon_cli.py"
Cohesion: 0.37
Nodes (22): _compose_calls(), _compose_subcommand(), _git(), _init_git_repo(), _make_stub_env(), _populate_repo(), Any, parametrize (+14 more)

### Community 77 - "ADDED Requirements"
Cohesion: 0.11
Nodes (17): ADDED Requirements, Requirement: Isolated container daemon test environment overlay and project separation, Requirement: Reboot-safe production recovery and mode-aware daemon lifecycle switching, Requirement: Runtime app mode metadata on health and meta endpoints, Requirement: Same-Origin Production Web Push Self-Healing After Test Mode, Scenario: Backup command refuses to archive test database as production backup, Scenario: Building test mode from an unmerged git worktree or feature directory, Scenario: Default production daemon reports production mode (+9 more)

### Community 79 - "factories.ts"
Cohesion: 0.32
Nodes (9): ChoreLogModal(), ChoreLogModalProps, makeAppliance(), makeApplianceLog(), makeAssignment(), makeChore(), makeHousehold(), makeMember() (+1 more)

### Community 80 - "Q: Why does Member connect Core Database Models & Chore Service to Backend API Routers & Alembic Environment, Household Creation & Join Tests, Member Admin & Permissions Tests, and Web Push Subscriptions & Notification Service?"
Cohesion: 0.40
Nodes (4): Answer, Outcome, Q: Why does Member connect Core Database Models & Chore Service to Backend API Routers & Alembic Environment, Household Creation & Join Tests, Member Admin & Permissions Tests, and Web Push Subscriptions & Notification Service?, Source Nodes

### Community 81 - "Requirement: Chore Definition and Configuration"
Cohesion: 0.40
Nodes (4): MODIFIED Requirements, Requirement: Chore Definition and Configuration, Scenario: Creating a new chore from UI, Scenario: Immediate assignment generation on chore creation

### Community 82 - "2026-08-27-refine-appliances-and-chores/tasks.md"
Cohesion: 0.40
Nodes (4): 1. Backend Transition & Chore Assignment Adjustments, 2. Appliance UI & Rubber Stamp Improvements, 3. Chore Creation UI Implementation, 4. End-to-End Verification & Graph Update

### Community 83 - "/opsx-explore Command"
Cohesion: 0.50
Nodes (4): Exploratory Thinking & Ideation Mode, /opsx-explore Command, openspec-explore Skill, Thinking Partner Protocol

### Community 84 - "/opsx-sync Command"
Cohesion: 0.50
Nodes (4): Delta Spec Synchronization, /opsx-sync Command, Delta Sync Protocol, openspec-sync-specs Skill

### Community 85 - "test_health.py"
Cohesion: 0.27
Nodes (17): AsyncClient, asyncio, fixture, MonkeyPatch, _reset_daemon_runtime(), test_endpoints_reflect_test_mode_and_git_ref(), test_health_check(), test_healthz_returns_runtime_snapshot_when_running() (+9 more)

### Community 86 - "appliance_service.py"
Cohesion: 0.26
Nodes (22): Appliance, ApplianceStateLog, ApplianceNotFoundError, ApplianceTransitionError, ApplianceValidationError, _clear_timer_fields(), create_appliance(), delete_appliance() (+14 more)

### Community 87 - "2026-08-28-chore-bucket-rotation-and-uncheck/tasks.md"
Cohesion: 0.50
Nodes (3): 1. Backend Core & API Implementation (TDD), 2. Frontend Stationery UI & Interaction (TDD), 3. End-to-End Verification & Knowledge Graph Sync

### Community 91 - "Decisions"
Cohesion: 0.15
Nodes (12): Context, Decision 1: Deep Backend Domain Services with Explicit Domain Exceptions, Decision 2: Encapsulation of Transaction Commits and Real-Time Sync, Decision 3: Removal of Speculative IoT Smart Plug Power Ingestion, Decision 4: Delegated Seeding via Appliance Service, Decision 5: Frontend Domain-Split Hooks with Optional Domain Prop Injection, Decision 6: Unified `ChoreCard.tsx` Aligned with Warm Minimalist Functionalism, Decisions (+4 more)

### Community 92 - "Household Coordination App — Document of Intent"
Cohesion: 0.14
Nodes (14): 1. Purpose & Precedence, 2. Executive Statement of Intent, 3. Target Audience, Deployment & Trust Model, 4.1 Household & Presence Core, 4.2 Equitable Chore Coordination, 4.3 Shared Appliance Lifecycle Tracking, 4.4 Real-Time Sync & Mobile-First PWA, 4. Core Product Capabilities (+6 more)

### Community 93 - "test_daemon_runtime.py"
Cohesion: 0.13
Nodes (10): check_clock_sanity(), compute_backoff_seconds(), detect_wake_gap(), Daemon runtime state tracking and deterministic sleep/wake helpers. Keeps…, Return True when wall-clock elapsed exceeds monotonic elapsed by more than…, Return True when wall clock has not jumped backward beyond the allowed skew…, Return bounded exponential backoff seconds: 5 -> 15 -> 30 -> 60 (0 for <= 0…, asyncio (+2 more)

### Community 95 - "Technical Design: Warm Minimalist UI Revamp"
Cohesion: 0.20
Nodes (9): 1. Architectural Approach, 2. CSS Variable Overhaul (`frontend/src/index.css`), 3.1 `StatusStamp.tsx`, 3.2 `IdentitySticker.tsx`, 3.3 The 4-State Button Pattern, 3. Tactile Primitives Specification, 4. Web Audio Synthesizer (`soundEffects.ts`), 5. Deprecation & Cleanup Plan (+1 more)

### Community 96 - "Requirement: Core Appliance State Machine"
Cohesion: 0.18
Nodes (10): MODIFIED Requirements, REMOVED Requirements, Requirement: Core Appliance State Machine, Requirement: Seeding Default Appliances, Requirement: Sensor-Ready Event Webhook, Scenario: Advancing appliance state through domain service, Scenario: Appliance not found in household, Scenario: Enforcing domain exceptions on invalid transition (+2 more)

### Community 97 - "Decisions"
Cohesion: 0.22
Nodes (8): Context, Decision 1: Compose Service Profiles (`profiles: ["full"]`), Decision 2: Standalone Shell Migration Runner (`scripts/migrate.sh`), Decision 3: Socket & `pg_isready` Readiness Gate (`scripts/wait-for-db.sh`), Decision 4: Signal Trapping & Process Group Management in `scripts/dev.sh`, Decision 5: Separation of Concerns & Alembic DAG Freeze, Decisions, Goals / Non-Goals

### Community 100 - "Requirement: Unified Chore Card Component"
Cohesion: 0.18
Nodes (10): ADDED Requirements, MODIFIED Requirements, Requirement: Unified Chore Card Component, Requirement: Unified Chore Domain Service, Scenario: Chore or duty not found, Scenario: Enforcing domain exceptions on invalid chore operations, Scenario: Operating on chore duties through domain service, Scenario: Rendering interactive personal duty card (+2 more)

### Community 101 - "2026-09-12-custom-appliance-engine/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 103 - "2026-12-26-architectural-deepening/proposal.md"
Cohesion: 0.20
Nodes (9): 1. Deep Backend Domain Services (Candidates 1, 2, 3), 2. Frontend Domain Hooks & Orchestration Thinning (Candidate 4), 3. Unified Chore Card Presentation Module (Candidate 5), Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes (+1 more)

### Community 110 - "2026-09-12-hybrid-development-setup/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 111 - "2026-09-12-warm-minimalist-ui-revamp/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 112 - "Decisions"
Cohesion: 0.20
Nodes (9): 1. Isolated Compose Project (`-p chores-daemon-test`) + Overlay File (`compose.daemon.test.yaml`), 2. Worktree-Safe `PRIMARY_REPO_ROOT` Anchoring, `--source <path>`, and `.env` Resolution, 3. Session Cookie & Web Push Isolation on Shared Origin, 4. Pre-Flight Build, Mutual Exclusion, & Mode-Aware CLI in `scripts/daemon.sh`, 5. Runtime Mode Observability, Open-Tab Split-Brain Prevention, & Carbon `<Tag>`, Context, Decisions, Goals / Non-Goals (+1 more)

### Community 113 - "2026-09-12-custom-appliance-engine/tasks.md"
Cohesion: 0.33
Nodes (5): 1. Database Schema & Migration, 2. Backend API & Transition Validation, 3. Frontend Types, Rubber Stamps, & Timer Engine, 4. Guided "Add & Edit Appliance" Modal UI, 5. Verification & Testing

### Community 114 - "Implementation Tasks: Warm Minimalist UI Revamp"
Cohesion: 0.33
Nodes (5): Implementation Tasks: Warm Minimalist UI Revamp, Phase 1: Design Tokens & CSS Overhaul, Phase 2: Core Components & Audio Synthesis (TDD), Phase 3: Appliance & Chore View Modernization, Phase 4: Verification & Regression Testing

### Community 115 - "2026-09-12-hybrid-development-setup/tasks.md"
Cohesion: 0.40
Nodes (4): 1. Docker Compose & Database Readiness, 2. Standalone Alembic Migration Runner, 3. Modular Local Development Runner & Signal Handling, 4. End-to-End Verification & Knowledge Graph Sync

### Community 117 - "3. Feature Specification: Advanced Chore Economics & Ledger"
Cohesion: 0.50
Nodes (4): 3.1 Effort Weight Karma & Bidding Market, 3.2 Chore Check-Off with Optional Photo Proof & Sub-tasks, 3.3 Grace Periods & Adaptive Away Rotations, 3. Feature Specification: Advanced Chore Economics & Ledger

### Community 125 - "Iterative Refactor Plan — Household Coordination App"
Cohesion: 0.25
Nodes (8): 1. Governing Precedence & Non-Negotiable Invariants, 2. Explicit Evaluation of Contract & Spec Decisions (`architecture-review-report.md` §8), 3. Iteration Roadmap Overview, 5. Rollout, Migration & Risk Notes, Additional Spec-Safety Decisions, Core Product & Behavioral Invariants (Must Never Break), Iterative Refactor Plan — Household Coordination App, Standard Verification Gate (Required at the End of Every Iteration)

### Community 126 - "appliances.py"
Cohesion: 0.22
Nodes (18): ApplianceStateUpdate, create_appliance(), delete_appliance(), get_appliance(), get_appliance_history(), list_appliances(), ApplianceCreate, ApplianceUpdate (+10 more)

### Community 127 - "Requirement: Test Environment Indicator Badge and Mode-Switch Resilience"
Cohesion: 0.25
Nodes (7): ADDED Requirements, Requirement: Test Environment Indicator Badge and Mode-Switch Resilience, Scenario: Displaying Test env badge in authenticated Header without mobile overflow, Scenario: Displaying Test env badge on Onboarding screen, Scenario: Omitting Test env badge in production mode, Scenario: Open browser tab reloads cleanly on production-to-test or test-to-production switchover, Spec Delta

### Community 128 - "2026-12-26-architectural-deepening/tasks.md"
Cohesion: 0.29
Nodes (6): 1. Backend Chore Domain Consolidation (Candidate 1), 2. Encapsulated Appliance State Machine & Removal of Sensor Events (Candidate 2), 3. Household Onboarding & Auth Service (Candidate 3), 4. Frontend Domain Hooks & Orchestrator Thinning (Candidate 4), 5. Unified ChoreCard Component & Warm Minimalist Presentation (Candidate 5), 6. Full Verification & Knowledge Graph Update

### Community 130 - "daemon.sh"
Cohesion: 0.16
Nodes (26): check_env_and_secret(), cmd_backup(), cmd_install(), cmd_logs(), cmd_prod(), cmd_restart(), cmd_start(), cmd_start_prod_common() (+18 more)

### Community 131 - "schemas.py"
Cohesion: 0.09
Nodes (40): ApplianceCreate, ApplianceOut, ApplianceStateLogOut, ApplianceStateUpdate, ApplianceUpdate, AssignmentStatus, ChoreCompletionType, ChoreLogCreate (+32 more)

### Community 132 - "2026-12-29-daemon-test-environment/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 133 - "test_households.py"
Cohesion: 0.25
Nodes (16): ChoreCreate, Thin compatibility re-export for the decomposed app.services.chores package., AsyncClient, asyncio, AsyncSession, test_create_chore_atomic_rollback_emits_no_events(), test_create_household_invalid_pin(), test_create_household_invalid_timezone_rejected() (+8 more)

### Community 134 - "Requirement: Unified Household Onboarding and Authentication Service"
Cohesion: 0.33
Nodes (5): MODIFIED Requirements, Requirement: Unified Household Onboarding and Authentication Service, Scenario: Creating a new household and onboarding the founding member, Scenario: Enforcing domain exceptions on invalid credentials or conflicts, Scenario: Joining an existing household with unique nickname validation

### Community 135 - "2026-12-29-daemon-test-environment/tasks.md"
Cohesion: 0.33
Nodes (5): 1. Backend Runtime Mode Metadata (TDD), 2. Container Test Environment Overlay & Daemon CLI, 3. Frontend Test Environment Indicator, Split-Brain Guard & Push Self-Heal (TDD), 4. End-to-End Verification & Documentation, Workflow follow-up

### Community 136 - "0004_integrity_and_timer_notified.py"
Cohesion: 0.83
Nodes (3): downgrade(), _get_fk_name(), upgrade()

### Community 137 - "5. Feature Specification: Culinary Coordination, Smart Pantry & Recipe Cost Engine"
Cohesion: 0.50
Nodes (4): 5.1 Dinner Duty Assistant & Smart Recipe Suggester, 5.2 Household Pantry Inventory & "Running Low" Ledger, 5.3 Dynamic Recipe Cost Engine & Local Store API Pricing, 5. Feature Specification: Culinary Coordination, Smart Pantry & Recipe Cost Engine

### Community 140 - "security.py"
Cohesion: 0.10
Nodes (35): login(), logout(), AsyncSession, post, Request, Response, create_household(), join_household() (+27 more)

### Community 141 - "events.py"
Cohesion: 0.13
Nodes (23): get_db(), AsyncSession, drain_background_tasks(), get_push_session_factory(), Overridable FastAPI dependency so tests can inject their SQLite session_factory., app_meta(), domain_error_handler(), health_check() (+15 more)

### Community 142 - "Requirement: Unified Chore Card Component"
Cohesion: 0.18
Nodes (10): ADDED Requirements, MODIFIED Requirements, Requirement: Confirmed Rotation Re-Shuffle and Deduplicated Toolbar, Requirement: Unified Chore Card Component, Scenario: Re-shuffling chore buckets requires confirmation, Scenario: Rendering continuous duty card with 1-tap logging, Scenario: Rendering interactive personal weekly duty card, Scenario: Rendering open duty card in pool (+2 more)

### Community 145 - "regenerate_invite_code"
Cohesion: 0.67
Nodes (3): Member, patch, regenerate_invite_code()

### Community 147 - "Tasks"
Cohesion: 0.25
Nodes (7): 1. Iteration 1 — Daemon Runtime Status, Health/Readiness Probes & Graceful Shutdown, 2. Iteration 2 — Laptop Sleep/Wake Resilience & Persistent Client Reconnect, 3. Iteration 3 — Multi-Instance Concurrency (≥ 8 Clients) & Tailscale Proxy Compatibility, 4. Iteration 4 — Hardened Non-Root Containers & Podman/Docker Daemon Compose Stack, 5. Iteration 5 — Host Daemon Lifecycle CLI, OS Login Auto-Start & Tailscale Runbook, Tasks, Workflow follow-up

### Community 148 - "2026-12-28-carbon-design-system-overhaul/proposal.md"
Cohesion: 0.29
Nodes (6): Capabilities, Impact, Modified Capabilities, New Capabilities, What Changes, Why

### Community 150 - "2026-12-28-carbon-design-system-overhaul/tasks.md"
Cohesion: 0.33
Nodes (5): 1. Backend Fixes & Carbon v11 Foundation (TDD), 2. Carbon UI Shell, Mobile Bottom Nav & Onboarding (TDD), 3. Appliances Dashboard, Tiles & Modals (TDD), 4. Chores, Rotation & 1-Tap Continuous Duty (TDD), 5. Settings, Toast System, Cleanup & Full Verification

### Community 151 - "REMOVED Requirements"
Cohesion: 0.40
Nodes (4): REMOVED Requirements, Requirement: Inertial Touch Gesture Page Turns, Requirement: Spring Physics and Shared Element Transitions, Requirement: Tension-Based Drag to Claim

### Community 152 - "REMOVED Requirements"
Cohesion: 0.50
Nodes (3): REMOVED Requirements, Requirement: Organic Continuous Duty Tally Mark Clusters, Requirement: Procedural Hand-Drawn Inking

### Community 153 - "test_auth_cookies.py"
Cohesion: 0.48
Nodes (11): _find_session_set_cookie(), AsyncClient, asyncio, test_create_household_sets_httponly_session_cookie_and_persists_without_bearer(), test_invalid_cookie_returns_401_and_bearer_takes_precedence(), test_join_and_login_set_session_cookie(), test_legacy_bearer_token_migrates_to_httponly_cookie_on_get_me(), test_logout_clears_cookie_and_full_cookie_user_flow() (+3 more)

### Community 154 - "websocket.py"
Cohesion: 0.14
Nodes (18): ConnectionManager, consume_ws_ticket(), create_ws_ticket(), _get_ws_session_factory(), mint_ws_ticket(), _prune_expired_tickets(), Any, async_sessionmaker (+10 more)

### Community 156 - "household_service.py"
Cohesion: 0.12
Nodes (40): AuthResponse, ConflictError, DomainError, ForbiddenError, HouseholdNotFoundError, InvalidCredentialsError, InviteCodeGenerationError, MemberNotFoundError (+32 more)

## Knowledge Gaps
- **745 isolated node(s):** `entrypoint.sh script`, `name`, `private`, `version`, `type` (+740 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `UnitOfWork` connect `UnitOfWork` to `models.py`, `test_push_notifications.py`, `timer_sweeper.py`, `test_households.py`, `service.py`, `update_my_status`, `upsert_subscription`, `security.py`, `events.py`, `regenerate_invite_code`, `appliance_service.py`, `household_service.py`, `appliances.py`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `DaemonRuntimeStatus` connect `DaemonRuntimeStatus` to `Settings`, `timer_sweeper.py`, `test_daemon_runtime.py`?**
  _High betweenness centrality (0.010) - this node is a cross-community bridge._
- **Why does `MockWebSocket` connect `MockWebSocket` to `models.py`, `DaemonRuntimeStatus`, `events.py`, `Settings`, `test_daemon_runtime.py`?**
  _High betweenness centrality (0.008) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `Member` (e.g. with `Base` and `ConnectionManager`) actually correct?**
  _`Member` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Are the 5 inferred relationships involving `DaemonRuntimeStatus` (e.g. with `TestConcurrencyAndProxyConfig` and `TestDaemonRuntimeStatus`) actually correct?**
  _`DaemonRuntimeStatus` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Are the 6 inferred relationships involving `Settings` (e.g. with `Base` and `TestConcurrencyAndProxyConfig`) actually correct?**
  _`Settings` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Are the 6 inferred relationships involving `MockWebSocket` (e.g. with `Base` and `TestConcurrencyAndProxyConfig`) actually correct?**
  _`MockWebSocket` has 6 INFERRED edges - model-reasoned connections that need verification._