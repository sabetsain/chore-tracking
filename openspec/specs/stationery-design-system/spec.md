# stationery-design-system Specification

## Purpose
Modernizes the Household Coordination App design system from skeuomorphic paper notebook styling to warm minimalist functionalism, rooted in color wheel harmony, intentional negative space, tactile status stamps, community identity stickers, and ergonomic button interaction psychology.

## Requirements

### Requirement: Zero-Dependency Web Audio Synthesizer
The application SHALL synthesize subtle organic acoustic micro-feedback using the browser Web Audio API without downloading external audio files.

#### Scenario: Audio click on primary completion
- **WHEN** an appliance state change or chore completion occurs and audio is unmuted
- **THEN** the sound engine synthesizes an ~80ms triangle-wave pitch decay impulse (140Hz to 40Hz) with exponential gain decay.

#### Scenario: Audio muting control
- **WHEN** a user toggles mute in the header or settings
- **THEN** all audio synthesis is suppressed without impacting visual state transitions.

### Requirement: Micro-Haptic Signatures
The application SHALL emit distinct vibration signatures for key physical actions on supported mobile browsers via `navigator.vibrate`.

#### Scenario: Appliance state advancement haptic pulse
- **WHEN** an appliance state transitions via a primary Carbon `<Button>` action
- **THEN** the device triggers a double-thud vibration pattern `[20, 40, 30]`.

#### Scenario: Chore completion haptic tick
- **WHEN** a weekly chore is marked done or a continuous duty instance is logged
- **THEN** the device triggers a crisp single micro-tick vibration `[12]`.

### Requirement: Zero-Latency Optimistic UI Mutations
The application SHALL apply state transitions to local UI and audio layers immediately at 0ms latency prior to server roundtrip confirmation.

#### Scenario: Optimistic appliance state advancement
- **WHEN** a user taps the primary action `<Button>` to change an appliance state
- **THEN** the Carbon `<Tag>` status updates immediately, optional sound/haptics fire instantly, and the query cache updates optimistically with automatic rollback on network failure.
