# States and dates on Nodes

Status: ready-for-agent
Depends on: 02, 03

## What

`TODO` / `DONE` inline on a heading, one-key cycling, and a single `deadline` date per Node, entered as text and parsed to ISO.

## Why

Task state as plain text on a Node is the gap nobody in the Markdown world fills well ([02 §5, Gap 3](../../../research/02-modern-tools-features.md)). One date, not two, keeps the first cut to one question per task.

## Acceptance

- `Ctrl+Enter` cycles none → `TODO` → `DONE` → none, as a single undo step, without moving the caret.
- State is written inline on the heading line and is visible when the file is opened in any editor.
- Setting a deadline accepts `2026-12-01`, `dec 1`, `tomorrow` and `next friday`, and writes ISO to `deadline::`. Relative phrases resolve against the local date at the moment of commit; `tomorrow` is the next local calendar day.
- The deadline is stored under the heading in a `key:: value` line; no other property is written by this ticket.
- A `DONE` node keeps its deadline; nothing is deleted on completion.
- Nodes with an unparseable `deadline` value are surfaced in the agenda as needing a fix, not silently skipped.
- Every one of these actions is in the reveal line with its key.
