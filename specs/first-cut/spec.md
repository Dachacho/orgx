# orgx — the first cut

The smallest version that is actually usable every day: open a folder, land in today's document, write a tree, mark things TODO with a date, and find anything again.

It is a tool that should be worth opening on a boring Tuesday. Format decisions live in [ADR 0001–0003](../../docs/adr/); the work lives in [`issues/`](./issues).

## The loop

1. Open the app. It reopens your workspace and today's Daily Document, caret live.
2. Type. No title, no save, no naming decision.
3. Occasionally, mark a node `TODO` and give it a date.
4. Later, find it again by search, by recents, or by the Agenda.

## Non-goals

Links and backlinks, repeaters, refile, archive, resurface, per-file keyword sets, the second date (`scheduled`), tags, folders-as-structure, sync, mobile, Windows and Linux builds, accounts, plugins, AI, graph view, calendar integration, import from anything, export to anything, and screen-reader support (semantic elements are used throughout; nothing gates on assistive technology).

Syncing the workspace with Git, Syncthing, Dropbox or iCloud is neither supported nor prevented. It is the user's file, and they may point any client at it.

The file format carries ids and properties from day one so the next horizon does not require a migration. The UI does not expose them yet.

## Data contract

- A **Workspace** is a folder chosen once. Documents are `.md` files anywhere inside it.
- A **Document** is one `.md` file. Its **title is its filename**, and nothing inside the file repeats it. The title is edited as the first line of the document and commits on blur or Enter, renaming the file once rather than per keystroke.
- The **Daily Document** for a day is the file `YYYY-MM-DD.md` at the workspace root, created on first write. Its title is its date and is not editable.
- A **Node** is an ATX heading (`#` to `######`) plus the body beneath it, up to the next heading of the same or higher level.
- **State** is inline on the heading line: `## TODO Renew the domain`. States are `TODO`, `DONE`, and no state. Nothing else in this cut.
- **Properties** are `key:: value` lines immediately after the heading, before any body text. Recognised keys: `id`, `deadline`, `repeat`, `closed`. Unknown keys are preserved verbatim and never rewritten.
- `deadline` is an ISO date: `deadline:: 2026-12-01`.
- `id` is a short opaque token, unique within the workspace, generated the first time a node needs one. This cut generates none; it preserves any it finds.
- Round-trip invariant: parsing and re-serialising a document that the app has not edited must produce byte-identical output. Constructs the parser does not understand are carried through untouched, not normalised, not reflowed.
- Markdown beyond the subset is body text, not structure. Tables, code fences, lists and checkboxes inside a body render as text and are never interpreted as Nodes.

## Experience

### First run

No setup interview. One decision: pick a folder (native dialog). Then today's Document, empty, caret already in it. The reveal line is visible. A `welcome.md` Document exists in the workspace and is listed in recents, not pushed in front of the cursor.

Returning: reopen the last workspace, open today's Document, caret live. If the app was closed mid-edit, the recovery copy is offered before anything else is shown.

### New document

`Ctrl/Cmd+Shift+N` creates a document with its title line focused and empty. Whatever is typed there becomes the filename on commit, so the file is created once rather than renamed per keystroke. There is no dialog and no separate name field. Leaving the title empty produces `Untitled.md`. Renaming onto an existing filename is refused with a message and the old name kept. The Daily Document cannot be renamed.

### One document at a time

There are no tabs and no split panes. Opening a Document from the agenda, search or switcher pushes the current position onto a back stack; `Esc` or the back action returns to it, including scroll position and caret.

### Midnight

"Today" is resolved when the app opens and each time capture is used. A document open in the buffer is never swapped at midnight. If the day changes while the app is open, the reveal line offers "open today's document" once; it is an offer, not an action.

### The reveal line

One dimmed line at the bottom of the window, always present, listing the actions available right now with their keys. It is the only disclosure mechanism: nothing is hidden behind a shortcut you must already know, and nothing is pushed at you unprompted.

### Capture

`Ctrl/Cmd+N` opens a single-line overlay from anywhere. Enter appends one Node to the end of today's Document and returns to where you were. If the text contains a date phrase the user typed explicitly, that becomes `deadline`. Capture asks for one line of text and, when the text implies a date, nothing else.

### Find

Three routes, one screen each:

- **Search** (`Ctrl/Cmd+F`): full text across the workspace. Results show the Document, the heading path, and the matching line in context. Enter jumps to the node with the caret on it.
- **Recents**: the last ten Documents touched, newest first, excluding the current one.
- **Switcher** (`Ctrl/Cmd+K`): fuzzy match on Document titles and Node headings.

### Agenda

`Ctrl/Cmd+Shift+A`: one list, four sections — Overdue, Today, Next 7 days, Undated `TODO` — each row showing state, deadline, title and Document. Enter jumps to the node. No filters, no saved views, no query language.

## Feel budgets

These are acceptance criteria, measured, not aspirations.

| Thing | Budget | How it is checked |
|---|---|---|
| Keystroke to paint | p95 < 100 ms, p95 app work < 50 ms | instrumentation in the renderer, recorded in CI |
| Fold / unfold | one frame, no animation | manual, no height transition in the code |
| Search | p95 < 100 ms over 10,000 Documents | synthetic workspace fixture |
| Window visible → caret live | visible < 500 ms, editable < 1 s warm | startup log timestamps |
| Typography | 55–80 characters, 16 px, 1.5 line-height | one config, asserted in a test |
| Motion | none except where it explains a state change; honour `prefers-reduced-motion` | review |
| Sound | none | none |

The target is **uninterrupted**, not fun. The worst keystroke, the worst scroll, and an honest saved state are the whole of "feel".

## Save guarantees

The screen and the disk must never disagree. Eight promises, each owned by the ticket that implements it:

1. **No partial file, ever** — ticket 05.
2. **"Saved" means durable** — ticket 05.
3. **At most ~2 seconds of typing can be lost** — ticket 05.
4. **A recovery copy survives crash, restart and workspace deletion** — ticket 06.
5. **Never silently overwrite someone else's bytes** — ticket 06.
6. **"Saved" and "Synced" are different words** — ticket 05.
7. **Startup reconciles** — ticket 06.
8. **A synced folder is allowed, and conflicts are never merged silently** — ticket 06.

The mechanism behind each promise lives in its ticket, not here.

## Keyboard

Plain keys, no modes. Every action has a key; the mouse is a parallel path, never the only path. Reordering is the one deliberate exception in this cut: it is a drag (ticket 12), and its key follows once the drag gesture is settled.

| Key | Action |
|---|---|
| `Enter` | new line inside the current Node's body |
| `Alt+Enter` | new sibling Node beneath the current one |
| `Tab` / `Shift+Tab` | demote / promote the current Node |
| `Alt+Left` / `Alt+Right` | fold / unfold the current subtree; the fold marker is also clickable |
| `Ctrl/Cmd+Enter` | cycle State: none → TODO → DONE → none |
| `Ctrl/Cmd+F` | search |
| `Ctrl/Cmd+K` | document switcher |
| `Ctrl/Cmd+N` | quick capture |
| `Ctrl/Cmd+Shift+N` | new document, title line focused |
| `Ctrl/Cmd+Shift+A` | agenda — not `Ctrl/Cmd+A`, which selects all |
| `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` | undo / redo, surviving a restart for documents touched this session |
| `Esc` | leave the current overlay or mode |

## Mouse

Click places the caret; click a fold marker toggles that subtree; dragging a Node moves it; right-click offers the same actions the keyboard provides, with their keys shown next to them. Nothing is reachable only by hover.

## The bar

A stranger can open the app and produce a paragraph without being told anything. Everything else in this document is a test for that sentence.

## Open questions

- **Undo persistence.** Resolved in [ADR 0005](../../docs/adr/0005-undo-history-in-user-data.md): one snapshot per Document in `userData/undo`, restored only when the file is byte-identical, newest 100 retained.
