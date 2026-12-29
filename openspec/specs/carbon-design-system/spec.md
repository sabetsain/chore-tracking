# carbon-design-system Specification

## Purpose

Defines the official IBM Carbon Design System v11 visual language, Gray 10 (`g10`) / Gray 100 (`g100`) theme pairing, 2x Responsive Grid, UI Shell + mobile bottom navigation, standardized feedback/modal/loading/toggle primitives, onboarding validation, and geometric continuous duty tally indicators.

## Requirements

### Requirement: Official Carbon v11 Foundation and Theme Pairing
The frontend SHALL use official IBM Carbon Design System v11 packages (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`) with IBM Plex Sans and IBM Plex Mono typography, wrapping the application root in Carbon's `<Theme>` provider configured for Gray 10 (`g10`) in light mode and Gray 100 (`g100`) in dark mode, synchronizing Carbon's root theme zone class (`.cds--g10` / `.cds--g100`) on `document.documentElement`, and wrapping interactive controls nested inside `<Tile>` in Carbon `<Layer>`.

#### Scenario: Rendering Light Mode with Carbon Gray 10 theme
- **WHEN** the application renders in light mode
- **THEN** the root Carbon `<Theme>` uses `g10`, `document.documentElement` carries `.cds--g10` so portaled `<Modal>` and `<OverflowMenu>` overlays inherit `g10` tokens, surfaces consume `--cds-background` (`#f4f4f4`) and `--cds-layer-01` (`#ffffff`), and inputs/snippets nested inside `<Tile>` use `<Layer>` (`--cds-layer-02`).

#### Scenario: Rendering Dark Mode with Carbon Gray 100 theme
- **WHEN** the user toggles Dark Mode or the OS prefers dark color scheme on first visit
- **THEN** the root Carbon `<Theme>` switches to `g100`, `document.documentElement` carries `.cds--g100` so portaled overlays inherit `g100` tokens, surfaces consume `--cds-background` (`#161616`) and `--cds-layer-01` (`#262626`), and the preference persists in `localStorage`.

### Requirement: Carbon 2x Responsive Grid and Mobile Touch Ergonomics
All primary views SHALL render inside Carbon's 2x Responsive Grid (`<Grid><Column sm={4} md={8} lg={16}>`) with flush responsive CSS Grid tile tracks (`1fr` on `sm` `320px+`, `repeat(2, minmax(0, 1fr))` on `md` `672px+`, `repeat(3, minmax(0, 1fr))` for Appliances and `repeat(2, minmax(0, 1fr))` for Chores on `lg` `1056px+`), mobile-friendly `size="lg"` (`48px`) primary buttons, form inputs, and overflow menus, and zero horizontal overflow down to `320px` viewport width.

#### Scenario: Viewing application on a 390px mobile viewport
- **WHEN** a user opens Appliances, Chores, Settings, or Onboarding at `390×844`
- **THEN** all content stacks cleanly within the 4-column `sm` grid with zero horizontal overflow, and primary action buttons and form controls measure at least `44px` in height (`size="lg"` = `48px`).

#### Scenario: Opening a form modal on an 800px-tall viewport or mobile screen
- **WHEN** a user opens Add/Edit Appliance or Add/Edit Chore modal
- **THEN** Carbon `<Modal hasScrollingContent>` renders with a scrollable body and a sticky footer so the primary Submit and Cancel actions remain visible without scrolling past the modal container.

### Requirement: Carbon UI Shell with Mobile Bottom Navigation
The application SHALL provide Carbon's canonical dark `48px` UI Shell `<Header>` across all viewports, using inline `<HeaderNavigation>` and desktop Audio/Theme/Account controls on `md`/`lg` viewports (`>= 672px`), and a fixed Carbon-tokenized semantic `<nav aria-label="Primary navigation">` 3-tab bottom bar (`Appliances`, `Chores`, `Settings`) on `sm` mobile viewports (`< 672px`).

#### Scenario: Navigating on desktop viewport
- **WHEN** a user views the app at `>= 672px`
- **THEN** the `48px` Carbon `<Header>` displays the household name, inline navigation links (`Appliances`, `Chores`, `Settings`), and `HeaderGlobalBar` actions (Audio mute, Theme toggle, and Account `<HeaderPanel>` supporting Escape/click-outside dismissal and containing Nickname, role/away/kiosk tags, Away toggle, and Invite Code copy).

#### Scenario: Navigating on mobile viewport without header overflow
- **WHEN** a user views the app at `390×844`
- **THEN** the top `<Header>` remains a single `48px` bar (showing Household Name, Theme toggle, and Account panel; Audio mute lives in Settings) without wrapping or tab overflow, and a fixed bottom `<nav aria-label="Primary navigation">` (`z-index: 5000`, `min-height: 56px` buttons with `aria-current="page"`, safe-area bottom padding, and `--cds-focus` focus rings) provides 1-tap navigation between `Appliances`, `Chores`, and `Settings`.

### Requirement: Standardized Carbon Feedback, Modals, Loading States, and Toggles
All dialogs, confirmations, inline alerts, toast notifications, loading states, and boolean preferences SHALL use official Carbon v11 components (`<Modal>`, `<InlineNotification>`, `<ToastNotification>`, `<Toggle>`, `<CodeSnippet>`, `<SkeletonText>`, `<SkeletonPlaceholder>`).

#### Scenario: Toggling preferences in Settings
- **WHEN** a user opens Settings on desktop or mobile
- **THEN** Away Mode, Dark Mode, Audio & Haptics, Countertop Kiosk Mode (with active indicator when Wake Lock is held), and Push Notifications are rendered with Carbon `<Toggle>` switches with adequate spacing (no text/control collision), and the Invite Code uses `<Layer>`-wrapped Carbon `<CodeSnippet type="inline">` for one-click copy.

#### Scenario: Confirming destructive or household-wide actions
- **WHEN** a user initiates Delete Appliance, Abort / Reset Cycle, Delete Chore, Re-shuffle Buckets, Regenerate Invite Code, or Remove Member
- **THEN** a Carbon `<Modal>` (using `danger` styling for destructive operations, with delete modals lifted to page containers so WebSocket updates cannot unmount them mid-request) requires explicit confirmation before the mutation is dispatched.

#### Scenario: Displaying loading, error, and mobile toast states
- **WHEN** data is fetching, fails to load, or emits a transient toast notification
- **THEN** loading states render Carbon `<Tile>` skeletons (`<SkeletonText>` + `<SkeletonPlaceholder>`), fetch errors render `<InlineNotification kind="error" lowContrast />` with a `Retry` action, and mobile `<ToastNotification lowContrast />` banners appear at `top: 56px` cleanly below the `48px` header.

### Requirement: Onboarding Clarity and Validation
The Onboarding screen SHALL render inside a Carbon `<Tile>` using Carbon `<Tabs>` (`<TabList contained>`: `Join House`, `Create House`, `Log In`), `<Layer>`-wrapped `size="lg"` `<TextInput>`/`<PasswordInput>` controls, a `<Button hasIconOnly kind="ghost" size="lg" />` theme switcher, and `<InlineNotification kind="error" lowContrast />` for error feedback.

#### Scenario: Logging in after logging out
- **WHEN** a user selects the `Log In` tab on Onboarding
- **THEN** the Invite Code field is always marked required with placeholder `"6-character code (e.g. ABC123)"` (never `"6-letter"` and never labeled `(optional)`), preventing avoidable `400` validation failures.

### Requirement: Geometric Continuous Duty Tally Indicators
Continuous duty counts SHALL be rendered using crisp geometric SVG/CSS tally mark clusters (4 vertical strokes crossed by a 5th diagonal stroke) styled with Carbon `--cds-text-primary` tokens and tabular numeric count labels (`1 instance` / `N instances`), without `roughjs`.

#### Scenario: Displaying five logged duty instances
- **WHEN** a continuous duty chore has 5 logged instances in the current week
- **THEN** the tally indicator displays a crisp geometric 5-stroke cluster (4 vertical strokes with a diagonal crossbar) alongside the label `"5 instances"` using tabular numerals.

### Requirement: Test Environment Indicator Badge and Mode-Switch Resilience
When the frontend detects `app_mode === "test"` from `GET /api/v1/meta`, it SHALL render a calm, unmistakable Carbon v11 `<Tag type="magenta" size="sm">Test env</Tag>` wrapped in a `<span className="chores-test-env-badge" title={...}>` tooltip element (never passing the deprecated/swallowed `title` prop directly to `<Tag>`) in the `48px` UI Shell `<Header>` and on the `Onboarding` view, while omitting the badge entirely in `production` mode or if the metadata request fails. The frontend SHALL refresh `/api/v1/meta` on window focus, network reconnect, and WebSocket reconnect/`4003` close, and reload cleanly if `app_mode` changes on an already-mounted session.

#### Scenario: Displaying Test env badge in authenticated Header without mobile overflow
- **WHEN** the backend responds to `GET /api/v1/meta` with `{"app_mode": "test", "git_ref": "feat/example@1a2b3c4", "boot_id": "..."}` and the user is signed in
- **THEN** the `48px` Carbon `<Header>` renders `<span title="Test env (feat/example@1a2b3c4)"><Tag type="magenta" size="sm">Test env</Tag></span>` outside `<HeaderName>` with `flex-shrink: 0` and ellipsis truncation on `.cds--header__name`, causing zero wrapping or horizontal overflow across desktop and `320px–390px` mobile viewports

#### Scenario: Displaying Test env badge on Onboarding screen
- **WHEN** the backend responds to `GET /api/v1/meta` with `{"app_mode": "test", "git_ref": "feat/example@1a2b3c4", "boot_id": "..."}` and the user is on the `Onboarding` screen
- **THEN** the `Onboarding` view displays the wrapped `<Tag type="magenta" size="sm">Test env</Tag>` badge with the `git_ref` tooltip so the user knows they are signing into an isolated test database

#### Scenario: Omitting Test env badge in production mode
- **WHEN** the backend responds to `GET /api/v1/meta` with `{"app_mode": "production", "git_ref": null, "boot_id": "..."}` (or the request fails)
- **THEN** neither the `<Header>` nor `Onboarding` renders any test environment badge

#### Scenario: Open browser tab reloads cleanly on production-to-test or test-to-production switchover
- **WHEN** a user has the app open in a browser tab or installed PWA while the daemon switches between `production` and `test` mode and the tab regains focus or reconnects
- **THEN** `useAppMode` refetches `GET /api/v1/meta` (`Cache-Control: no-store`), detects the `app_mode` change, and reloads the page so the client loads the active environment's bundle and session cookie without split-brain state
