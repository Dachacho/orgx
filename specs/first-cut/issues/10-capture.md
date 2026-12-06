# Quick capture

Status: ready-for-agent
Depends on: 03, 08

## What

A one-line overlay that appends a Node to today's Document from anywhere, and asks for a date only when the text clearly implies one.

## Why

Capture should cost nothing but typing, and the reward is closure — a note plus its next action — not the capture itself ([08 §7](../../../research/08-return-loop.md)). Asking for one field, only when it is implied, is the difference between that and a form.

## Acceptance

- `Ctrl/Cmd+N` opens the overlay from the outline, the agenda, search, and the switcher.
- Enter appends one Node to the end of today's Document, saves, and returns to exactly where the user was, including scroll position.
- `Esc` cancels with nothing written.
- If the typed text contains an explicit date phrase (`dec 1`, `tomorrow`, `next friday`), the Node gets that `deadline`; otherwise no date is written.
- The overlay asks for one line of text and, when the text implies a date, nothing else.
- Capture works when today's Document does not exist yet; it creates it.
- Capture never steals focus from an in-progress edit; it restores caret and selection afterwards.
