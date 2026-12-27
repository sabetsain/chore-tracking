## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: 60-30-10 Warm Anti-Glare Color Palette
**Reason**: Superseded by IBM Carbon Design System v11 official Gray 10 (`g10`) and Gray 100 (`g100`) themes (`DESIGN.md`).
**Migration**: Use Carbon `<Theme>` (`g10` / `g100`), `.cds--g10`/`.cds--g100` root zone classes, and `--cds-*` tokens specified in `carbon-design-system`.

### Requirement: Intentional Negative Space and Seamless Unified Canvas
**Reason**: Superseded by Carbon 2x Responsive Grid and Carbon neutral layering (`--cds-background`, `--cds-layer-01`, `--cds-layer-02`).
**Migration**: Use Carbon `<Grid>`, `<Column>`, `<Tile>`, and `<Layer>` layout primitives specified in `carbon-design-system`.

### Requirement: StatusStamp Primitive for System State Output
**Reason**: Dashed, tilted status stamps are replaced by official Carbon `<Tag>` semantic status indicators.
**Migration**: Render appliance and chore states using Sentence-case Carbon `<Tag>` mapped to Carbon semantic colors (`carbon-design-system`).

### Requirement: IdentitySticker Primitive for Roommates and Chores
**Reason**: Tilted die-cut sticker badges are retired in favor of crisp Carbon typography, `@carbon/icons-react`, and Carbon `<Tag>` badges.
**Migration**: Display roommate names and roles using Carbon text and `<Tag>` primitives (`carbon-design-system`).

### Requirement: 4-State Ergonomic Button System
**Reason**: Bespoke raised-shadow button primitives are replaced by official Carbon `<Button size="lg">` (`48px`) interactive states and `--cds-focus` focus rings.
**Migration**: Use `@carbon/react` `<Button>` variants (`primary`, `secondary`, `tertiary`, `ghost`, `danger`) with `size="lg"` for primary card actions (`carbon-design-system`).
