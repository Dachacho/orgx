# Structural operations and undo

Status: ready-for-agent
Depends on: 03

## What

Enter makes a sibling, Tab/Shift-Tab demote/promote, Alt+Up/Down move a Node among siblings, and undo/redo works across all of it and survives an app restart.

## Why

Hierarchy is the thing being edited. If structural edits feel unreliable, the app is a text box with decorations.

## Acceptance

- `Enter` on a heading creates a sibling heading of the same level directly beneath; a caret inside a body splits the body at the caret, per ordinary editor behaviour.
- `Enter` at the end of a body creates a new sibling Node, not a soft line break.
- `Tab` demotes the Node under its previous sibling; `Shift+Tab` promotes it. Both operate on the whole subtree.
- `Alt+Up` / `Alt+Down` reorder among siblings without changing level.
- Demoting the first child of a parent is a no-op with a one-line explanation in the reveal line, never a silent failure.
- Every structural operation is a single undo step, including its property lines and body.
- Undo history survives quit and relaunch for the documents touched in that session, and is cleared deliberately, never by accident.
- Structural operations on a folded subtree keep it folded.
