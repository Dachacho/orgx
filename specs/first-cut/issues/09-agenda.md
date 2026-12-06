# Agenda

Status: ready-for-agent
Depends on: 07, 08

## What

One keyboard-driven list of every dated or TODO Node in the workspace, grouped into Overdue, Today, Next 7 days, Undated.

## Why

"A date you can set but never see is write-only." This is the reason the task model exists ([01 §5](../../../research/01-org-mode-features.md)). Every modern tool is weak here ([02 §4](../../../research/02-modern-tools-features.md)).

## Acceptance

- `Ctrl/Cmd+Shift+A` opens the agenda from anywhere within 100 ms.
- Four sections in fixed order; each row shows state, deadline, title and Document title.
- `DONE` nodes are excluded. Nodes without a deadline but with `TODO` appear under Undated.
- Enter jumps to the Node in its Document with the caret on it; `Esc` returns to the agenda.
- `Up`/`Down` move the selection between rows; `Home`/`End` jump to the first and last.
- Overdue items are distinguished by more than colour.
- Empty sections are hidden, not rendered as empty headings.
- The agenda is computed from files on open; it has no stored state.
