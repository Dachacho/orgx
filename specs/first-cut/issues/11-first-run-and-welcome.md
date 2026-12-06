# First run and welcome document

Status: ready-for-agent
Depends on: 01, 03

## What

A first run with exactly one decision, and a `welcome.md` that is real, editable content inside the user's own workspace.

## Why

Friction decides who starts; trust decides who stays ([03](../../../research/03-first-run-and-abandonment.md)). A tutorial that is content the user can edit, rather than a modal, is the pattern four unrelated tools converged on.

## Acceptance

- First run is defined by ticket 01; this ticket adds only `welcome.md`.
- `welcome.md` is created in the workspace on first run, is listed in recents, and contains five Nodes: one heading with two children, one `TODO` with a `deadline::`, and one body line explaining capture.
- `welcome.md` is never opened automatically and never shown as a modal.
- Deleting `welcome.md` is permanent; it is not recreated on next launch.
- The reveal line is present from the first second.
- A returning user with no `welcome.md` sees no change in behaviour.
- The app works from an empty folder with zero documents.
