# Household Coordination App — Design System Specification

> **Status**: Canonical Design System Specification (IBM Carbon Design System v11)  
> **Governing Intent**: [`INTENT.md`](./INTENT.md)  
> **Design System**: [IBM Carbon Design System v11](https://carbondesignsystem.com/) (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`)  
> **Themes**: Carbon **Gray 10 (`g10`)** Light Mode · Carbon **Gray 100 (`g100`)** Dark Mode  
> **Target Platforms**: Mobile-First PWA (iOS / Android), Responsive Desktop Web, Countertop Kitchen Kiosk

---

## 1. Core Vision & Design Philosophy

Domestic coordination should feel **instinctive, calm, and structured**—never cluttered with redundant controls, decorative skeuomorphism, or competing visual noise.

This application adopts **IBM Carbon Design System v11** as its canonical visual and interaction foundation. Carbon's disciplined 2x Grid, strict neutral layering, IBM Plex typography, and standardized interactive primitives (`UI Shell`, `Tile`, `Tag`, `OverflowMenu`, `Toggle`, `Modal`, `ProgressBar`) directly solve the app's two core domestic jobs:

1. **<200ms Glanceability**: A roommate walking past the kitchen knows immediately whether the dishwasher is clean, dirty, or running—and whose chores remain this week.
2. **Low-Friction Mobile Ergonomics**: Every frequent action (`Start Cycle`, `Mark Done`, `+ Log Duty`, `Claim Chore`) is a single thumb-sized (`48px`) tap, while infrequent management actions (`Edit`, `Swap`, `Reassign…`, `Abort`, `Delete`) live quietly inside a predictable Carbon `OverflowMenu` (`⋮`).

| Principle | Carbon v11 Application |
| :--- | :--- |
| **1. Clarity Through Layering** | Use Carbon's strict neutral layer model (`$background` → `$layer-01` → `$layer-02`) with explicit `<Layer>` nesting inside `<Tile>`s instead of decorative borders, shadows, or tilts. |
| **2. Progressive Disclosure** | One dominant primary action per tile; secondary and destructive actions sit inside Carbon `OverflowMenu` (`⋮`) behind explicit confirmation modals. |
| **3. Strict Responsive Grid** | Build every screen on Carbon's **2x Grid** (`4 / 8 / 16` columns) with `size="lg"` (`48px`) touch targets for mobile-first ergonomics. |
| **4. Semantic Status Discipline** | Reserve color exclusively for semantic state (`Tag`, `ProgressBar`, `InlineNotification`, primary/danger `Button`s). Never decorate idle cards with alarm colors. |
| **5. Quiet Sensory Polish** | Preserve optional **Web Audio** feedback, subtle mobile haptics, and light completion confetti behind Settings `Toggle` controls—never mandatory, never noisy. |

---

## 2. Themes & Color Token Architecture

All surfaces, text, borders, and interactive states MUST consume Carbon v11 CSS custom properties (`--cds-*`) driven by Carbon's `<Theme>` provider (`ThemeContext.tsx`), respecting `prefers-color-scheme` on first load and persisting user choice in `localStorage`.

### 2.1 Official Theme Pairing & Layer Nesting

| Role | Light Mode: Carbon **Gray 10 (`g10`)** | Dark Mode: Carbon **Gray 100 (`g100`)** | Carbon Token |
| :--- | :--- | :--- | :--- |
| **Page Canvas** | `#f4f4f4` (Gray 10) | `#161616` (Gray 100) | `--cds-background` |
| **Primary Tile / Card Surface** | `#ffffff` (White) | `#262626` (Gray 90) | `--cds-layer-01` |
| **Nested / Interactive Surface** | `#f4f4f4` (Gray 10) | `#393939` (Gray 80) | `--cds-layer-02` |
| **Subtle Divider / Hairline** | `#e0e0e0` (Gray 20) | `#393939` (Gray 80) | `--cds-border-subtle-01` |
| **Primary Text** | `#161616` (Gray 100) | `#f4f4f4` (Gray 10) | `--cds-text-primary` |
| **Secondary Text** | `#525252` (Gray 70) | `#c6c6c6` (Gray 30) | `--cds-text-secondary` |
| **Interactive Primary** | `#0f62fe` (Blue 60) | `#0f62fe` (Blue 60) | `--cds-button-primary` |
| **Focus Ring** | `2px solid #0f62fe` | `2px solid #ffffff` | `--cds-focus` |

- **Portal Theme Inheritance**: `document.documentElement` MUST carry Carbon's active theme zone class (`.cds--g10` / `.cds--g100` from `@carbon/styles/scss/zone`) or explicit `:root[data-carbon-theme]` SCSS theme mixins so portaled `<Modal>`, `<OverflowMenu>`, and `<Tooltip>` overlays inherit `g10` / `g100` tokens reliably.
- **Explicit `<Layer>` Inside `<Tile>`**: In Carbon v11, `<Tile>` sits on `layer-01` and does **not** automatically increment layer context. Any interactive surface nested inside a `<Tile>` (such as Onboarding `<TextInput>`/`<PasswordInput>`, Settings `<CodeSnippet>`, or nested sub-panels) MUST be wrapped in Carbon `<Layer>` so it steps cleanly to `layer-02` (`#f4f4f4` in `g10` / `#393939` in `g100`) with full visual contrast.

### 2.2 Semantic Status Mapping (Carbon `Tag` & Support Tokens)

Status indicators are **read-only outputs** rendered with Carbon `<Tag>` using **Sentence case** labels (never styled to look like clickable buttons, and never decorating idle cards with alarm red):

| Domain State | Display Label | Carbon `Tag` Type | Visual Meaning |
| :--- | :--- | :--- | :--- |
| **Appliance: `empty`** | `Empty` | `cool-gray` | Idle / available for loading |
| **Appliance: `dirty`** | `Dirty` | `warm-gray` | Loaded / waiting to start (calm idle, never alarm red) |
| **Appliance: `running`** | `Running` | `blue` | Active cycle in progress |
| **Appliance: `running` (timer elapsed)** | `Cycle complete` | `magenta` | Timer finished; awaiting human confirmation (paired with `<InlineNotification kind="warning" lowContrast hideCloseButton />` and `<ProgressBar status="error" />`) |
| **Appliance: `needs_attention`** | `Ready to empty` | `teal` | Cycle done; ready to unload |
| **Appliance: `clean`** | `Clean` | `green` | Clean and ready |
| **Chore: Completed** | `Completed` | `green` | Completed this week |
| **Chore: Continuous Duty** | `Continuous duty` | `cyan` | Ongoing tally duty |
| **Chore: Away Member (Pool)** | `<Name> (Away)` | `purple` | Claimable while roommate is away |
| **Chore: Unassigned (Pool)** | `Unassigned` | `cool-gray` | Claimable open duty |
| **Role: Admin** | `Admin` | `blue` (size `sm`) | Household administrator |
| **Environment: Test Mode (`app_mode === "test"`)** | `Test env` | `magenta` (size `sm`) | Isolated daemon test environment indicator in `<Header>` and `Onboarding`, wrapped in `<span className="chores-test-env-badge" title={...}>` (tooltip shows `git_ref`; omitted in `production` mode) |

---

## 3. Typography (IBM Plex)

All typography uses Carbon's official **IBM Plex** typefaces (`IBM Plex Sans` for UI copy and headings, `IBM Plex Mono` for invite codes, timers, and tabular counts) via Carbon's type scale tokens:

| UI Role | Carbon Type Token | Size / Weight | Usage |
| :--- | :--- | :--- | :--- |
| **Page Heading** | `heading-04` | `28px` / `400` | View titles (`Appliances`, `Chores`, `Settings`) |
| **Section Heading** | `heading-03` | `20px` / `400` | Subsections (`My Duties`, `Up for Grabs`, `Household Members`) |
| **Tile / Card Title** | `heading-compact-02` | `16px` / `600` | Appliance names, chore titles, settings group headers |
| **Body Copy** | `body-compact-01` / `body-01` | `14px` / `400` | Descriptions, metadata, modal copy |
| **Helper & Meta Labels** | `label-01` / `helper-text-01` | `12px` / `400` | Form labels, relative timestamps, point counts (`1 pt` / `2 pts`) |
| **Codes & Live Timers** | `code-01` / `IBM Plex Mono` | `12px–14px` / `600` | Invite codes (`RMWSRX`), countdown timers (`28:14`), numeric tallies |

- **Tabular Numerals**: All countdowns, elapsed times, and point badges MUST apply `font-variant-numeric: tabular-nums` to prevent horizontal jitter during live ticks.
- **Zero Legacy Fonts**: `Plus Jakarta Sans`, `Space Grotesk`, `JetBrains Mono`, `Fraunces`, and `Caveat` are retired (including removing Google Fonts `<link>` tags from `frontend/index.html`).

---

## 4. Responsive Layout & Mobile-First Ergonomics

### 4.1 Carbon 2x Responsive Grid

Every page uses Carbon `<Grid>` and `<Column>` across official breakpoints to maintain Carbon's outer margins and gutters, with clean full-width CSS Grid tile tracks inside `<Column sm={4} md={8} lg={16}>` so 3-up desktop grids align flush with headers (avoiding 16-column `lg={5}` 1-column orphan gaps):

| Breakpoint | Min Width | Outer Carbon Grid | Appliance Tile Track | Chore Tile Track |
| :--- | :--- | :--- | :--- | :--- |
| **`sm` (Mobile)** | `320px` | 4 cols (`sm={4}`) | `1fr` (1 column, `gap: 1rem`) | `1fr` (1 column, `gap: 1rem`) |
| **`md` (Tablet)** | `672px` | 8 cols (`md={8}`) | `repeat(2, minmax(0, 1fr))` | `repeat(2, minmax(0, 1fr))` |
| **`lg` (Desktop)** | `1056px` | 16 cols (`lg={16}`) | `repeat(3, minmax(0, 1fr))` | `repeat(2, minmax(0, 1fr))` |

### 4.2 Touch Ergonomics & Mobile-Friendly Carbon Variants

Carbon defaults to `size="md"` (`40px`), which is slightly below mobile `44px` touch-target minimums. To make Carbon feel native and effortless on phones and kitchen tablets:

- **Primary Controls (`size="lg"` = `48px`)**: All primary card CTAs (`<Button>`), form inputs (`<TextInput>`, `<PasswordInput>`, `<Select>`), and `<OverflowMenu>` triggers use `size="lg"` (`48px`) or `min-height: 44px` padded hit targets.
- **Full-Width Button Helper**: Carbon `<Button>` does not expose a `fullWidth` prop; primary card buttons use a shared CSS utility (`width: 100%; max-width: 100%`).
- **Full-Bleed Mobile Modals**: Form modals (`Add/Edit Appliance`, `Add/Edit Chore`, `Cycle Duration`) MUST pass `hasScrollingContent` to Carbon `<Modal>` so the body scrolls cleanly with a **sticky footer** on `sm` and `800px`-tall viewports; read-only modals (`Appliance History`) use `passiveModal`.
- **No Horizontal Overflow**: Zero elements may overflow the viewport at `320px–390px` widths.

### 4.3 Spacing Scale & Vertical Rhythm (Proximity Rules)

All vertical and horizontal gaps follow an **8px base grid** (with a `4px` micro-step for tightly paired text) anchored by the **Law of Proximity**: elements that belong together sit closer than separate groups (`inner gap < outer gap`).

| Relationship | Token / Value | Rule |
| :--- | :--- | :--- |
| **Title → Subtitle** | `0.25rem` (`4px`) | Keep a heading and its helper description visually bonded as one unit. |
| **Section Header → Hairline** | `0.5rem` (`8px`) | Tight `padding-bottom` before the subtle divider line. |
| **Tile / Card Internal Gap** | `0.75rem–1rem` (`12px–16px`) | Uniform `1rem` (`16px`) tile padding on mobile (`1.25rem` on Settings/desktop panels); avoid asymmetric side padding. |
| **Header / Toolbar → First Block** | `1.5rem` (`24px`) | Consistent breathing room below every page header divider (`Appliances`, `Chores`, `Settings`). |
| **Top-of-Page Padding** | `1.5rem` (`24px`) | Uniform top clearance between the `48px` `<Header>` and every view's page title. |
| **Section → Section** | `2rem` (`32px`) | Clear visual break between distinct sections (`My Duties`, roommate duties, `Up for Grabs`, Settings tiles). |
| **Tile Header Alignment** | `min-height: 3rem; align-items: center;` | Align tile titles vertically with `48px` `<OverflowMenu>` triggers via Flexbox—never manual `padding-top` offsets. |
| **Adjacent Notice / Banner** | `1rem–1.5rem` (`16px–24px`) | Contextual `<InlineNotification>` bars sit closer to the content they describe than full `32px` section breaks. |

---

## 5. Application Shell & Navigation

### 5.1 Desktop (`>= 672px`): Carbon UI Shell (`48px` Header)
- Built with `@carbon/react` `<Header>`, `<HeaderName>`, `<HeaderNavigation>`, `<HeaderMenuItem>`, `<HeaderGlobalBar>`, and `<HeaderPanel>`.
- Uses Carbon's canonical dark UI Shell header bar (`#161616`, matching `manifest.json` `theme_color`) across both `g10` and `g100` modes.
- **Left**: `HeaderName` displays the Household Name (e.g., `42 Beacon`).
- **Center/Left**: `HeaderNavigation` provides direct 1-click links for **Appliances**, **Chores**, and **Settings**.
- **Right (`HeaderGlobalBar`)**: Compact `48×48px` `<HeaderGlobalAction>` icon buttons for:
  1. **Audio Mute Toggle** (`VolumeUp` / `VolumeMute`) — desktop quick-toggle (also available in Settings)
  2. **Theme Toggle** (`Asleep` / `Light`)
  3. **Account / Household Panel** (`UserAvatar`) opening a Carbon `<HeaderPanel>` (with explicit `aria-label`, Escape key, and click-outside dismissal) displaying Nickname, Admin/Away `Tag`s, Kiosk active indicator (when Wake Lock is enabled), quick-copy **Invite Code** (`<CodeSnippet type="inline">`), and quick `Away Mode` `<Toggle>`.

### 5.2 Mobile (`< 672px`): Slim `48px` Header + Fixed Bottom Tab Bar
- **Top `Header` (`48px`)**: Shows Household Name on the left and compact `HeaderGlobalAction` icons (Theme Toggle + Account/Invite Panel) on the right—omitting the redundant Audio button (available in Settings) and reducing mobile top chrome from ~200px to `48px`.
- **Fixed Bottom Navigation Bar**: Because `@carbon/react` does not ship a mobile bottom bar, render a semantic `<nav aria-label="Primary navigation">` pinned to the bottom on `< 672px`:
  - **Surfaces & Tokens**: `background: var(--cds-layer-01)`, `border-top: 1px solid var(--cds-border-subtle-01)`, active top bar in `var(--cds-interactive)`.
  - **Touch & Safe-Area**: Three `<button type="button" aria-current={active ? 'page' : undefined}>` items (`Appliances`, `Chores`, `Settings`) with `min-height: 56px`, `@carbon/icons-react` 20px icons + `label-01` text, `padding-bottom: env(safe-area-inset-bottom)` on `<nav>`, and `:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: -2px; }`.
  - **Layering (`z-index`)**: `z-index: 5000` (strictly below Carbon `OverflowMenu` `6000`, `Header` `8000`, and `Modal` `9000`).
  - Main content adds matching bottom padding (`padding-bottom: calc(72px + env(safe-area-inset-bottom))`) on `sm` viewports so cards never hide behind the bar.

---

## 6. Screen & Component Specifications

### 6.1 Appliances View
- **Page Header**: Concise Carbon header row with title (`Appliances`) and a single primary `+ Add Appliance` button (`size="lg"`).
- **Appliance `Tile` Anatomy**:
  1. **Header Row**: Domestic icon (`@carbon/icons-react` glyphs such as `Cafe`, `Windy`, `RainDrop`, `Flash`, `Cube`, `Clean`, plus minimal 20px Carbon-stroke SVGs for Washer/Dishwasher where absent from `@carbon/icons-react`), Appliance Name (`heading-compact-02`, omit duplicate type subtitle when it matches the name), and a right-aligned **`OverflowMenu` (`⋮`, `size="lg"`, `flipped`)** containing:
     - `Edit appliance`
     - `View history`
     - `Abort / Reset cycle` *(rendered **only** when `current_state !== state_step_1`; triggers a Carbon `danger` confirmation `Modal`)*
     - `Delete appliance` *(`isDelete hasDivider`; triggers a Carbon `danger` confirmation `Modal` lifted to `ApplianceDashboard`, calling `DELETE /api/v1/appliances/{id}`)*
  2. **Status Row**: Carbon `<Tag>` for current state (Sentence case per §2.2) + single accurate UTC-normalized elapsed timestamp (`Updated just now` / `4m ago`).
  3. **Active Timer Block** *(only when `running` with timer)*: Carbon `<ProgressBar>` + **one** clean tabular countdown (`28m 14s remaining`), or `<ProgressBar status="error" />` + `<InlineNotification kind="warning" lowContrast hideCloseButton />` (`Cycle complete — confirm when unloaded`) when elapsed.
  4. **Attribution Line**: Crisp `Updated by Maya` when a roommate triggered the state; **omit** `by System/Sensor` on idle default cards.
  5. **Primary Action**: One single full-width `size="lg"` Carbon `<Button>` at the bottom (`Start Cycle`, `Confirm & Mark Ready`, `Mark Emptied`). No secondary red link beneath it.
- **Loading, Error & Empty States**:
  - **Loading**: 3 Carbon `<Tile>` skeletons (`<SkeletonText heading />` + `<SkeletonPlaceholder />`) in the same 3-up/2-up/1-up grid.
  - **Error**: `<InlineNotification kind="error" lowContrast />` with a `Retry` action button.
  - **Empty**: Calm Carbon `<Tile>` ("No appliances tracked yet") with a `+ Add Appliance` CTA.
- **Add/Edit Appliance Preset Prefill**: Clicking a preset (e.g., `Dishwasher Loop`, `Espresso Maker`) automatically prefills the appliance `Name` field if it is empty or still equals a previously clicked preset's default name.

### 6.2 Chores & Rotation View
- **Compact Toolbar**: Replace the heavy 4-button card with a single Carbon page-header action bar:
  - Primary CTA: `+ Add Chore`
  - Secondary rotation controls: `Start Rotation` / `Pause Rotation` and `Re-shuffle` *(requires Carbon confirmation `<Modal>`)*—removing duplicate `Set Away` (accessible from Header panel & Settings) and deduplicating paused-rotation notices into a single Carbon `<InlineNotification kind="info" lowContrast hideCloseButton />`.
- **Chore `Tile` Anatomy**:
  1. **Header Row**: Chore title (`heading-compact-02`, using `--cds-text-secondary` when completed), Effort `<Tag>` (`1 pt` / `2 pts` with correct singular/plural grammar), status `<Tag>` (`Completed` `green`, `Continuous duty` `cyan`, or Pool `Away`/`Unassigned`), and a right-aligned **`OverflowMenu` (`⋮`, `size="lg"`, `flipped`)** containing:
     - `Swap` *(when pending & assigned)*
     - `Reassign…` *(opens a compact Carbon `<Modal>` listing only other `active` members; omitted/disabled if no other active member exists)*
     - `Release to pool` *(when rotation is paused and pending)*
     - `Edit chore`
     - `Delete chore` *(`isDelete hasDivider`; triggers a Carbon `danger` confirmation `<Modal>` lifted to `ChoreDutyView`)*
  2. **Weekly Chore (`single_weekly`) Primary Action**:
     - Unambiguously **one** full-width `size="lg"` bottom `<Button>` (no conflicting separate checkbox): `Mark Done` (`kind="primary"`) when pending; `Undo` (`kind="tertiary"`) alongside the `green` `Completed` `<Tag>` when completed.
  3. **Continuous Duty (`continuous_duty`) Tally & 1-Tap Logging**:
     - **No completion checkbox**.
     - Crisp geometric SVG/CSS tally clusters (4 vertical strokes + 5th diagonal crossbar in `--cds-text-primary`, zero `roughjs`) + tabular count label (`1 instance` / `3 instances`).
     - Single `48px` footer flex row: **`+ Log Duty`** (`flex: 1`, `kind="primary"`, `size="lg"`) that **immediately logs an instance in 1 tap** (confirmed by a subtle low-contrast `<ToastNotification>`), paired with **`Log with note`** (`kind="ghost"`, `size="lg"`) opening the note modal. Labels are identical on both "My Duties" and roommate tiles.
  4. **Up for Grabs Pool & Empty States**:
     - Distinguish between *"No chores created yet"* (with `+ Add Chore` CTA) when 0 chores exist vs. *"All chores are assigned"* when chores exist.
     - Single full-width `size="lg"` `Claim Chore` primary button per pool tile.
  5. **Loading & Error States**: Carbon `<Tile>` skeletons during initial fetch and `<InlineNotification kind="error" lowContrast />` with `Retry` on failure.

### 6.3 Settings View
- Organized into clean Carbon `<Tile>` sections on a single readable column (`max-width: 720px` centered on desktop), wrapping nested interactive inputs/snippets in `<Layer>`:
  1. **Household Info**: Household name, Invite Code rendered with Carbon `<CodeSnippet type="inline">` inside `<Layer>`, and Admin `Regenerate code` button (with confirmation `<Modal>`).
  2. **Household Members**: Clean member rows with Nickname, Role/Away `<Tag>`s, and Admin `Remove` danger ghost button (with danger confirmation `<Modal>`).
  3. **My Profile & Presence**: Nickname + Carbon `<Toggle>` for **Away Mode** (proper horizontal gap and mobile stacking—zero text collision).
  4. **App Preferences**: Official Carbon `<Toggle>` switches for **Dark Mode (`g100`)**, **Audio & Haptic Feedback**, **Countertop Kiosk Mode (Wake Lock)** (with active status badge when held), and **Push Notifications**.
  5. **Session**: Full-width secondary/danger-tertiary `Log Out` button.

### 6.4 Onboarding View (Join / Create / Log In)
- Centered Carbon `<Tile>` (`max-width: 440px`) on `$background` with a top-right `<Button hasIconOnly kind="ghost" size="lg" iconDescription="Toggle dark mode" />` theme switcher (never a bare `HeaderGlobalAction` outside `<Header>`).
- Carbon `<Tabs>` (`<TabList contained>`: `Join House`, `Create House`, `Log In`) with `<Layer>`-wrapped `size="lg"` `<TextInput>` and `<PasswordInput>` fields.
- **Copy & Validation Clarity**:
  - Placeholder: `6-character code (e.g. ABC123)` (never `"6-letter"`).
  - On `Log In`, **Invite Code** is always **required** (clean and safe on shared kitchen kiosks) with clear Carbon `helperText`.
  - Surface API errors via Carbon `<InlineNotification kind="error" lowContrast />` with human-friendly fallback copy for 5xx responses.

### 6.5 Modals & Notifications
- All modals use official `@carbon/react` `<Modal>` (`hasScrollingContent` for forms, `passiveModal` for read-only history, `danger` for destructive confirmations), with delete confirmations lifted to page containers (`ApplianceDashboard`, `ChoreDutyView`) so WebSocket updates cannot unmount a modal mid-request.
- Transient feedback uses Carbon `<ToastNotification lowContrast />` stacked in the bottom-right on desktop (`>= 672px`) and at `top: 56px; left: 16px; right: 16px;` on mobile (cleanly below the `48px` `<Header>` and clear of the bottom tab bar).

---

## 7. Sensory Feedback (Optional & Subtle)

- **Web Audio (`audioService.ts`)**: Keep the zero-dependency Web Audio micro-click (~80ms) for primary domestic completions (`Start Cycle`, `Mark Clean`, `Mark Done`, `+ Log Duty`, `Claim Chore`), gated by `AudioContext` and the Settings `<Toggle>`.
- **Micro-Haptics**: Keep subtle `navigator.vibrate` pulses on primary completions on supported mobile browsers.
- **Celebration**: Keep subtle `canvas-confetti` burst on weekly chore completion (respecting `prefers-reduced-motion` and Settings).

---

## 8. Migration & Deprecation Checklist

### 8.1 Deprecate & Remove
- Remove `roughjs`, `framer-motion`, `lucide-react`, and Tailwind CSS packages/configs (`tailwindcss`, `postcss`, `autoprefixer`, `tailwind-merge`, `tailwind.config.js`, `postcss.config.js`) once all views are migrated.
- Remove legacy stationery components: `frontend/src/components/stationery/{PaperCard,NotebookTab,StatusStamp,IdentitySticker,ScribbleCheckbox}.tsx`.
- Remove custom warm-oatmeal/porcelain CSS tokens (`--canvas-bg`, `--canvas-card`, `--accent-slate`, `--accent-sage`, `--accent-crimson`, `--border-stone`), global dashed `:focus-visible` rule, and superseded `components/ui/{Modal,Button,ConfirmDialog,ErrorBanner,FormField,Toast}.tsx` wrappers once replaced by `@carbon/react` equivalents.

### 8.2 Adopt & Standardize
- Install `@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, and `sass`; configure `frontend/src/styles/carbon.scss` with Carbon theme zones (`.cds--g10` / `.cds--g100`) and IBM Plex Sans/Mono.
- Wrap the application root in Carbon `<Theme theme={isDark ? 'g100' : 'g10'}>` and sync the matching `.cds--g10` / `.cds--g100` class on `document.documentElement`.
- Clean up `frontend/index.html` (remove legacy Google Fonts `<link>` tags for `Plus Jakarta Sans` / `JetBrains Mono` and set `<meta name="theme-color" content="#161616" />`).
- Update `frontend/public/manifest.json` (`theme_color: "#161616"`, `background_color: "#f4f4f4"`) and `INTENT.md` (§5, §8, §9) to align with Carbon `g10`/`g100`.
