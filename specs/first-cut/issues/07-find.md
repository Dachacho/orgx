# Find: search, recents, switcher

Status: ready-for-agent
Depends on: 02

## What

Full-text search across the workspace, a recents list, and a fuzzy document switcher, each jumping to the node.

## Why

The journal swamp is a retrieval failure, not an organisation failure ([08 §3.3](../../../research/08-return-loop.md)). Retrieval is the load-bearing feature of the whole product.

## Acceptance

- `Ctrl/Cmd+F` searches titles, headings and body text; results show Document, heading path and the matching line in context.
- Enter jumps to the node with the caret on it; `Esc` returns to the previous position.
- Results appear in under 100 ms p95 on a 10,000-document fixture.
- `Ctrl/Cmd+K` fuzzy-matches Document titles and Node headings, ranked, and jumps on Enter.
- The recents list shows the last ten Documents touched, newest first, and excludes the current one.
- The index is disposable: deleting it loses nothing and the app rebuilds it incrementally from file mtimes.
- No index write runs on the UI thread; a full rebuild leaves keystroke p95 under 100 ms.
- A document that fails to parse is searchable by filename and reported, not dropped silently.
