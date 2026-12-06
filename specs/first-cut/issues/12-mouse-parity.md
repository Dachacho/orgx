# Mouse parity

Status: ready-for-agent
Depends on: 03

## What

Every action has a visible click path and a key.

## Why

The app is keyboard-first but must not be keyboard-only. Mouse is a parallel path, never the only path — and never a better path.

## Acceptance

- Click places the caret; click on a fold marker toggles that subtree.
- Drag a Node by its heading handle reorders it within the outline; the drop target is visible without hovering for a second.
- Right-click on a Node offers new sibling, state cycle and set deadline, each labelled with its key.
- Right-click in empty space offers document-level actions: switcher, recents, agenda, capture.
- Text selection across Nodes works and is not blocked by the outline rendering.
- Every action available on right-click is also in the reveal line when its context is active.
