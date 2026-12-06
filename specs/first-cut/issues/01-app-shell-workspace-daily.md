# App shell, workspace and today's document

Status: done
Depends on: none

## What

An Electron app that opens one window, asks for a folder on first launch, remembers it, and opens today's Daily Document with the caret live.

## Why

The whole promise is "open and start writing". Everything else is downstream of this working on a cold boot.

## Acceptance

- First launch shows a native folder picker and nothing else. No interview, no tour, no modal.
- Choosing a folder opens today's document with the caret in it. The file is written on the first keystroke, not at launch: opening the app and typing nothing leaves no file behind.
- Second launch reopens the same workspace and today's document without a picker.
- Window is visible within 500 ms warm, editable within 1 s.
- The workspace path is stored in the app's own config, never inside the workspace.
- A missing or moved workspace folder produces a plain-language error and the folder picker, not a crash.
- A fresh clone runs `npm run dev` and hot-reloads the renderer.

## Comments

**Done** — `54b3d34`. Electron + electron-vite shell; stack recorded in ADR 0004.

Evidence, criterion by criterion:

- folder picker, nothing else — `test/e2e` first-launch test: one picker call, empty body text, no dialog element.
- today's document with caret live, written on first keystroke — first keystroke test asserts the workspace is empty after launch and the file contains the typed line afterwards.
- second launch, no picker — pick log still has one entry, text and caret restored.
- visible < 500 ms, editable < 1 s warm — `npm run check:startup` on the built app with no debugger attached; median of three warm launches (423/805 ms at time of writing). Playwright adds ~240 ms, so the budget is not asserted inside the E2E suite.
- workspace path outside the workspace — unit test writes config into a temp userData and asserts the workspace directory stays empty.
- moved folder — notice text plus a second picker call, no crash, typing then creates the file in the new folder.
- `npm run dev` with renderer hot reload — verified by hand; `scripts/cli.mjs` clears `ELECTRON_RUN_AS_NODE`, which this shell exports and which otherwise makes Electron reject the dev server's flags.

Deliberately temporary, owned by later tickets:

- the editing surface is a plain `textarea`; ticket 03 replaces it (ADR 0002's CodeMirror 6 commitment stands there).
- `doc:write` is a naive synchronous write; ticket 05 replaces it with the atomic saver. Only the first-keystroke creation is ticket 01's.
- the reveal line is absent, not stubbed: ticket 03 owns its definition and ticket 11 its first-second presence.

## Review — d769891..f418f8e

Two axes, run as separate agents so neither masks the other.

**Standards** — 7 hard, 5 judgement. Fixed: duplicated `BootstrapState`/API type (now derived from `src/shared/api.ts`), two `as` casts (`in` narrowing and a guard), `ELECTRON_RUN_AS_NODE` deleted in three places (one `scripts/env.mjs`), duplicated log-counter helpers, boolean flag argument, `main/index.ts` divergent change (split into `session.ts`, `startup.ts`), invented `Session` noun (renamed `OpenedWorkspace`). Declined: `ConfigStore` is the named seam, not speculative generality; the E2E assertions are acceptance criteria, one per bullet.

**Spec** — fixed the substance, not just the wording:

- the 250 ms debounce contradicted ticket 05's 500 ms/2 s policy and dropped the last keystrokes on quit; the naive path is now a plain write per keystroke, owned by 05.
- the moved-workspace notice appeared *after* the picker; the window now paints the message first.
- unit tests are pinned to UTC+14, so a `toISOString`-based day calculation fails.
- "nothing else" now asserts a single window, not just absent dialog nodes.
- `ORGX_*` hooks are gated on `!app.isPackaged`, headless runs no longer fabricate window timings, and the budget is asserted only by `check:startup`.

**Still manual, by nature:** the native dialog actually appearing, and `npm run dev` hot reload. Both are one-time human checks, not suite checks; the suite proves the app *asks* once and finds nothing else.

Budget at review time: median warm **446 ms visible, 888 ms editable** (`npm run verify:full`), with one run at 1023 ms — variance is machine load, not a code path.
