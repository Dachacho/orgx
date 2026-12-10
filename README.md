# orgx

orgx is a local-first outline and task workbench for macOS. You open a folder as a **Workspace**, land in today's **Daily Document**, and write in plain Markdown. A heading can carry a task state and a deadline without becoming a record in another system.

![Animated demo of orgx: the Stream with today's Daily Document and the Focus rail, Quick Capture, the Agenda, and a Topic Document with Links and Backlinks](docs/media/trailer.gif)

*Today's Stream with the Focus rail, Quick Capture, the Agenda, and a Topic Document. [Full-quality WebM, 11s](docs/media/trailer.webm).*

Everything you write stays in `.md` files in that folder. There is no database, no hidden app state in the Workspace, and no proprietary format. Copy the folder and you have taken your writing with you.

## Status

orgx is an early 0.1 build. It is macOS-only, packaged builds are unsigned, and there is no sync, plugin system, or mobile client yet. The Markdown format is intentionally plain and stable; the app around it is still changing.

## Install (macOS)

Download `orgx-0.1.0-mac-arm64.zip` from [GitHub Releases](https://github.com/Dachacho/orgx/releases/latest), unzip it, and drag `orgx.app` into `/Applications`.

Because the build is unsigned, macOS Gatekeeper will quarantine it on first launch. Clear the quarantine attribute once:

```sh
xattr -cr /Applications/orgx.app
```

On Intel Macs, build locally from source with `npm run package` (see [Quick start](#quick-start)).

## What it does

- **Stream of Daily Documents.** The default view stacks today's Daily Document at the top, followed by recent days, each backed by a plain `YYYY-MM-DD.md` file. Earlier days load a page at a time.
- **Outline editing.** Every heading is a **Node**; its body text, lists, properties, and nested headings belong to it. Reorder, nest, fold, and edit it, with the file on disk staying the plain Markdown you wrote.
- **Tasks and deadlines.** Add `TODO` or `DONE` to a heading and a `deadline:: YYYY-MM-DD` property beneath it. Tasks are still Nodes. A `closed:: YYYY-MM-DD` property settles a finished Task without deleting it.
- **Agenda.** `⌘⇧A` gathers dated Nodes and open Tasks into `OVERDUE`, `TODAY`, `NEXT 7 DAYS`, `LATER`, `UNDATED`, and `NEEDS FIX`, plus a Done view. Deadlines can be rescheduled inline with `D`.
- **Focus rail.** Open Tasks and dated Nodes, a one-line quick-add, and finished Tasks sit beside the editor. Toggle the rail with `⌘\`.
- **Quick Capture.** `⌘N` appends one line to today's Daily Document from inside the app. `⌘⇧Space` opens a floating capture panel from any app, unless another app already owns that shortcut.
- **Node Refile.** `⌘⇧M` moves a Node and its subtree to another Document or heading, or to a newly created Document. The destination is written before anything is removed from the source.
- **Links and Backlinks.** `[[Document]]`, `[[Document#Heading]]`, and `[[id:...]]` links resolve against the Workspace. Each Document shows the Links arriving at it.
- **Switch and search.** `⌘K` switches by Document or Node, and offers create and app actions. `⌘F` searches Document titles, heading paths, and body lines.
- **Inline Markdown and URLs.** Bold, italic, strikethrough, inline code, list markers, and `http(s)` URLs are presented in place while the file keeps its exact Markdown. The caret line shows the source.
- **Subtree reorder and folding.** A Node moves with its whole subtree, and headings fold individually or all at once.
- **Midnight rollover.** Stream and the task views move to the new local day without a restart.
- **Safe Move to Trash.** Topic Documents go to the macOS Trash rather than being unlinked. Daily Documents and paths outside the Workspace are refused.
- **Restart-surviving undo.** Undo history is stored per Document outside the Workspace and restored when the Document reopens.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘N` | Quick Capture into today's Daily Document |
| `⌘⇧Space` | Global Quick Capture from another app |
| `⌘⇧N` | New Document |
| `⌘K` | Switch to a Document or Node |
| `⌘F` | Search the Workspace |
| `⌘⇧A` | Open the Agenda |
| `⌘\` | Toggle the Focus rail |
| `⌘1` or `⌘T` | Go to Stream, at Today |
| `⌘[` or `Esc` | Back |
| `⌘⇧M` | Move the current Node to another Document |
| `⌘D` | Edit the current Node's deadline |
| `⌘↵` | Follow the Link or URL under the caret; otherwise toggle task state |
| `Alt+Enter` | Add a sibling Node |
| `Tab` / `Shift+Tab` | Nest / un-nest the current Node |
| `Alt+↑` / `Alt+↓` | Move the current Node and its subtree |
| `Alt+←` / `Alt+→` | Fold / unfold the current Node |
| `⌘⌥←` / `⌘⌥→` | Fold / unfold every Node |
| `Enter` | Continue the current list |

In the Agenda: `↑` / `↓` move, `↵` opens, `⌘↵` toggles task state, `D` or `⌘D` changes the deadline, `C` closes a Done Task, and `Esc` goes back.

![orgx Agenda](docs/media/agenda.png)

*More: [Links and Backlinks](docs/media/switcher.png).*

## Quick start

Requires Node.js 22.12 or newer and npm.

```sh
npm install
npm run dev
```

On first launch, choose or create a folder to use as the Workspace. A brand-new Workspace receives a normal `welcome.md` Document; it is editable like any other file, and deleting it is final.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Electron window with renderer hot reload |
| `npm run build` | Bundle the main process, preload, and renderer into `out/` |
| `npm start` | Preview the built app |
| `npm run typecheck` | All three tsconfigs: node, web, e2e |
| `npm test` | Unit tests with Vitest, pinned to a UTC+14 timezone |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:e2e` | Build, then drive the real app headless with Playwright |
| `npm run check:startup` | Assert the launch budget; opens real windows |
| `npm run package` | Build an unsigned, runnable macOS `orgx.app` into `dist/` |
| `npm run verify` | Typecheck, unit tests, build, and e2e. No windows |
| `npm run verify:full` | The above plus `check:startup` |

## Your files, and orgx's files

Everything you write is a `.md` **Document** in the **Workspace** you picked. orgx never writes hidden files, a database, or app state into that folder. Copy the folder and you have taken your writing with you.

orgx keeps only its own state outside the Workspace, under macOS's application-support directory:

| Path | What it holds |
| --- | --- |
| `~/Library/Application Support/orgx/config.json` | The remembered Workspace, and which Workspaces have already been welcomed |
| `~/Library/Application Support/orgx/navigation.json` | Sidebar state and the recent Documents list |
| `~/Library/Application Support/orgx/undo/` | Restart-surviving undo snapshots, one per Document |
| `~/Library/Application Support/orgx/index.json` | The disposable search index, rebuilt from your Markdown |

Deleting any of those loses convenience, never writing. The Workspace is the source of truth.

## Layout

```
src/main/      Electron main process: workspace, session, startup, Trash, undo
src/preload/   The bridge between main and renderer
src/renderer/  UI and editor surfaces, no UI framework
src/shared/    Code both sides import: the Markdown model, Tasks, Links, the API contract
test/unit/     Vitest
test/e2e/      Playwright against the built app
scripts/       CLI wrappers and the launch-budget check
docs/adr/      Decisions that outlive the work
docs/design.md Visual and interaction rules
```

## Stack and decisions

Electron shell, TypeScript renderer, CodeMirror for the editing surface, and a hand-written Markdown model. The surrounding UI uses no framework. The reasoning is recorded in [`docs/adr/`](docs/adr/), starting with [`0001-plain-files-as-source-of-truth.md`](docs/adr/0001-plain-files-as-source-of-truth.md) and [`0002-web-ui-in-an-electron-shell.md`](docs/adr/0002-web-ui-in-an-electron-shell.md).

[`GLOSSARY.md`](GLOSSARY.md) fixes the vocabulary — Document, Node, State, Daily Document, Agenda — so the code, the issues, and the UI use the same words.

## Packaging for macOS

```sh
npm run package
```

This builds the app and produces an unsigned, runnable bundle at `dist/mac-arm64/orgx.app` on Apple silicon or `dist/mac/orgx.app` on Intel. Open it with `open dist/mac*/orgx.app`, or copy it into `/Applications`.

- The bundle targets macOS only; no Windows or Linux targets and no disk-image target are configured.
- Production source maps are disabled in `electron.vite.config.ts`, and the packaging file list excludes `*.map`.
- The version comes from `package.json` and nowhere else.

To make it distributable beyond your own Mac, two steps remain:

1. **Signing identity.** Add a `Developer ID Application` certificate from your Apple Developer account to the login keychain, then replace `"identity": null` under `build.mac` in `package.json` with that identity (or let electron-builder discover it). The app is otherwise still unsigned.
2. **Notarisation.** Submit the signed build to Apple's notary service — `xcrun notarytool submit` with an Apple ID app-specific password or an App Store Connect API key — and staple the ticket to the `.app` or `.dmg`. Without this, macOS warns anyone who downloads the app.

## Uninstalling

1. Quit orgx.
2. Drag `orgx.app` from `/Applications` to the Trash.
3. Optionally delete `~/Library/Application Support/orgx/` to remove the remembered Workspace, recents, and undo history.

Your Workspace folder is never touched by either step, so your **Documents** stay exactly where they are. To leave cleanly, back up that folder or move it wherever you like.
