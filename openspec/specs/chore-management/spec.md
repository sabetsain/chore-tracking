# chore-management Specification

## Purpose
Coordinate shared household chores, weekly responsibility rotations, continuous duty logs, chore swapping, up-for-grabs task claiming, and collaborative assignments.

## Requirements
### Requirement: Chore Definition and Configuration
The system SHALL allow household members to create, view, update, and deactivate chores with a title, description, effort weight (1-5 points), and completion type ('single_weekly' or 'continuous_duty') directly from the chore user interface.

#### Scenario: Creating a new chore from UI
- **WHEN** a member submits a valid chore definition with title, effort weight, and completion type from the chore duty view modal
- **THEN** the system persists the chore scoped to the household, includes it in the active chore list, and immediately provisions an assignment for the active current week.

#### Scenario: Immediate assignment generation on chore creation
- **WHEN** a new chore is added to a household during an active week
- **THEN** the system generates a corresponding weekly chore assignment for the current week (assigned round-robin to an active member or made available in up-for-grabs) without requiring a week rollover.

### Requirement: Weekly Duty Assignment and Fair Rotation
The system SHALL organize active household chores into $N$ balanced difficulty buckets (where $N$ is the count of active, non-away household members) by partitioning chores to minimize effort weight variance, and rotate bucket assignments across members each weekly cycle (Sunday midnight to Sunday midnight).

#### Scenario: Balanced bucket partitioning and weekly rotation
- **WHEN** a new weekly cycle begins with $N$ active household members
- **THEN** the system partitions all active chores into $N$ balanced effort buckets and assigns each member their scheduled bucket for the week (`Member_i` receives `Bucket_{(i + week_index) mod N}`).

#### Scenario: Away member handling in bucket rotation
- **WHEN** a household member is marked 'away' during weekly assignment generation
- **THEN** the system adjusts the active member count $N$ to exclude the away member, partitions chores across remaining active members, or routes unassigned buckets to the up-for-grabs pool.

#### Scenario: Uneven chore distribution with fair effort balance
- **WHEN** chore count is not evenly divisible by member count
- **THEN** the partitioning algorithm balances total effort points (1-5 stars) across buckets such that no bucket has a total weight difference greater than the maximum individual chore weight.

### Requirement: Hybrid Completion Tracking
The system SHALL support completion tracking and reversible check-offs: single weekly completion for periodic cleaning tasks (which only the assigned member can check or uncheck), and continuous instance logging for ongoing duties.

#### Scenario: Completing a single weekly task by assigned member
- **WHEN** the assigned member marks their 'single_weekly' chore as completed
- **THEN** the system records the completion timestamp, changes the assignment status to 'completed', and broadcasts the update to the household.

#### Scenario: Non-assigned member prevented from checking chore
- **WHEN** a member attempts to complete a chore assignment assigned to another roommate
- **THEN** the system rejects the completion request with an authorization error.

#### Scenario: Unchecking an accidentally completed task
- **WHEN** the assigned member unchecks their previously completed 'single_weekly' chore
- **THEN** the system reverts the assignment status to 'pending', clears 'completed_at' and 'completed_by_member_id', and broadcasts the updated assignment to all household members.

#### Scenario: Logging an instance of continuous duty
- **WHEN** a member on 'continuous_duty' logs a completion instance (e.g. emptied trash)
- **THEN** the system creates a timestamped chore log entry, increments the weekly instance counter, and keeps the assignment active for the remainder of the week.

### Requirement: Up for Grabs Claim Pool
The system SHALL place unassigned, orphaned, or away-member chores into an 'Up for Grabs' pool that any active roommate can claim.

#### Scenario: Active member claims an up for grabs chore
- **WHEN** an active member claims a chore currently in the 'Up for Grabs' pool
- **THEN** the system reassigns the weekly assignment to that member, removes it from the open pool, and broadcasts the assignment update to all household members.

### Requirement: 1-to-1 Chore Swapping
The system SHALL allow a member to propose or perform a 1-to-1 swap of their weekly assigned chore with another active member's assigned chore.

#### Scenario: Direct chore swap between members
- **WHEN** a member requests to swap their assigned weekly chore with another member's assigned weekly chore
- **THEN** the system updates the assignees on both assignment records and logs the swap in the activity history.

### Requirement: Collaborative Weekly Chore Reassignment
The system SHALL allow any active household member to reassign a specific weekly chore assignment to any other active household member for the current week without altering the chore's permanent bucket assignment in future rotation cycles.

#### Scenario: Reassigning a chore for the active week
- **WHEN** any household member selects a new assignee for an active weekly chore assignment
- **THEN** the system updates 'member_id' on that weekly assignment record, broadcasts the reassignment event to the household, and preserves the chore's home bucket for subsequent weekly generation cycles.

### Requirement: Dynamic Bucket Placement for New Chores
The system SHALL dynamically place newly created chores into the bucket with the lowest cumulative effort weight and immediately assign the chore to the active week's bucket holder.

#### Scenario: Adding a chore mid-week
- **WHEN** a user creates a new chore during an active week
- **THEN** the system assigns the chore to the bucket currently having the lowest total effort weight, creates an assignment for the member holding that bucket this week, and broadcasts the new chore and assignment.

### Requirement: Unified Chore Domain Service
The system SHALL encapsulate all chore template definitions (CRUD), weekly duty operations (claiming, unclaiming, completing, uncompleting, swapping, reassigning, logging continuous duty), and rotation algorithms within a deep service module (`chore_service.py`) that raises explicit domain exceptions and handles side-effects internally.

#### Scenario: Operating on chore duties through domain service
- **WHEN** a member claims, completes, uncompletes, or swaps a chore duty
- **THEN** `chore_service.py` validates the operation, mutates the assignment and chore logs, commits the transaction, and broadcasts `CHORE_UPDATED` or `CHORE_ROTATION_CHANGED` via WebSocket.

#### Scenario: Enforcing domain exceptions on invalid chore operations
- **WHEN** a member attempts an invalid chore operation (e.g. unclaiming a chore that is already completed, or swapping an unowned chore)
- **THEN** `chore_service.py` raises `ChoreValidationError` or `ChorePermissionError`, which the HTTP router translates to a 400 Bad Request or 403 Forbidden HTTP response.

#### Scenario: Chore or duty not found
- **WHEN** an operation targets a chore ID or assignment ID that does not exist in the member's household
- **THEN** `chore_service.py` raises `ChoreNotFoundError`, which the HTTP router translates to a 404 Not Found HTTP response.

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

### Requirement: Confirmed Rotation Re-Shuffle and Deduplicated Toolbar
The Chores view SHALL present a compact Carbon page-header toolbar (`+ Add Chore` and rotation controls) without duplicating `Set Away` or repeating paused-rotation copy, and SHALL require explicit confirmation via a Carbon `<Modal>` before executing `Re-shuffle Buckets`.

#### Scenario: Re-shuffling chore buckets requires confirmation
- **WHEN** a member clicks `Re-shuffle` while weekly rotation is active
- **THEN** the UI displays a Carbon confirmation `<Modal>` explaining that current weekly assignments will be redistributed, and only calls the reshuffle endpoint upon confirmation.

#### Scenario: Viewing Chores when zero chores exist
- **WHEN** a household has zero chores created
- **THEN** the empty state clearly states that no chores have been created yet (with a `+ Add Chore` action) rather than claiming all chores are assigned to active roommates.
