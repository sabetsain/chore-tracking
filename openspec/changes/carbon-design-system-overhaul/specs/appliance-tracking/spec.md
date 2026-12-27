## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Real-Time Elapsed Time and Activity Logging
The system SHALL track the exact UTC-aware timestamp of each state change, serialize all API datetime fields across response schemas with explicit UTC timezone designators (`Z` or `+00:00`), parse timestamps as UTC on the client (including SQLite space-separated ISO strings and `NaN` guards), compute accurate elapsed time in the current state without local-timezone offset drift, and maintain an audit log of recent state transitions with actor metadata.

#### Scenario: Viewing appliance status with accurate UTC elapsed duration
- **WHEN** a member in a non-UTC timezone (e.g., UTC+1) starts or updates an appliance and views the dashboard immediately
- **THEN** the backend serializes `state_updated_at`, `timer_started_at`, `timer_ends_at`, and `created_at` with explicit UTC offsets, the frontend parses them via `parseUtcDate()`, the elapsed badge displays `"just now"` (never `"1h"`), and a 45-minute countdown starts at `45m 00s remaining`.

#### Scenario: Viewing appliance status with duration after 45 minutes
- **WHEN** a member views an appliance that has been running for 45 minutes
- **THEN** the system displays the active `'Running'` Carbon `<Tag>`, calculates an elapsed duration of `'45m'`, and shows the name of the roommate who started it.
