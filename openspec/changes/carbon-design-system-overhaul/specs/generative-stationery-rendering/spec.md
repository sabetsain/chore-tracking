## REMOVED Requirements

### Requirement: Procedural Hand-Drawn Inking
**Reason**: `roughjs` procedural wobble checkboxes and strikethrough paths are retired as part of the pure Carbon Design System v11 visual overhaul.
**Migration**: Use official `@carbon/react` `size="lg"` `Mark Done` / `Undo` `<Button>` controls (`carbon-design-system`, `chore-management`).

### Requirement: Organic Continuous Duty Tally Mark Clusters
**Reason**: `roughjs` handwritten jitter tally marks are replaced by crisp geometric tally mark clusters aligned with Carbon's visual grammar.
**Migration**: Use the refactored geometric `TallyCounter` component styled with Carbon `--cds-text-primary` tokens (`carbon-design-system`).
