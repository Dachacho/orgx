# Performance harness and budgets

Status: ready-for-agent
Depends on: 03

## What

Instrumentation that measures keystroke latency, fold time, search time and startup on fixtures, and fails a build when the budgets regress.

## Why

The feel budgets in the spec are only real if something checks them ([06](../../../research/06-editing-feel.md)). Optimising p95 rather than the median is the whole point.

## Acceptance

- A synthetic workspace fixture generator producing 10,000 Documents, a 10,000-line Document, and a Document with a 5,000-node subtree.
- Keystroke-to-paint is measured in the renderer from `keydown` to the next paint, reported as p50 and p95 over at least 500 keystrokes into a large document.
- App handler time is measured separately from paint.
- Fold time, search time and warm startup are measured on the fixtures.
- Budgets asserted as written in the spec's Feel budgets table; this ticket owns the harness, not the numbers.
- Results are written to a file in CI and compared against the previous run; a >20% regression fails.
- The harness runs headless locally with one command.
