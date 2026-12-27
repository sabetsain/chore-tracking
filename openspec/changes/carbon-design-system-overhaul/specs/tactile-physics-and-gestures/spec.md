## REMOVED Requirements

### Requirement: Spring Physics and Shared Element Transitions
**Reason**: `framer-motion` spring physics and `layoutId` shared-element card morphing caused diagonal card-overlap glitches and conflict with Carbon v11's calm, static tile geometry and floating `OverflowMenu` positioning.
**Migration**: Render static Carbon `<Tile>` and `<Modal>` components with Carbon's built-in transitions (`carbon-design-system`).

### Requirement: Inertial Touch Gesture Page Turns
**Reason**: Horizontal swipe page-turn gestures are superseded by Carbon's `48px` UI Shell navigation on desktop and the 1-tap fixed mobile bottom 3-tab bar.
**Migration**: Navigate between Appliances, Chores, and Settings via Carbon `<HeaderNavigation>` on desktop and the fixed mobile `<nav aria-label="Primary navigation">` bottom bar (`carbon-design-system`).

### Requirement: Tension-Based Drag to Claim
**Reason**: Drag-to-claim sticky-note physics conflict with mobile vertical scrolling and are superseded by accessible 1-tap `size="lg"` `Claim Chore` Carbon buttons.
**Migration**: Claim open duties via the full-width `Claim Chore` `<Button size="lg">` on Up-for-Grabs `<Tile>`s (`chore-management`).
