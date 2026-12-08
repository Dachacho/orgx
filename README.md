# orgx

A personal place for writing thoughts down as outlines, where a thought can later become a task without changing what it is.

You open a **Workspace** folder, land in today's **Daily Document**, and write. Plain Markdown files are the only source of truth: nothing is stored in a database, and the files stay readable in any editor.

## Status

The first cut is in. Open a Workspace and you land in today's **Daily Document**: an outline editor over plain Markdown, with **Tasks** and deadlines, `[[Links]]` and backlinks, the `⌘K` switcher and `⌘F` search, the `⌘⇧A` **Agenda**, `⌘N` **Quick Capture**, and restart-surviving undo. A brand-new Workspace also gets an editable `welcome.md` tour; it is a normal Document, and deleting it is final.

The macOS app is unsigned for now: `npm run package` produces a runnable local `.app`. Signing, notarisation, Windows/Linux builds, sync and plugins are out of scope for this cut.

## Stack

Electron shell, TypeScript renderer with no UI framework, Markdown parsed into **Nodes** with a hand-written parser. The reasoning is recorded rather than assumed — start with [`docs/adr/0001-plain-files-as-source-of-truth.md`](docs/adr/0001-plain-files-as-source-of-truth.md) and [`docs/adr/0002-web-ui-in-an-electron-shell.md`](docs/adr/0002-web-ui-in-an-electron-shell.md); the rest are in [`docs/adr/`](docs/adr/).

[`GLOSSARY.md`](GLOSSARY.md) fixes the vocabulary — Document, Node, State, Daily Document — so the code, the tickets and the UI use the same words.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Electron window with renderer hot reload |
| `npm run typecheck` | All three tsconfigs: node, web, e2e |
| `npm test` | Unit tests (vitest), pinned to a UTC+14 timezone |
| `npm run test:e2e` | Builds, then drives the real app headless (Playwright) |
| `npm run check:startup` | Asserts the launch budget; opens real windows |
| `npm run package` | Builds an unsigned, runnable macOS `orgx.app` into `dist/` |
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
research/      Background notes, local-only and gitignored
.agents/       Skills for coding agents
```

Issues and specs live on GitHub Issues, and [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md) says how to work them with `gh`. `research/` stays local-only and gitignored: it records what was true on the day it was written, so each issue states the claim it relies on inline.

## Your files, and orgx's files

Everything you write is a `.md` **Document** in the **Workspace** you picked. orgx never writes hidden files, a database, or app state into that folder: copy the folder and you have taken your writing with you.

orgx keeps only its own state outside the Workspace, under macOS's application-support directory:

| Path | What it holds |
| --- | --- |
| `~/Library/Application Support/orgx/config.json` | The remembered Workspace, and which Workspaces have already been welcomed |
| `~/Library/Application Support/orgx/navigation.json` | Sidebar state and the recent Documents list |
| `~/Library/Application Support/orgx/undo/` | Restart-surviving undo snapshots, one per Document |
| `~/Library/Application Support/orgx/index.json` | The disposable search index, rebuilt from your Markdown |

Deleting any of those loses convenience, never writing. The Workspace is the source of truth.

## Packaging for macOS

```sh
npm run package
```

This builds the app and produces an unsigned, runnable bundle at `dist/mac*/orgx.app` (the exact folder is `mac-arm64` on Apple silicon and `mac` on Intel). Open it with `open dist/mac*/orgx.app`, or copy it into `/Applications`.

- The bundle targets macOS only; no Windows or Linux targets are configured.
- Production source maps are disabled in `electron.vite.config.ts`, and the packaging file list excludes `*.map`.
- The version comes from `package.json` and nowhere else.

To make it distributable beyond your own Mac, two steps remain:

1. **Signing identity.** Add a `Developer ID Application` certificate from your Apple Developer account to the login keychain, then replace `"identity": null` under `build.mac` in `package.json` with that identity (or let electron-builder discover it). The app is otherwise still unsigned.
2. **Notarisation.** Submit the signed build to Apple's notary service — `xcrun notarytool submit` with an Apple ID app-specific password or an App Store Connect API key — and staple the ticket to the `.app`/`.dmg`. Without this, macOS warns anyone who downloads the app.

## Uninstalling

1. Quit orgx.
2. Drag `orgx.app` from `/Applications` to the Trash.
3. Optionally delete `~/Library/Application Support/orgx/` to remove the remembered Workspace, recents and undo history.

Your Workspace folder is never touched by either step, so your **Documents** stay exactly where they are. To leave cleanly, back up that folder or move it wherever you like.

## Working with agents

[`AGENTS.md`](AGENTS.md) is the entry point: commands, the skill map, and how work moves from a spec to tickets to code.
