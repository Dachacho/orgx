# The shell is Electron built by electron-vite, with a framework-free renderer

The app is TypeScript end to end. `electron-vite` bundles the main and preload processes and runs the renderer dev server, so one `npm run dev` gives a real Electron window with renderer hot reload. The renderer is plain DOM with no UI framework: ticket 03's outline editor is a custom editing surface, and a framework would add a re-render layer between the keystroke and the paint without owning anything the editor does not already own. The remembered Workspace lives in `app.getPath('userData')/config.json`, never inside the Workspace itself.

## Considered Options

- **Electron Forge or a hand-rolled Vite + Electron script.** Forge brings packaging we do not need until ticket 14, and a hand-rolled script re-implements electron-vite's dev orchestration, preload rebuilds and restart-on-main-change.
- **React, Svelte or Solid in the renderer.** Nothing in the first cut is a component tree. Ticket 03's budget is keystroke-to-paint p95 under 100 ms; a framework's diffing sits directly on that path.
- **A plain `textarea` as the permanent editor.** Cheapest shell, but it cannot express per-Node structure, folding or a caret that moves between Nodes.
- **Vitest only, no Electron-level test.** The acceptance criteria that matter here — a native picker, a caret that is live, a file that appears on the first keystroke but not on launch — are only observable with the real app running.

## Consequences

- Ticket 01 ships a plain `textarea` as a placeholder editing surface. Ticket 03 replaces it and owns the editor engine; ADR 0002's CodeMirror 6 commitment still stands for that ticket.
- `npm run dev`, `build` and `start` go through `scripts/cli.mjs` because it deletes `ELECTRON_RUN_AS_NODE` from the environment. Some shells export it, which turns Electron into plain Node and rejects the flags the dev server passes.
- Launch budgets are asserted by `scripts/check-startup.mjs`, which launches the built app with no debugger attached. Playwright's Electron driver attaches an inspector and adds roughly 240 ms to startup, so measuring the budget there would be measuring the harness.
- The E2E suite stubs the picker's *return value* (`ORGX_WORKSPACE_DIR`) and records that it was asked, because a native dialog cannot be driven from Playwright. The dialog itself is a manual check; the suite proves the app asks once, at the right moment, and does nothing else.
- The renderer owns no styling framework and no CSS toolchain beyond one stylesheet. If ticket 03 or 12 finds that insufficient, that is a new decision, not an extension of this one.
