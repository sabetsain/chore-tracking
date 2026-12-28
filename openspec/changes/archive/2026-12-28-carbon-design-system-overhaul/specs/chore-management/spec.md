## ADDED Requirements

### Requirement: Confirmed Rotation Re-Shuffle and Deduplicated Toolbar
The Chores view SHALL present a compact Carbon page-header toolbar (`+ Add Chore` and rotation controls) without duplicating `Set Away` or repeating paused-rotation copy, and SHALL require explicit confirmation via a Carbon `<Modal>` before executing `Re-shuffle Buckets`.

#### Scenario: Re-shuffling chore buckets requires confirmation
- **WHEN** a member clicks `Re-shuffle` while weekly rotation is active
- **THEN** the UI displays a Carbon confirmation `<Modal>` explaining that current weekly assignments will be redistributed, and only calls the reshuffle endpoint upon confirmation.

#### Scenario: Viewing Chores when zero chores exist
- **WHEN** a household has zero chores created
- **THEN** the empty state clearly states that no chores have been created yet (with a `+ Add Chore` action) rather than claiming all chores are assigned to active roommates.

## MODIFIED Requirements

### Requirement: Unified Chore Card Component
The system SHALL provide a unified, presentationally deep `ChoreCard` component built on Carbon `<Tile>` supporting `mine`, `roommate`, and `pool` contexts, adhering to Carbon Design System v11 (`DESIGN.md`) with progressive disclosure and singular/plural point formatting (`1 pt` vs `N pts`).

#### Scenario: Rendering interactive personal weekly duty card
- **WHEN** a member views a `single_weekly` chore assigned to them
- **THEN** the system renders a Carbon `<Tile>` in `mine` mode with unambiguously one full-width `size="lg"` primary completion button (`Mark Done` when pending; `Undo` alongside a `green` `Completed` `<Tag>` and `--cds-text-secondary` title when completed), accurate effort badge (`1 pt` or `2 pts`), and a Carbon `<OverflowMenu>` containing `Swap`, `Reassign…` (listing only other active members), `Release to pool` (when rotation is paused), `Edit chore`, and `Delete chore` (`isDelete hasDivider`, with lifted danger confirmation modal), firing optional acoustic feedback and subtle confetti upon completion.

#### Scenario: Rendering continuous duty card with 1-tap logging
- **WHEN** a member views a `continuous_duty` chore in `mine` or `roommate` mode
- **THEN** the tile omits any completion checkbox, displays a crisp geometric tally indicator (`1 instance` / `N instances`), and renders a single `48px` footer row with primary **`+ Log Duty`** (immediately logs an instance in 1 tap with subtle `<ToastNotification>` feedback) paired with secondary **`Log with note`** (`kind="ghost"`, opens the note modal).

#### Scenario: Rendering passive roommate weekly duty card
- **WHEN** a member views a `single_weekly` chore assigned to a roommate
- **THEN** the system renders a Carbon `<Tile>` in `roommate` mode showing the roommate's name, Carbon status `<Tag>`, effort badge, and a Carbon `<OverflowMenu>` for collaborative `Reassign…` (when another active member exists), `Edit chore`, and `Delete chore`.

#### Scenario: Rendering open duty card in pool
- **WHEN** an unassigned or away member's chore appears in the Up-for-Grabs pool
- **THEN** the system renders a Carbon `<Tile>` in `pool` mode with a single full-width `size="lg"` `Claim Chore` primary button, effort weight `<Tag>`, and Away/Unassigned status `<Tag>`.
