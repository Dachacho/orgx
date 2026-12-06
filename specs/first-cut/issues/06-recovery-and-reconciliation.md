# Recovery, history, and startup reconciliation

Status: ready-for-agent
Depends on: 05

## What

A recovery copy outside the workspace, tiered local history, a guard against overwriting external edits, and a startup pass that reconciles temp files and broken documents.

## Why

"Crashed and everything is gone" and "I don't know which version is real" are the two feelings that end a notes app. Both are covered by [07](../../../research/07-save-and-trust.md) guarantees G3, G5 and G8.

## Acceptance

- History lives outside the workspace, with tiered retention (last 50 versions per document, plus daily snapshots for 30 days) and a 1 GB cap, configurable, oldest evicted first.
- Deleting a Document from the workspace and restoring it from history takes at most two actions.
- Corrupting a live file and restoring the previous version takes at most two actions.
- On read, the app records mtime, size and content hash. Before writing, it compares. A mismatch stops the write, keeps the user's buffer, and shows a side-by-side difference with "keep mine", "keep theirs", and "save both".
- On launch, orphan temp files older than an hour are removed, the recovery journal is replayed, and every Document modified since last launch is parsed. Unparseable documents are reported in one list, not skipped.
- A file containing Git merge markers (`<<<<<<<`, `=======`, `>>>>>>>`) opens byte-identically and is reported as conflicting. orgx never resolves, strips or rewrites them.
- Deleting the index cache has no effect on any of the above.
