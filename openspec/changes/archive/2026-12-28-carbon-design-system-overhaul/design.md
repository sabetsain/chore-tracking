## Context

A live end-to-end UI audit of the Household Coordination App (commit `c80eda6`) across desktop (`1280×800`, light and dark) and mobile (`390×844`) revealed three compounding problems:
1. **Chrome and card clutter**: A ~200px 3-row floating header on mobile (whose `Settings` tab overflows horizontally), a second 4-button toolbar card on Chores, red `Abort / Reset Cycle` links on idle appliances, and Chore cards carrying simultaneous checkboxes, action buttons, edit/delete icons, `Swap`, `Release`, and `Reassign:` dropdowns.
2. **Functional gaps & defects**: No UI or API endpoint to delete appliances; a 1-hour UTC-vs-local timezone offset bug on appliance timers and elapsed labels (naive ISO timestamps parsed as local time); conflicting checkbox and `+ Log Duty` controls on continuous-duty chores; `Invite Code (optional)` failing with `400` on `Log In`; `1 pts` pluralization; and unconfirmed destructive/high-impact actions (`Abort / Reset Cycle`, `Re-shuffle Buckets`).
3. **Design system fragmentation**: Custom Tailwind utilities, bespoke `components/ui/` wrappers, `roughjs` hand-drawn elements, `framer-motion` card transforms, and inconsistent spacing/toggles make the interface harder to maintain and less cohesive than an established design system.

We have overhauled `DESIGN.md` to establish **IBM Carbon Design System v11** (`@carbon/react`, `@carbon/styles`, `@carbon/icons-react`) as the canonical design system. This design document defines how we migrate the frontend and add the supporting backend fixes cleanly using TDD.

## Goals / Non-Goals

**Goals:**
- Adopt official `@carbon/react`, `@carbon/styles`, and `@carbon/icons-react` (v11) with Carbon **Gray 10 (`g10`)** light mode and **Gray 100 (`g100`)** dark mode driven by `ThemeContext` via Carbon's `<Theme>` provider + root theme zone classes for portaled overlays + explicit `<Layer>` nesting inside `<Tile>`s.
- Deliver mobile-first ergonomics on Carbon: Carbon 2x Grid (`<Column sm={4} md={8} lg={16}>` wrapping flush CSS Grid tile tracks), `size="lg"` (`48px`) primary controls and inputs, full-bleed mobile `<Modal hasScrollingContent>` with sticky footers, a `48px` Carbon UI Shell `<Header>`, and a semantic, Carbon-tokenized fixed mobile bottom 3-tab bar.
- Declutter Appliance and Chore tiles via progressive disclosure (`OverflowMenu` `⋮` for Edit/History/Swap/Reassign/Release/Abort/Delete with lifted confirmation modals), unambiguous `single_weekly` `Mark Done`/`Undo` CTA, and 1-tap `continuous_duty` logging (`+ Log Duty` + `Log with note` in a single `48px` row).
- Fix all live-audit defects: backend `DELETE /api/v1/appliances/{appliance_id}` + `APPLIANCE_DELETED` WS event, `UtcDatetime` serialization across all `*Out` schemas + frontend `parseUtcDate()` normalization, required Invite Code on `Log In`, `1 pt` pluralization, confirmation modals on destructive/high-impact actions, preset name prefill, and accurate loading/error/empty states.
- Preserve optional Web Audio micro-clicks (`audioService.ts`), subtle mobile haptics, and completion confetti (`canvas-confetti`) behind Settings `<Toggle>` switches.
- Retire `roughjs`, `framer-motion`, `lucide-react`, Tailwind CSS packages/configs, legacy `components/stationery/*` (replacing `TallyCounter` with crisp geometric SVG/CSS strokes), and bespoke `components/ui/*` wrappers.

**Non-Goals:**
- Introducing new product domains from `ROADMAP.md` (Karma, Photo Proof, Smart Pantry, IoT webhooks).
- Changing chore rotation algorithms (Greedy LPT), appliance linear state-machine rules, or authentication/WebSocket protocols.
- Adopting `@carbon/ibm-products` or React Native—`@carbon/react` + `@carbon/styles` + `@carbon/icons-react` cover 100% of our responsive web/PWA needs without extra bundle weight.

## Decisions

### Decision 1: Official `@carbon/react` + `@carbon/styles` + `@carbon/icons-react` and Safe Incremental Tailwind Retirement
- **Choice**: Install `@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, and `sass`, compiling Carbon SCSS in Vite 6 via `frontend/src/styles/carbon.scss` (with `css.preprocessorOptions.scss` configured for Dart Sass modern compiler). Immediately disable Tailwind Preflight (`corePlugins: { preflight: false }` in `tailwind.config.js`) and remove the global dashed `:focus-visible` rule from `frontend/src/index.css` so Tailwind never overrides Carbon component resets or `--cds-focus` rings during Iterations 1–4. Remove Tailwind packages and configs completely in Iteration 5.
- **Vitest Performance & Shims**: Set `test: { css: false }` in `frontend/vite.config.ts` so jsdom doesn't re-parse the full Carbon stylesheet on every test file, and add `ResizeObserver` + `Element.prototype.scrollIntoView` shims in `frontend/src/setupTests.ts`.
- **Rationale**: Official Carbon v11 delivers WCAG AA contrast, ARIA focus traps, keyboard navigation, and IBM Plex typography out of the box without maintaining custom UI primitives.
- **Alternative Considered**: Re-implementing Carbon tokens in Tailwind. Rejected because rebuilding Carbon's `OverflowMenu`, `UI Shell`, `Modal`, `Toggle`, and `Tabs` accessibility behaviors recreates the exact maintenance burden we are eliminating.

### Decision 2: Carbon `g10` (Light) + `g100` (Dark), Portal Theme Zones, and `<Layer>` Nesting
- **Choice**:
  - Wrap the React tree in `<Theme theme={isDark ? 'g100' : 'g10'}>` inside `App.tsx`.
  - Import `@carbon/styles/scss/zone` in `carbon.scss` and toggle `.cds--g10` / `.cds--g100` directly on `document.documentElement` inside `ThemeContext.tsx`. Because portaled `<Modal>`, `<OverflowMenu>`, and `<Tooltip>` nodes mount under `document.body` outside `<Theme>`, root zone classes guarantee portals inherit the active theme tokens.
  - Wrap interactive controls nested inside `<Tile>` (Onboarding `<TextInput>`/`<PasswordInput>`, Settings `<CodeSnippet>`, nested sub-panels) in Carbon `<Layer>` so they step cleanly from `layer-01` to `layer-02`.
- **Rationale**: Prevents the two most common Carbon v11 theming pitfalls: light-mode portals appearing in dark mode, and white-on-white / Gray-90-on-Gray-90 inputs inside `<Tile>`.

### Decision 3: Carbon `48px` UI Shell on Desktop + Semantic Carbon-Tokenized Fixed Bottom Bar on Mobile
- **Choice**: Use `@carbon/react` canonical dark `<Header>` (`48px`), `<HeaderName>`, `<HeaderNavigation>`, `<HeaderMenuItem>`, `<HeaderGlobalBar>`, and `<HeaderPanel>` (with explicit `aria-label`, Escape key, and click-outside dismissal) for the top bar. Hide `<HeaderNavigation>` and the desktop Audio button below `672px` (`md`), and render a fixed `<nav aria-label="Primary navigation">` bottom bar with three `<button type="button" aria-current={active ? 'page' : undefined}>` tabs (`Appliances`, `Chores`, `Settings`), `min-height: 56px`, `padding-bottom: env(safe-area-inset-bottom)`, `:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: -2px; }`, and `z-index: 5000` (strictly below Carbon `OverflowMenu` `6000`, `Header` `8000`, `Modal` `9000`).
- **Grid Alignment**: Wrap tile collections in `<Grid><Column sm={4} md={8} lg={16}>` with an inner CSS Grid (`1fr` / `repeat(2, minmax(0, 1fr))` / `repeat(3, minmax(0, 1fr))`, `gap: 1rem`) so 3-up Appliances align flush with headers without 16-column `lg={5}` orphan gaps.
- **Rationale**: Preserves 1-tap thumb navigation on mobile while cutting mobile top chrome from ~200px to `48px`.

### Decision 4: Progressive Disclosure via `OverflowMenu`, Lifted Confirmation Modals, and Unambiguous Card CTAs
- **Choice**:
  - **Appliance `Tile`**: One full-width (`width: 100%; max-width: 100%`) `size="lg"` primary CTA (`Start Cycle`, `Confirm & Mark Ready`, `Mark Emptied`). Secondary/destructive actions (`Edit`, `View history`, `Abort / Reset cycle` shown only when `current_state !== state_step_1`, and `Delete appliance` with `isDelete hasDivider`) move into a top-right `OverflowMenu` (`size="lg"`, `flipped`). Semantic Sentence-case `<Tag>`s (`Empty`=`cool-gray`, `Dirty`=`warm-gray`, `Running`=`blue`, `Cycle complete`=`magenta`, `Ready to empty`=`teal`, `Clean`=`green`).
  - **Chore `Tile`**:
    - `single_weekly`: Unambiguously one full-width `size="lg"` bottom `<Button>` (`Mark Done` `kind="primary"` when pending; `Undo` `kind="tertiary"` with `green` `Completed` `<Tag>` when done)—no conflicting separate checkbox.
    - `continuous_duty`: **No checkbox**. Crisp geometric tally marks + a single `48px` flex row (`+ Log Duty` `flex: 1` `kind="primary"` 1-tap increment + `Log with note` `kind="ghost"` modal trigger), with low-contrast `<ToastNotification>` feedback.
    - `OverflowMenu` (`⋮`): `Swap`, `Reassign…` (compact Carbon `<Modal>` listing only other `active` members; omitted/disabled if none), `Release to pool` (when paused), `Edit chore`, and `Delete chore` (`isDelete hasDivider`).
  - **Lifted Destructive Modals**: Lift Delete/Reset confirmation `<Modal>` state to `ApplianceDashboard` and `ChoreDutyView` so WebSocket `APPLIANCE_DELETED` / `CHORE_UPDATED` events cannot unmount a tile's inline modal before the HTTP `DELETE` promise settles.
- **Rationale**: Eliminates card clutter, double-logging ambiguity, and mid-request modal unmount errors while cutting continuous duty logging from 2 taps to 1 tap.

### Decision 5: Backend `DELETE /api/v1/appliances/{appliance_id}` & Full `UtcDatetime` Serialization
- **Choice**:
  - Add `passive_deletes=True` on `Appliance.state_logs` in `backend/app/models.py` (letting DB `ON DELETE CASCADE` handle log cleanup cleanly without loading rows into Python).
  - Add `delete_appliance(uow, household_id, appliance_id)` in `backend/app/services/appliance_service.py` and `DELETE /api/v1/appliances/{appliance_id}` returning `Response(status_code=status.HTTP_204_NO_CONTENT)` in `backend/app/routers/appliances.py`. Any authenticated household member (`get_current_member`) may delete an appliance in their household (consistent with `delete_chore`); cross-household/nonexistent IDs raise `ApplianceNotFoundError` (`404`). Broadcast `APPLIANCE_DELETED` via `uow.record_ws(..., {"appliance_id": str(appliance_id)})`.
  - Frontend: Add `deleteAppliance` to `useAppliances()` (`trackPending`), add `APPLIANCE_DELETED` to `WebSocketEvent`, remove the item from `['appliances']`, and call `queryClient.removeQueries({ queryKey: ['appliances', applianceId, 'history'] })`.
  - **UTC Normalization**:
    1. Backend: Define `UtcDatetime = Annotated[datetime, AfterValidator(_ensure_utc)]` in `backend/app/schemas.py` (attaching `timezone.utc` when `tzinfo is None`) and apply it across **all** `*Out` response schemas (`ApplianceOut`, `ApplianceStateLogOut`, `ChoreOut`, `ChoreAssignmentOut`, `ChoreLogOut`, `MemberOut`, `HouseholdOut`, `PushSubscriptionOut`).
    2. Frontend: Add `parseUtcDate(isoString: string): Date` in `frontend/src/utils/time.ts` that normalizes SQLite space separators (`" "` → `"T"`), appends `Z` when no timezone designator (`/([zZ]|[+-]\d{2}:?\d{2})$/`) is present, and guards `Number.isNaN(date.getTime())` in both `formatElapsedTime()` and `formatDateTime()`.
- **Rationale**: Guarantees zero timezone offset drift across both PostgreSQL and SQLite dev/test environments and clean, race-free appliance deletion.

### Decision 6: Geometric Tally Counter (Zero `roughjs`), Domestic Icons & Retained Optional Audio/Confetti
- **Choice**: Refactor `TallyCounter.tsx` into a crisp geometric SVG component using Carbon `--cds-text-primary` strokes (4 vertical + 1 diagonal crossbar, tabular count label) and remove `roughjs` and `framer-motion`. Use verified `@carbon/icons-react` glyphs across the UI (`Cafe`, `Windy`, `RainDrop`, `Flash`, `Cube`, `Clean`, etc.) plus minimal 20px Carbon-stroke SVGs for Washer/Dishwasher where absent from `@carbon/icons-react`. Keep `audioService.ts`, `AudioContext.tsx`, and `confetti.ts` (respecting `prefers-reduced-motion` and Settings).
- **Rationale**: Preserves tactile delight and clear domestic iconography while staying 100% visually faithful to Carbon v11.

## Risks / Trade-offs

- **[@carbon/react + React 19 peer dependency / Dart Sass deprecation warnings]** → Verify installation, TypeScript build, and a smoke Vitest test in Iteration 1 before refactoring any screens; configure `css.preprocessorOptions.scss` in `vite.config.ts` (`api: 'modern-compiler'`, `silenceDeprecations`) if `@carbon/styles` emits Sass warnings.
- **[Concurrent timer sweeper broadcast arriving just after `APPLIANCE_DELETED`]** → `timer_sweeper.py` uses a conditional `UPDATE ... WHERE id=...` so DB writes are race-safe; if a queued `APPLIANCE_STATE_CHANGED` WS message arrives milliseconds after `APPLIANCE_DELETED`, accept as a rare edge case or invalidate `['appliances']` on reconnect/focus.
- **[Existing frontend tests asserting legacy classes/text/selectors]** → Update Vitest suites test-first alongside each migrated view, querying by accessible Carbon roles/labels (`getByRole`, `getByLabelText`) rather than CSS classes.

## Migration Plan

1. **Iteration 1 — Backend Fixes & Carbon Foundation**: Implement `DELETE /api/v1/appliances/{id}` (`passive_deletes=True`, `204`, `APPLIANCE_DELETED` WS event) and `UtcDatetime` across all `*Out` schemas (TDD with pytest); install `@carbon/react`, `@carbon/styles`, `@carbon/icons-react`, `sass`; configure `carbon.scss` with `.cds--g10`/`.cds--g100` zones, `vite.config.ts` (`test.css: false`), `tailwind.config.js` (`preflight: false`), and `setupTests.ts` shims; wire `ThemeContext` to `<Theme>` + root zone classes; add `parseUtcDate()` with `NaN` & SQLite guards in `time.ts`.
2. **Iteration 2 — App Shell, Mobile Bottom Nav & Onboarding**: Build Carbon `48px` UI Shell `<Header>` + `<HeaderPanel>` + semantic fixed bottom 3-tab bar (`z-index: 5000`); migrate `Onboarding.tsx` to Carbon `<Tile>`/`<Tabs>`/`<Layer>`/`<TextInput>`/`<PasswordInput>`/`<InlineNotification>` with always-required Invite Code on `Log In`.
3. **Iteration 3 — Appliances Overhaul**: Add `deleteAppliance` to `useAppliances()` and `APPLIANCE_DELETED` handling in `useHouseholdWebSocket.ts`; migrate `ApplianceDashboard`, `ApplianceCard`, `AddApplianceModal` (with preset name prefill), `CycleDurationModal`, `CycleStepsEditor`, and History modal (`passiveModal`) to Carbon with lifted confirmation modals, calm Sentence-case `<Tag>`s, loading skeletons, empty state, and UTC-safe timers.
4. **Iteration 4 — Chores & Rotation Overhaul**: Refactor `TallyCounter` to crisp geometric SVG; migrate `ChoreCard`, `ChoreDutyView`, `UpForGrabsPool`, `ChoreFormModal`, `ChoreLogModal`, `ChoreSwapModal`, and new compact `Reassign` modal to Carbon with unambiguous `single_weekly` `Mark Done`/`Undo`, 1-tap `continuous_duty` `+ Log Duty` + `Log with note` single row, `OverflowMenu`, lifted delete confirmation, `Re-shuffle` confirmation, and `1 pt` pluralization.
5. **Iteration 5 — Settings, Cleanup & Verification**: Migrate `SettingsView` to Carbon `<Tile>`/`<Layer>`/`<Toggle>`/`<CodeSnippet>`/`<Modal>` and replace `Toast.tsx` with `<ToastNotification lowContrast />` (`top: 56px` on mobile); remove `roughjs`, `framer-motion`, `lucide-react`, Tailwind packages/configs, legacy `stationery/`/`ui/` files, and `index.html` Google Fonts; update `INTENT.md` (§5, §8, §9) and `manifest.json`; run full backend/frontend test suites, production build, and live browser visual verification across desktop (`1280×800`) and mobile (`390×844`) in `g10` and `g100`.

## Open Questions

- None—all technical and design review findings have been resolved and incorporated.
