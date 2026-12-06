# Outline editor: rendering, folding, reveal line

Status: done
Depends on: 02

## What

CodeMirror 6 editing a document, with Nodes rendered as an outline: a fold marker per heading, folded subtrees hidden, and a persistent dimmed line at the bottom listing the actions available now and their keys.

## Why

The editor is the product ([ADR 0002](../../../docs/adr/0002-web-ui-in-an-electron-shell.md)), and the reveal line is the only disclosure mechanism the evidence supports ([03 §C](../../../research/03-first-run-and-abandonment.md)).

## Acceptance

- Typing in a heading or a body behaves like a normal text editor; the document is the buffer, not a parsed copy.
- Every heading has a clickable fold marker. Folding hides the subtree; unfolding restores it exactly, including caret position if it was inside.
- Fold and unfold take one frame and use no height animation.
- Fold state is per session and does not modify the file.
- The reveal line shows the key and the action for every command available in the current focus, and updates when focus changes between the outline and an overlay.
- The reveal line is present on first run and never dismissible.
- Every command in the reveal line is reachable by its key.
- Typography: 16 px, 1.5 line-height, 55–80 characters per line.

## Comments

**Done** — `540123f`. CodeMirror 6 replaces the `textarea`. `src/renderer/src/outline.ts`
owns folding, fold markers and heading decoration; `editor.ts` builds the view;
`reveal.ts` owns the line. `src/shared/markdown.ts` gained `outlineHeadings`, which
reports the same structural headings as `parse` with source offsets — there is
still one parser.

Evidence, criterion by criterion:

- normal text editing, buffer not a parsed copy — E2E types a heading and a body and
  asserts the file is byte-equal to what was typed; no path rewrites from the tree.
- a fold marker per heading, subtree hidden, exact restore — E2E counts one marker
  per heading with a subtree, clicks it, asserts the hidden lines are gone and the
  file is untouched, then unfolds. A heading with nothing beneath it has nothing to
  hide and gets no marker: an empty marker would toggle nothing.
- one frame, no height animation — no `transition` or `@keyframes` in `style.css`,
  asserted by `test/unit/typography.test.ts`.
- fold state per session, never in the file — folds live in CodeMirror's `EditorState`;
  E2E asserts the file is unchanged after folding and a relaunch shows everything open.
- the reveal line follows focus — `RevealLine` renders a command set per focus zone
  and switches on `focusin`; `test/unit/reveal.test.ts` drives outline → overlay →
  outline. No overlay ships in this ticket, so `data-reveal-zone` is the seam tickets
  07 and 10 attach to.
- present on first paint, never dismissible — E2E asserts it is visible before a
  keystroke, names Fold and Unfold, and survives `Escape`.
- every command reachable by its key — E2E folds with `Alt+Left`, unfolds with
  `Alt+Right`, and undoes/redoes with `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z`; that is
  every command the line lists.
- typography — one stylesheet config: 16 px, 1.5, `--measure: 68ch`, asserted in
  `test/unit/typography.test.ts`.

Caret restore is explicit: the fold range and the selection inside it are remembered
in a state field, mapped through later edits, and restored on unfold. Ticket 01's E2E
suite now drives `.cm-content` instead of `textarea`. Undo is enabled because a normal
text editor has it; ticket 04 owns history that spans structural operations and
survives a restart.

