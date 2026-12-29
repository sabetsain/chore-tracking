# Spec Delta

## ADDED Requirements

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
