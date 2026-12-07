# Structural operations and undo

Status: done
Depends on: 03

## What

Alt+Enter makes a sibling, Tab/Shift-Tab demote/promote, and undo/redo works across all of it and survives an app restart. Reordering a Node is by drag only in this cut; its keyboard command is deferred.

## Why

Hierarchy is the thing being edited. If structural edits feel unreliable, the app is a text box with decorations.

## Acceptance

- `Alt+Enter` on a heading creates a sibling heading of the same level directly beneath; a caret inside a body with `Enter` splits the body at the caret, per ordinary editor behaviour.
- `Enter` at the end of a body continues the body; `Alt+Enter` creates a new sibling Node.
- `Tab` demotes the Node under its previous sibling; `Shift+Tab` promotes it. Both operate on the whole subtree.
- Demoting the first child of a parent is a no-op with a one-line explanation in the reveal line, never a silent failure.
- Every structural operation is a single undo step, including its property lines and body.
- Undo history survives quit and relaunch for the documents touched in that session, and is cleared deliberately, never by accident.
- Structural operations on a folded subtree keep it folded.

## Comments

**Done** — `src/renderer/src/structure.ts` holds the pure structural operations,
`editor.ts` binds them to the editor and restores folds, and undo persistence
lives in `undo-snapshot.ts`, `undo-store.ts` and `undo-persistence.ts` with
ADR 0005. The reveal line lists the actions this ticket adds, and a no-op puts
its one-line reason there.

Evidence, criterion by criterion:

- `Alt+Enter` on a heading, `Enter` inside a body, and `Enter` at the end of
  a body — `test/unit/structure.test.ts` covers the pure edit and caret for a
  heading with a subtree, the end of a body and the middle of a body; the
  matching E2E tests assert the file. A new heading is inserted after the whole
  subtree, so a heading's body and children stay its own. `Enter` is a plain
  newline everywhere, so prose and multi-line bodies type naturally and the E2E
  typing helper uses it.
- `Tab` / `Shift+Tab` — the unit tests demote every heading in a subtree and
  promote a middle child to after the parent's whole subtree, so the siblings it
  sat among stay with the parent. Promotion shifts by the actual gap to the
  parent, so a hand-written `#` / `###` outline still reaches the parent's level
  instead of stopping one short. The E2E test does both on one Node.
- `Alt+Up` / `Alt+Down` — deferred after review. Both keys are consumed with
  a one-line "Keyboard reorder is not in this cut yet" in the reveal line, so
  they cannot fall through to CodeMirror's line move, which would break lists,
  fences and property lines. Reordering stays a drag action (ticket 12).
- demoting the first child — a unit test asserts the no-op and the message; the
  E2E test presses `Tab` on `## Child` and finds "first among its siblings" in
  `#reveal`, with the commands still visible. The explanation stays until the
  next structural command or a change of focus, so it cannot disappear before
  it is read. Demoting past six levels is also a no-op with its own line.
- a single undo step — every operation is one transaction with all of its
  changes, annotated `isolateHistory.of('full')` so two quick operations cannot
  merge. One E2E test demotes a Node with `id::`, `deadline::` and a body, then
  undoes once and checks every byte; another performs two demotions and proves
  the first undo reverses only the second.
- surviving quit and relaunch — the editor's serialized history is saved per
  Document in `userData/undo`, keyed by the Document's absolute path, which the
  IPC call now carries explicitly (ADR 0005). The snapshot is taken when the
  throttled write is due, not on every keystroke, so the paint budget does not
  pay for the history. The E2E test demotes, closes the app, reopens it, undoes
  the previous session's edit and redoes it. A snapshot is restored only when
  its buffer is byte-identical to the file; a mismatch is ignored rather than
  applied to different bytes. On relaunch the restored caret is kept, rather
  than being reset to the end of the buffer. Nothing clears history on save,
  fold, focus or quit; the only removal is the 100-document retention sweep at
  startup.
- folded subtrees — the E2E test folds a Node with a body and child, promotes it
  past a sibling, and asserts the marker is still folded and the hidden lines
  still hidden. Promotion replaces the bytes around a fold, so `editor.ts`
  records the folded Nodes, uses the operation's Node order to find the same
  Node afterwards, and re-applies the fold. Level-only edits map through
  CodeMirror as before.

The reveal line keeps `Fold` and `Unfold` and gains `New sibling`, `Demote`,
`Promote`, `Undo` and `Redo`; ticket 03's E2E test no longer asserts that `Undo`
is absent.

