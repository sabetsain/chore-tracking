# appliance-tracking Specification

## Purpose
Track household appliance availability, active cycles, and clean/dirty states across shared machinery.

## Requirements
### Requirement: Preset and Custom Appliance Management
The system SHALL support both predefined appliance presets (Dishwasher, Washing Machine, Dryer) and custom household appliances, storing an ordered cycle of 2 to 5 state steps from an approved canonical universe (`empty`, `dirty`, `running`, `needs_attention`, `clean`) with optional timer configuration.

#### Scenario: Creating a custom appliance with a linear cycle
- **WHEN** a member creates an appliance with name "Espresso Machine", icon "coffee", cycle steps `['empty', 'running', 'needs_attention']`, and `timer_enabled=true`
- **THEN** the system validates that all steps are valid canonical states, stores the steps in sequential slots (`state_step_1='empty'`, `state_step_2='running'`, `state_step_3='needs_attention'`), initializes `current_state` to `state_step_1`, and broadcasts the new appliance to the household.

#### Scenario: Enforcing state membership at database level
- **WHEN** an appliance is saved with a `current_state` that is not equal to any of its configured non-null step slots (`state_step_1` through `state_step_5`)
- **THEN** the database rejects the row via check constraint `ck_appliance_current_state_in_steps`.

#### Scenario: Seeding default household appliances with streamlined 3-step linear cycles
- **WHEN** a new household is initialized
- **THEN** the system creates default appliances with pre-configured step slots:
  - Washer: `['empty', 'running', 'needs_attention']`, `timer_enabled=true`, `default_timer_minutes=45`
  - Dryer: `['empty', 'running', 'needs_attention']`, `timer_enabled=true`, `default_timer_minutes=45`
  - Dishwasher: `['dirty', 'running', 'needs_attention']`, `timer_enabled=true`, `default_timer_minutes=60`

#### Scenario: Editing cycle steps of an existing appliance
- **WHEN** a member updates the cycle steps of an existing appliance
- **THEN** the system persists the updated steps, automatically resets `current_state` to the new `state_step_1`, cancels any active timers, and broadcasts the update.

### Requirement: Core Appliance State Machine
The system SHALL manage appliance lifecycles strictly along their configured linear cycle ($S_1 \rightarrow S_2 \rightarrow \dots \rightarrow S_k \rightarrow S_1$), where exactly one valid next state exists at any point in the cycle, encapsulating all state transitions, step validations, canonical aliases, timer calculations, state audit logs, WebSocket notifications, and push alerts behind a deep service interface (`appliance_service.py`) that raises explicit domain exceptions.

#### Scenario: Advancing appliance to its deterministic next state
- **WHEN** a member advances an appliance currently in `state_step_2` of a 3-step cycle (`['empty', 'running', 'needs_attention']`)
- **THEN** `appliance_service.py` validates that `to_state` equals `state_step_3` ('needs_attention'), updates `current_state`, records an `ApplianceStateLog` entry, commits the transaction, broadcasts `APPLIANCE_STATE_CHANGED` via WebSocket, and triggers push notifications if the state is `needs_attention` or `clean_needs_emptying`.

#### Scenario: Looping from final step back to initial step
- **WHEN** a member advances an appliance currently in the last non-null step of its cycle
- **THEN** the system advances `current_state` to `state_step_1`, completing the linear cycle.

#### Scenario: Rejecting out-of-order state transition
- **WHEN** a member attempts to transition an appliance to a state that is not the immediate next step in its configured cycle without `force=true`
- **THEN** `appliance_service.py` raises an `ApplianceTransitionError`, which the HTTP router translates to a 400 Bad Request error specifying the expected next state.

#### Scenario: Appliance not found in household
- **WHEN** an operation is requested on an appliance ID that does not belong to the member's household
- **THEN** `appliance_service.py` raises an `ApplianceNotFoundError`, which the HTTP router translates to a 404 Not Found HTTP response.

#### Scenario: Aborting / Resetting an active cycle
- **WHEN** a member invokes the abort/reset action on a running or in-progress appliance
- **THEN** `appliance_service.py` resets `current_state` to `state_step_1`, clears any active countdown timers (`timer_started_at=None`, `timer_ends_at=None`), records an audit log entry with `trigger_source='reset'`, commits, and broadcasts the update.

### Requirement: Seeding Default Appliances
The system SHALL centralize default appliance definitions and initial seeding inside `appliance_service.py`.

#### Scenario: Seeding default appliances for a new household
- **WHEN** a household is created
- **THEN** `household_service.py` invokes `appliance_service.seed_default_appliances(db, household_id)`, creating Washer, Dryer, and Dishwasher with canonical steps and timer defaults.

### Requirement: Real-Time Elapsed Time and Activity Logging
The system SHALL track the exact UTC-aware timestamp of each state change, serialize all API datetime fields across response schemas with explicit UTC timezone designators (`Z` or `+00:00`), parse timestamps as UTC on the client (including SQLite space-separated ISO strings and `NaN` guards), compute accurate elapsed time in the current state without local-timezone offset drift, and maintain an audit log of recent state transitions with actor metadata.

#### Scenario: Viewing appliance status with accurate UTC elapsed duration
- **WHEN** a member in a non-UTC timezone (e.g., UTC+1) starts or updates an appliance and views the dashboard immediately
- **THEN** the backend serializes `state_updated_at`, `timer_started_at`, `timer_ends_at`, and `created_at` with explicit UTC offsets, the frontend parses them via `parseUtcDate()`, the elapsed badge displays `"just now"` (never `"1h"`), and a 45-minute countdown starts at `45m 00s remaining`.

#### Scenario: Viewing appliance status with duration after 45 minutes
- **WHEN** a member views an appliance that has been running for 45 minutes
- **THEN** the system displays the active `'Running'` Carbon `<Tag>`, calculates an elapsed duration of `'45m'`, and shows the name of the roommate who started it.

### Requirement: Appliance Deletion Lifecycle
The system SHALL allow any authenticated household member to delete an existing appliance in their household via `DELETE /api/v1/appliances/{appliance_id}`, removing the appliance and its associated state logs atomically via database `ON DELETE CASCADE` (`passive_deletes=True`), returning `204 No Content`, and broadcasting `APPLIANCE_DELETED` (`{"appliance_id": "<uuid>"}`) to connected household clients.

#### Scenario: Deleting an appliance via UI and API
- **WHEN** a household member selects `Delete appliance` from an appliance tile's `OverflowMenu` and confirms the lifted Carbon `danger` confirmation modal
- **THEN** `DELETE /api/v1/appliances/{appliance_id}` removes the appliance and its state history in a single transaction, returns `204 No Content`, broadcasts `APPLIANCE_DELETED` over WebSocket, removes the tile from `['appliances']`, and clears any cached history query for that appliance.

#### Scenario: Attempting to delete an appliance from another household
- **WHEN** a member requests `DELETE /api/v1/appliances/{appliance_id}` for an appliance ID that does not belong to their household
- **THEN** `appliance_service.py` raises `ApplianceNotFoundError`, which the router translates to `404 Not Found`.

### Requirement: Progressive-Disclosure Appliance Tile Presentation
Each appliance SHALL render as a Carbon `<Tile>` displaying its name (without repeating identical type subtitles), a calm Sentence-case Carbon `<Tag>` for its current state (`Empty`=`cool-gray`, `Dirty`=`warm-gray`, `Running`=`blue`, `Cycle complete`=`magenta`, `Ready to empty`=`teal`, `Clean`=`green`), a single full-width `size="lg"` next-state CTA button, and a Carbon `<OverflowMenu>` for secondary actions (`Edit`, `View history`, mid-cycle `Abort / Reset cycle`, and `Delete appliance` with `isDelete hasDivider`).

#### Scenario: Viewing an idle appliance tile
- **WHEN** an appliance is in its initial idle state (`current_state === state_step_1`, e.g., `empty` or `dirty`)
- **THEN** the tile displays its calm Sentence-case state `<Tag>` (`Empty` or `Dirty`, never alarm red) and single primary CTA button (`Start Cycle`), omits `Abort / Reset cycle` from the tile surface and `OverflowMenu`, and omits `"by System/Sensor"` attribution when no roommate triggered the state.

#### Scenario: Aborting a running or mid-cycle appliance with confirmation
- **WHEN** a member opens the `OverflowMenu` on a non-idle appliance (`current_state !== state_step_1`) and selects `Abort / Reset cycle`
- **THEN** the UI presents a Carbon `danger` confirmation modal before invoking `POST /api/v1/appliances/{appliance_id}/reset`.

#### Scenario: Viewing Appliances when zero appliances exist
- **WHEN** a household has deleted all appliances
- **THEN** the Appliances view renders a calm Carbon `<Tile>` empty state ("No appliances tracked yet") with a primary `+ Add Appliance` button.

### Requirement: Mandatory Run Timers and Human Confirmation
The system SHALL support time-boxed appliance operations requiring duration entry on cycle start, emitting notifications upon timer completion, and requiring explicit human confirmation before advancing to the subsequent state.

#### Scenario: Starting an appliance with quick-tap timer presets
- **WHEN** a member initiates the run transition for an appliance with `timer_enabled=true`
- **THEN** the UI presents quick-tap preset chips (15m, 30m, 45m, 60m, and the appliance's default duration) along with a custom minute input, and requires a positive duration before dispatching the transition.

#### Scenario: Preventing run transition without timer duration
- **WHEN** a member attempts to transition an appliance with `timer_enabled=true` to `running` without providing `timer_duration_minutes` (or with duration <= 0)
- **THEN** the system rejects the transition with a 422/400 validation error stating that a timer duration is required.

#### Scenario: Notifying household upon timer completion
- **WHEN** an appliance timer reaches `timer_ends_at`
- **THEN** the system triggers an in-app acoustic chime via `soundEngine`, displays a prominent visual "Cycle Complete — Confirmation Needed" alert banner, and dispatches a Web Push notification to household members.

#### Scenario: Requiring human confirmation after timer completion
- **WHEN** the current time passes `timer_ends_at` for an appliance in state `running`
- **THEN** the system maintains `current_state` as `running`, displays the confirmation-needed alert, and enables an action button requiring a member to explicitly confirm the completion before transitioning to the next step.

