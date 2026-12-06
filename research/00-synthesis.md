# Feature menu

Synthesis of `01`–`04`. `05` (desktop shells) is still running and only affects the surface and language, not the features below. Nothing here is decided — rows are for you to strike, promote or demote.

## Five findings that outrank any individual feature

1. **Org's text is portable; everything computed is not.** Cookies, `#+RESULTS`, table formulas, clock sums, habit graphs and agendas are Emacs-side recomputations that go stale the moment the file is edited elsewhere ([01 §1](01-org-mode-features.md)). Consequence: every view orgx shows must be rebuildable from the files alone, with no hidden state. This is ADR 0001 applied to behaviour, not just storage.
2. **First-run friction filters who starts; trust decides who stays.** Abandonment across five tools is dominated by sync failures, performance, silent data loss and project silence — not by one question too many ([03](03-first-run-and-abandonment.md)).
3. **Tasks with dates plus an agenda is the weakest column in the entire market.** Only Org, NotePlan, Octarine, Amplenote and Workflowy qualify; every other tool is checkboxes plus plugins ([02 §4](02-modern-tools-features.md)).
4. **In a terminal, the editor is the hard part.** Three of the five hardest TUI problems are text editing; accessibility is the sixth and has no library ([04 §D](04-tui-prior-art.md)).
5. **`Node = heading + body` is itself the differentiator.** Outliners are fast to capture but hostile to prose; prose tools are good at prose but weak at structure. Nobody ships the middle with tasks and an agenda attached ([02 §5, Gap 6](02-modern-tools-features.md)).

## Principles that follow

- **Nothing hidden on disk.** If the index disappears, the app still opens everything. A symptom of this rule: no feature may require a cache to be correct.
- **One visible layer of disclosure, never two.** NN/g: beyond two levels usability drops. Microsoft: don't hide commonly used items ([03 §C](03-first-run-and-abandonment.md)).
- **The palette is a speed layer, not an onboarding layer.** Rated "weak to medium" discoverability; treat it as an accelerator ([03 §C.2](03-first-run-and-abandonment.md)).
- **The tutorial is content in the user's own workspace**, editable and linkable — the pattern Emacs, Logseq, Notion and Bear arrived at independently ([03 §C.3](03-first-run-and-abandonment.md)).
- **Dates are two questions, not one**: when I intend to work on it, and when it must be done.

## The menu

Horizons, not versions: `now` = the first usable cut. `next` = earns its place after living in it. `later` = real but not soon. `never` = deliberately excluded, and the exclusion is the feature.

### Structure and editing

| Feature | Source | Why it earns a place | Call |
|---|---|---|---|
| Heading tree, unlimited-ish depth | Org | the model | **now** |
| TAB fold cycle: folded → children → subtree | Org | one key, no modal state, teaches the tree | **now** |
| Promote / demote / move subtree | Org | structure is the point | **now** |
| Narrow to subtree | Org | work on one branch without a new file | next |
| Sparse tree (filter in place, keep ancestors) | Org | the answer to "where is it" inside a document | next |
| Node body as plain Markdown | 02, 03 | prose must not fight the outline | **now** |
| Tables, code blocks, checkboxes in body | 02 | expected by anyone from Markdown | next |
| Statistics cookies `[/]` with roll-up | Org | cheap, satisfying, no new concept | next |
| Body-level checkboxes with tri-state | Org | the small-task escape hatch | next |

### Tasks and dates

| Feature | Source | Why | Call |
|---|---|---|---|
| State keyword on the heading line | Org, Logseq OG | text survives any editor | **now** |
| Fast state cycling from the keyboard | Org | the one task action done 50× a day | **now** |
| Per-file keyword sets | Org | a project defines its own workflow without app config | next |
| `scheduled` vs `deadline` as distinct dates | Org | collapsed by everyone else; the actual planning idea | **now** one of them, `next` both |
| Repeaters with all three semantics (`+`, `++`, `.+`) | Org | "job never done" is fixable only with explicit semantics | next |
| `closed:` timestamp on done, removed on reopen | Org | history without a log format | next |
| State-change log | Org | audit trail; needs a Markdown convention | later |
| Priorities A/B/C | Org | one character; but nothing reads it yet | later |
| `ORDERED` / blocked-by | Org | sequence without a dependency editor | later |
| Clocking, effort, habits | Org | the classic over-build; nearly nobody uses them | **never** |

### Agenda

| Feature | Source | Why | Call |
|---|---|---|---|
| One agenda buffer: due, overdue, undated | Org, Workflowy | the reason dates exist | **now** |
| Jump from agenda to the node | Org | a list you cannot act on is a report | **now** |
| Restrict agenda to current subtree/file | Org | scope without configuration | next |
| Filter string (`+work-overdue`) | Org | compact, composable, no query builder | later |
| Bulk edit from agenda (state, date) | Org | the moment a list becomes a tool | later |
| Saved views / query language | Logseq, Obsidian | everyone who added this made users learn a language | **never** |

### Linking and rediscovery

| Feature | Source | Why | Call |
|---|---|---|---|
| Stable node ids in the file | Logseq, org-roam | links that survive renaming and moving | **now** (format) |
| `[[` autocomplete link creation | Logseq, Obsidian | the single best thing about modern linking UX | next |
| Backlinks with surrounding context | Logseq, Amplenote | a list of file names is useless; a sentence is not | next |
| Transclusion / embed the referenced node | Logseq, Amplenote | reference without duplication | later |
| Mirrors: one node in two places, edited once | Workflowy, Trilium | "this task belongs to two projects" | later |
| Full-text search, instant | Obsidian | the load-bearing rediscovery tool | **now** |
| Recent list | Obsidian | cheap, honest | **now** |
| Resurface on demand: on this day, or random | 03, 06 | serendipity without a feed | next |
| Graph view | Roam | screenshotted, unused | **never** |
| Unlinked mentions | Obsidian | tempting, noisy | later |

### Capture and organisation

| Feature | Source | Why | Call |
|---|---|---|---|
| Single capture flow from anywhere | Org | the thought arrives before the filing decision | **now** |
| Capture remembers where you were (`%a`) | Org | provenance makes refiling safe | next |
| Refile with outline-path completion | Org | move a node without opening the target | next |
| Archive by convention | Org | keeps documents readable as they age | next |
| Tags, optional and inheritable | Org | never mandatory; useful for filtering | next |
| Folders | everyone | optional containment, not required structure | **never** as a requirement |

### Onboarding and discovery

| Feature | Source | Why | Call |
|---|---|---|---|
| First run: pick a folder, land in today's Document with a live cursor | Logseq | zero naming decisions before typing | **now** |
| Welcome tutorial as real, editable content in the workspace | Logseq, Notion, Bear | teaching inside the artefact | **now** |
| Visible reveal affordance (menu line, which-key on pause) | Emacs 30, NN/g | the only disclosure model the evidence supports | **now** |
| Contextual hint the first time a feature becomes applicable | 03 | just-in-time teaching beats front-loaded | next |
| Sandbox workspace | Obsidian | experiments cannot damage real notes | later |
| Release notes as prose in-app | Obsidian | existing users keep learning | later |
| Setup interview / personalisation questions | Notion | 14 screens; the anti-pattern | **never** |

### Deliberately excluded

Sync service, mobile app, accounts, plugins, AI features, calendars (two-way), iCalendar *export* maybe later, custom agenda commands, table formulas, Babel/executable code blocks, publishing backends, column view, habits, clocking.

## The first cut

One sentence: **open a folder, land in today's document, write a tree, mark things TODO with a date, and find anything again.**

= tree editing with fold/promote/demote · atomic autosave · heading-line states with fast cycling · one date field · full-text search · recent · one agenda screen with jump-to-node · first-run tutorial as content · the visible reveal line · mouse as a parallel path to every key action.

Not yet, despite being settled: links and backlinks (the format carries ids from day one, the UI comes later), repeaters, refile, archive, resurface, per-file keyword sets, the second date. No Org importer is needed — there is no archive to bring.

## Surface and stack

Equal-weight scores from [05 §7](05-desktop-shells-and-stacks.md) — judgements from evidence, not measurements: Electron 37, local server 37, native 36, Tauri 35, Wails 34, Avalonia 29, Flutter 28. The scores are close because three properties decide it and most of the rest is second-order:

1. **Who owns the text engine.** Web stacks rent a mature one (CodeMirror 6, ProseMirror, Lexical). Native macOS gives you `NSTextView` free; native Windows is fine to ~1 MB. Flutter and free Avalonia give you nothing — you build one.
2. **One rendering engine or three.** Electron bundles Chromium: one bug surface, 60–90 MB floor on macOS and 200–350 MB on Windows. Tauri/Wails rent WebKitGTK, WebView2 and WKWebView: 3–11 MB on disk but three sets of IME, spellcheck and accessibility bugs.
3. **One codebase or two.** Native wins text and integration, costs a second codebase. Local-server wins distribution, costs a server lifecycle and native menus.

Two beliefs the evidence kills: Tauri's runtime memory is only ~1.0–1.4× lighter than Electron (the 60–120× win is disk, not RAM), and Electron's slowness reputation is app-level work — full-vault scans, plugin indexing, graph renders — not Chromium. No webview stack is "instant"; only native is.

The concrete risks, ranked: Linux WebKitGTK IME is a ship blocker for CJK and Vietnamese under Tauri; Linux GPU/driver rendering needs env-var workarounds; Windows offline install balloons from 3 MB to 127–180 MB without WebView2.

**Decided:** a web UI in TypeScript, **Electron** as the shell, **CodeMirror 6** as the editor engine. Electron for one engine, one bug surface, the documented packaging path, and Chromium's better Linux text stack. The escape hatch is real: the UI is the same web app under Tauri or a local server, so swapping shells is contained — unlike swapping a terminal UI for a windowed one.

The only alternatives worth naming: **Tauri** (smaller disk, three engines, Linux IME risk), **local server + browser** (no packaging, no app feel), **native SwiftUI** (best text on macOS, a second codebase for Windows). None beats Chromium-plus-one-engine for a cross-platform text app built by one person.

## Still undecided

- The core loop: what the minute-to-minute experience feels like, and what "saved" means. Research running.
- The second date (`scheduled` vs `deadline`) lands in the first cut or the one after.
- Everything in `later` stays unscheduled on purpose.

## Sources

- `01-org-mode-features.md` — Org manual, 17 areas, ceremony cost and plain-text survival per feature.
- `02-modern-tools-features.md` — 24 tools, cross-tool matrix, six gaps, with "what is not a gap".
- `03-first-run-and-abandonment.md` — first-run sequences, abandonment corpus, progressive-disclosure evidence.
- `04-tui-prior-art.md` — 20 terminal tools, terminal constraints, framework comparison, five hardest problems.
- `05-desktop-shells-and-stacks.md` — pending.
