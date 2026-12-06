# Outline editor: rendering, folding, reveal line

Status: ready-for-agent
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
