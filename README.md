# orgx

A personal place for writing thoughts down as outlines, where a thought can later become a task without changing what it is.

You open a **Workspace** folder, land in today's **Daily Document**, and write. Plain Markdown files are the only source of truth: nothing is stored in a database, and the files stay readable in any editor.

## Status

Early. The app shell, workspace and Markdown model have landed; the outline editor and the rest of the first cut are tracked as tickets under [`specs/first-cut/`](specs/first-cut/spec.md).

## Stack

Electron shell, TypeScript renderer with no UI framework, Markdown parsed into **Nodes** with a hand-written parser. The reasoning is recorded rather than assumed:

- [`docs/adr/0001-plain-files-as-source-of-truth.md`](docs/adr/0001-plain-files-as-source-of-truth.md)
- [`docs/adr/0002-web-ui-in-an-electron-shell.md`](docs/adr/0002-web-ui-in-an-electron-shell.md)
- [`docs/adr/0004-electron-vite-and-a-framework-free-renderer.md`](docs/adr/0004-electron-vite-and-a-framework-free-renderer.md)

[`GLOSSARY.md`](GLOSSARY.md) fixes the vocabulary — Document, Node, State, Daily Document — so the code, the tickets and the UI use the same words.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Electron window with renderer hot reload |
| `npm run typecheck` | All three tsconfigs: node, web, e2e |
| `npm test` | Unit tests (vitest), pinned to a UTC+14 timezone |
| `npm run test:e2e` | Builds, then drives the real app headless (Playwright) |
| `npm run check:startup` | Asserts the launch budget; opens real windows |
| `npm run verify` | typecheck, unit, build + e2e. No windows |
| `npm run verify:full` | The above plus `check:startup` |

## Layout

```
src/main/      Electron main process: workspace, session, startup
src/preload/   The bridge between main and renderer
src/renderer/  UI, no framework
src/shared/    Code both sides import: the Markdown model, the API contract
test/unit/     vitest
test/e2e/      Playwright against the built app
docs/adr/      Decisions that outlive the work
docs/agents/   How agents track issues and triage them
specs/         Spec and tickets for the work in progress
research/      Background notes, local-only and gitignored
.agents/       Skills for coding agents
```

`specs/` is tracked because worktrees need it. `research/` is not: it records what was true on the day it was written, and each ticket states the claim it relies on. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

## Working with agents

[`AGENTS.md`](AGENTS.md) is the entry point: commands, the skill map, and how work moves from a spec to tickets to code.
