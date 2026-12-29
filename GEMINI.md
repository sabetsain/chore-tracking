# Agent Instructions

## 1. Project Context & Handoffs
- At the start of a session, read the project handoffs in `~/.gemini/handoffs` (such as `~/.gemini/handoffs/household-coordination-handoff.md`) to establish current architecture, completed capabilities, conventions, and roadmap context.

## 2. Codebase Exploration & Navigation (Graphify)
- Before modifying code, designing features, or tracing dependencies, query the knowledge graph in `graphify-out/graph.json` with `/graphify query "<question>"`.
- Trace relationships across concepts and architectural layers with `/graphify path "<source>" "<target>"`.
- Use the graph to identify God Nodes, community boundaries, and affected test suites ahead of changes.

## 3. Knowledge Graph Maintenance
- After adding or modifying features, models, endpoints, or OpenSpec specifications, run `/graphify --update` to refresh `graphify-out/graph.json`, `graph.html`, and `GRAPH_REPORT.md`.
- The installed git post-commit hook automatically re-extracts AST relationships on each commit.

## 4. Planning, Delegation & Swarm Model Allocation
- Evaluate whether a proposed change calls for a full specification (such as an OpenSpec change) or a lightweight implementation plan.
- Assess whether a `/grill-me` alignment session with the user is appropriate before drafting a plan or specification so ambiguities and design trade-offs are resolved early.
- Delegate code changes to subagents or swarm workers to keep the orchestration context focused and uncluttered.
- In `/swarm` sessions, assign Helium models to planning and implementation workers, and reserve Neon models for orchestration and complex reasoning.

## 5. Roadmap & Product Specifications
- Consult `ROADMAP.md` for long-term product vision, architectural specs for upcoming capabilities (such as the Custom Appliance Engine, E-Ink Kiosk hardware, Smart Plug power profiling, and Chore Karma economics), and roadmap priorities.
- Update `ROADMAP.md` when new ideas, future architectures, or deferred capabilities emerge.

## 6. Git & Worktree Conventions
- Commit completed work—whether an OpenSpec change or an implementation plan—with a clear, descriptive commit message.
- Leave git worktrees intact; the user manages worktree cleanup manually.

## 7. Local Daemon Deployment (Tailscale)
- Before merging changes to `main`, you can test a feature branch or git worktree against the real containerized daemon/Tailscale topology without touching production data or cookies: run `./scripts/daemon.sh test` (or `./scripts/daemon.sh test --source <path>`, adding `--reset-db` for a clean test DB), verify the `Test env` badge and `./scripts/daemon.sh status`, and switch back with `./scripts/daemon.sh prod` (or wipe test data via `./scripts/daemon.sh test-reset`).
- After merging or committing changes to `main` that affect `frontend/`, `backend/`, or container config, rebuild and restart the Tailscale-serving daemon containers with `./scripts/daemon.sh start` and verify health with `./scripts/daemon.sh status`.
