# Org mode: manual-derived feature inventory

**Scope.** This is a feature-by-feature inventory of Org mode as documented in the official manual, version 9.8 (`Copyright © 2004–2026`, [manual home](https://orgmode.org/manual/)), read against the Org site, the `ORG-NEWS` changelog, the Compact Guide, and the source of `ox-icalendar.el`, in December 2026. It is written for someone who used Org years ago and needs to decide, feature by feature, what orgx should keep. Each row records what the feature is, the problem it solves, the literal text a user types, how much learning or configuration stands between a new user and first value, and whether the feature is legible in a plain `cat` of the file. Version note: 9.8 is the current stable manual; `ORG-NEWS` already carries a "Version 10.0 (not released yet)" section, so the one 10.0 change I flag below is unreleased and may change. I did not have access to any paywalled or login-gated material; nothing here is behind a paywall.

**How to read the columns.**

| Column | Meaning |
|---|---|
| Ceremony | **low** = type the syntax, works with no config; **medium** = one setting, one in-file keyword, or a 2–3 chord key sequence to learn; **high** = Emacs Lisp config, several interacting options, or an external tool/dependency |
| Plain text | **yes** = a `cat` reader gets the meaning; **partial** = readable but cryptic, noisy, or stale; **no** = meaningless or misleading outside Emacs |
| ↗ | Deep link to the manual page for that exact feature |

A cross-cutting fact that matters for orgx: almost everything *computed* in Org (statistics cookies, table formula results, `#+RESULTS`, clock sums, column view, habit graphs, agenda buffers) is an Emacs-side recomputation over plain text. The text is portable; the invariants are not. Org has no background process, so anything derived can silently go stale when the file is edited elsewhere.

---

## 1. Structure and outlining

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Headlines | One or more `*` at column 0, then a space; star count is depth | Tree of nodes in one flat file | `* Project` / `** TODO Ship it` | low | yes |
| Subtree cycling | One key rotates fold state | Read a long document without scrolling | `TAB` on a headline → FOLDED → CHILDREN → SUBTREE ([↗](https://orgmode.org/manual/Visibility-Cycling.html)) | low | yes (folding is display-only) |
| Global cycling | Whole-buffer overview/contents/show-all | Orient yourself in a large file | `S-TAB`; `S-TAB` with `N` shows to level N | low | yes |
| Initial visibility | Per-file startup fold state | Open a file already usefully folded | `#+STARTUP: overview` (also `content`, `showall`, `show2levels`…`show5levels`, `showeverything`); or `:VISIBILITY: folded` property | low | yes ([↗](https://orgmode.org/manual/Initial-visibility.html)) |
| Catching invisible edits | Refuses/warns on edits inside folded text | Editing what you cannot see | option `org-fold-catch-invisible-edits` | medium | n/a |
| Motion | Headline-relative movement | Navigate an outline without search | `C-c C-n/p` (next/prev), `C-c C-f/b` (same level), `C-c C-u` (up), `C-c C-j` (jump menu) | low | n/a ([↗](https://orgmode.org/manual/Motion.html)) |
| Promote / demote | Change a heading's level | Restructure the tree | `M-LEFT`/`M-RIGHT`; subtree: `M-S-LEFT`/`M-S-RIGHT`; works on an active region | low | yes ([↗](https://orgmode.org/manual/Structure-Editing.html)) |
| Move subtree | Swap with sibling above/below | Reorder without cut/paste | `M-UP` / `M-DOWN` | low | yes |
| Subtree clipboard | Mark, kill, copy, yank a whole tree | Move a tree between files | `C-c @` (mark), `C-c C-x C-w` (cut), `C-c C-x M-w` (copy), `C-c C-x C-y` (paste, auto-adjusts level) | medium | yes |
| Clone subtree | N sibling copies, optionally shifting timestamps | Series of near-identical dated tasks | `C-c C-x c` | medium | yes |
| Sort entries | Sort children by alpha/numeric/time/priority/TODO/property | Tidy hand-grown lists | `C-c ^` | low | yes |
| Narrowing | Restrict the buffer to a subtree or block | Focus; make commands act on less | `C-x n s` (subtree), `C-x n b` (block), `C-x n w` (widen) | medium | yes (no file change) |
| Indirect buffer | Second buffer viewing one subtree | Edit a subtree in its own window | `C-c C-x b` | medium | yes |
| Sparse tree | Fold everything except matches plus ancestor context | Find something *in context* | `C-c / r` regexp, `C-c / t` TODO, `C-c / m` tags/props, `C-c / d` deadlines, `C-c / p` property ([↗](https://orgmode.org/manual/Sparse-Trees.html)) | medium | yes (transient view) |
| Plain lists | Ordered, unordered, description lists | Structure *inside* a node | `- item`, `1. item`, `term :: definition`, `[@20]` to restart numbering | low | yes ([↗](https://orgmode.org/manual/Plain-Lists.html)) |
| List folding | Fold list items like headings | Long checklists | `TAB` on an item with `org-cycle-include-plain-lists` | medium | yes |
| Drawers | Named fenced region inside an entry | Hide metadata from casual reading | `:LOGBOOK:` … `:END:` | low | partial (noise in `cat`) ([↗](https://orgmode.org/manual/Drawers.html)) |
| Blocks | `#+BEGIN_X` … `#+END_X` region | Code, quotes, verse, comments | `#+BEGIN_SRC python` … `#+END_SRC`; fold with `TAB` on the BEGIN line | low | yes ([↗](https://orgmode.org/manual/Blocks.html)) |
| COMMENT subtree | Subtree not exported, and no code inside it is executed or tangled | Draft/private notes in place | `* COMMENT draft`; toggle with `C-c ;` | low | yes ([↗](https://orgmode.org/manual/Comment-Lines.html)) |
| Org Indent mode | Virtual indent, leading stars hidden by font | Visual noise of many stars | `M-x org-indent-mode`; `#+STARTUP: indent` | medium | no (display-only) ([↗](https://orgmode.org/manual/Org-Indent-Mode.html)) |
| Hard indentation | Real leading spaces in the file | Indented look outside Emacs too | `org-adapt-indentation` + `org-hide-leading-stars` + `org-odd-levels-only` | high | yes |
| Headline numbering | Display-only section numbers | Numbered documents | `#+STARTUP: num`, `org-num-mode` | low | no (display-only) ([↗](https://orgmode.org/manual/Dynamic-Headline-Numbering.html)) |

Notes:
- Headline links to a *name* (`[[*Some section]]`) are the default internal link and break when the headline is renamed; see §3.
- An empty line after a subtree belongs to it and folds away; two empty lines leave one visible. `org-cycle-separator-lines` controls this ([Headlines](https://orgmode.org/manual/Headlines.html)).

---

## 2. Editing, navigation, archiving

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Structure editing keys | Context-sensitive insert/split/move | Creating tree structure without retyping | `M-RET` (new heading/item/row), `C-RET` (heading at end of subtree), `M-S-RET` (new TODO), `C-c *` (line ⇄ heading) | low | yes ([↗](https://orgmode.org/manual/Structure-Editing.html)) |
| Tab-to-demote | `TAB` on a new empty heading cycles its level | Fast initial outlining | `TAB` repeatedly on a fresh headline | low | yes |
| Speed keys | Single letters act on a headline, no modifier | Fast nav, small keyboards, TTY | Enable `org-use-speed-commands`; point before the stars, press `n`/`p`/`f`/`b`/`u`/`?` | medium (off by default) | n/a ([↗](https://orgmode.org/manual/Speed-Keys.html)) |
| Completion | In-buffer completion of keywords, tags, properties, link prefixes, headline names | Not remembering syntax | `M-TAB` after `#+`, `:`, `[[`, `[[*` | low | n/a ([↗](https://orgmode.org/manual/Completion.html)) |
| Structure templates | Insert/wrap blocks from a menu | Not typing `#+BEGIN_SRC` by hand | `C-c C-,`, or `<s` + `TAB` with `org-tempo` | low | yes ([↗](https://orgmode.org/manual/Structure-Templates.html)) |
| The busy `C-c C-c` key | Context action: align table, apply `#+TBLFM`, toggle checkbox, set tags, update block, re-parse keywords | One key instead of many | `C-c C-c` | low | n/a ([↗](https://orgmode.org/manual/The-Very-Busy-C_002dc-C_002dc-Key.html)) |
| Escape hatch | Write literal Org syntax as text | Documenting Org itself | zero-width space, e.g. `[X[1,2]]` where `X` is U+200B | medium | partial |
| Archive to file | Move a finished subtree out of the working file | Keep agenda fast; reduce clutter | `C-c C-x C-s` or `C-c $`; default target `<file>_archive`; `#+ARCHIVE: %s_done::` | medium | yes (but the convention isn't visible) ([↗](https://orgmode.org/manual/Moving-subtrees.html)) |
| Smart bulk archive | Offer to archive children with no open TODOs / only past timestamps | Cleaning up after a project | `C-u C-c C-x C-s`, `C-u C-u C-c C-x C-s` | medium | n/a |
| Internal archiving | Keep subtree in place but inert | Hide a subtree without moving it | `* Done project :ARCHIVE:` or `C-c C-x a` | low | partial (tag is legible; semantics are not) ([↗](https://orgmode.org/manual/Internal-archiving.html)) |
| Archive sibling | Move subtree under a local `* Archive :ARCHIVE:` sibling | Per-file archive without a second file | `C-c C-x A` | medium | partial |
| Refile | Move entry/region under another heading, with completion | Filing captured notes without cut/paste | `C-c C-w`; `C-u C-c C-w` to jump; `C-3 C-c C-w` keeps a copy; `C-c M-w` copy | medium | yes ([↗](https://orgmode.org/manual/Refile-and-Copy.html)) |
| Archive context | Record where an archived tree came from | Provenance | properties written on archive (`org-archive-save-context-info`) | medium | yes |

Notes:
- Refile target set defaults to *level 1 headlines of the current buffer*; multi-file refiling requires `org-refile-targets`. Creating new parent nodes during refile requires `org-refile-allow-creating-parent-nodes` ([Refile and Copy](https://orgmode.org/manual/Refile-and-Copy.html)).
- `C-3 C-c C-w` (refile and keep) is documented with an explicit warning: "beware that this may result in duplicated `ID' properties."

---

## 3. Links

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Link format | Target plus optional description | Readable text pointing elsewhere | `[[LINK][DESCRIPTION]]` or `[[LINK]]` | low | yes (both parts are in the bytes) ([↗](https://orgmode.org/manual/Link-Format.html)) |
| Descriptive display | Emacs shows only DESCRIPTION, hides the target | Readability | `org-link-descriptive`; `literallinks` startup option to see raw | low | yes |
| Internal by headline | Link to a headline by name | Cross-references in a doc | `[[*Some section]]` | low | yes ([↗](https://orgmode.org/manual/Internal-Links.html)) |
| Internal by CUSTOM_ID | Link to a stable, human-chosen id | Rename-proof links | `:CUSTOM_ID: my-id` + `[[#my-id]]` | medium | yes |
| Dedicated target | Inline anchor | Link to a spot, not a heading | `<<My Target>>` + `[[My Target]]` | low | yes |
| Named element | `#+NAME:` before table/block/figure | Link to non-heading objects | `#+NAME: My Target` | medium | yes |
| Radio targets | Every occurrence of a phrase becomes a link | Glossary/term cross-refs without markup | `<<<My Target>>>` → all "my target" text links | medium | partial (the effect is invisible in `cat`) ([↗](https://orgmode.org/manual/Radio-Targets.html)) |
| ID links | Globally unique UUID/timestamp property | Links that survive moves and renames | `:ID: B7423F4D-…` + `[[id:B7423F4D-…]]` | high (needs `org-id`, creates noisy properties) | partial (UUID is opaque; drawer is noise) ([↗](https://orgmode.org/manual/Handling-Links.html)) |
| Parent-ID links | Link to a child via an ancestor's ID | Stable links to unnamed children | `[[id:abc::*Child 1]]` with `org-id-link-consider-parent-id` | high | partial |
| External link types | Built-in schemes: `file`, `attachment`, `id`, `http(s)`, `doi`, `info`, `help`, `mailto`, `news`, `irc`, `bbdb`, `gnus`/`rmail`/`mhe`, `docview`, `shell`, `elisp`, `shortdoc` | One link syntax to everything | `[[https://orgmode.org][Org]]`, `[[file:papers/last.pdf]]`, `[[shell:ls *.org]]` | low | yes ([↗](https://orgmode.org/manual/External-Links.html)) |
| File search options | Point into a file precisely | Link to a line/heading/id/regexp, not just a file | `file:x.c::255`, `::*Heading`, `::#custom-id`, `::/regexp/` | medium | yes ([↗](https://orgmode.org/manual/Search-Options.html)) |
| Link abbreviations | User-defined short link words | Long repetitive URLs | `#+LINK: bugzilla https://…?id=` + `[[bugzilla:129]]` | medium | partial (needs the `#+LINK` line) ([↗](https://orgmode.org/manual/Link-Abbreviations.html)) |
| Store/insert/follow | Capture a link to "here", insert it later | Link without typing paths | `C-c l` (store, if bound), `C-c C-l` (insert), `C-c C-o` (open) | medium | n/a |
| Mark ring | Return to where you jumped from | Navigation stack | `C-c &` | low | n/a |
| Custom link types | Define new `type:` handlers in Lisp | Integrate a personal tool | `org-link-set-parameters` / `org-add-link-type` | high | n/a ([↗](https://orgmode.org/manual/Adding-Hyperlink-Types.html)) |
| Link previews (9.8) | Preview images and other link types at point/region | Seeing what a link points at | `C-c C-x C-v` (rebound to `org-link-preview` in 9.8) | medium | n/a |
| Backlinks | **Not a core feature** | — | none | — | — |

Notes:
- There is **no backlink concept in the manual text or index**. Backlinks require third-party packages (e.g. [org-super-links](https://github.com/toshism/org-super-links), "create links with auto backlinks"; [vulpea](https://github.com/d12frosted/vulpea), "database layer … backlink discovery"). This is a real gap, not an oversight in my reading.
- Link uniqueness is not enforced; the manual tells you to keep CUSTOM_IDs/targets/names unique and points at `org-lint` ([Internal Links](https://orgmode.org/manual/Internal-Links.html)).

---

## 4. TODO keywords and task management

This is the subsystem orgx is most likely to under-research, so it is deliberately over-detailed.

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Basic TODO | Any headline starting with `TODO` is a task | Tasks live where the notes are, not in a separate list | `*** TODO Write letter` | low | yes ([↗](https://orgmode.org/manual/TODO-Basics.html)) |
| State cycling | Rotate unmarked → TODO → DONE | Change state with one key | `C-c C-t` | low | yes |
| State walk | Step forward/back through states | More than two states | `S-RIGHT` / `S-LEFT` | low | yes |
| Direct state jump | Numeric prefix selects the Nth keyword | Avoid cycling | `C-3 C-c C-t` → third state | medium | yes ([↗](https://orgmode.org/manual/Workflow-states.html)) |
| Keyword sets | Define a workflow with a done-separator | Model real processes (WAIT/VERIFY/DELEGATED) | `(setq org-todo-keywords '((sequence "TODO" "FEEDBACK" "VERIFY" "\|" "DONE" "DELEGATED")))` | high | no (lives in init file) |
| "Type" keywords | Keywords as categories/people rather than states | Assign work to a person | `(setq org-todo-keywords '((type "Fred" "Sara" "\|" "DONE")))` | high | no |
| Type keywords are legacy | Manual says types "are actually much better served by using tags", implementation "kept just for backward compatibility" | — | — | — | — ([↗](https://orgmode.org/manual/TODO-types.html)) |
| Multiple sets in one file | Parallel workflows, mutually exclusive | Bug workflow + personal workflow in one file | `(sequence "TODO" "\|" "DONE") (sequence "REPORT" "BUG" "KNOWNCAUSE" "\|" "FIXED")`; jump sets with `C-u C-u C-c C-t` or `C-S-RIGHT` | high | no ([↗](https://orgmode.org/manual/Multiple-sets-in-one-file.html)) |
| Per-file keywords | Define keywords *in the file* | Project-specific workflow without global config | `#+TODO: TODO(t) WAIT(w@/!) \| DONE(d!) CANCELED(c@)`; also `#+SEQ_TODO`, `#+TYP_TODO` | low | yes ([↗](https://orgmode.org/manual/Per_002dfile-keywords.html)) |
| Fast selection keys | Single-letter access to a state | Skip cycling entirely | `TODO(t)` in the keyword definition; then `C-c C-t t`; `SPC` clears the keyword | low | yes ([↗](https://orgmode.org/manual/Fast-access-to-TODO-states.html)) |
| Keyword faces | Colour states differently | Scan a file by state | `org-todo-keyword-faces` | medium | no |
| TODO dependencies (children) | Parent cannot be DONE while TODO children are open | Enforce bottom-up completion | `(setq org-enforce-todo-dependencies t)` | high | no (enforcement is Emacs-side) ([↗](https://orgmode.org/manual/TODO-dependencies.html)) |
| ORDERED (sibling sequence) | Each TODO blocked until earlier siblings are done | Enforce a sequence within a project | `:ORDERED: t` property; toggle with `C-c C-x o` | medium | partial |
| NOBLOCKING | Exempt an entry from blocking | Deliberate exception | `:NOBLOCKING: t` | medium | partial |
| Checkbox dependency | Entry blocked while it has unchecked boxes | Lightweight subtask gating | `org-enforce-todo-checkbox-dependencies` | high | no |
| Cross-tree dependencies | Dependencies beyond the tree/file | Real project graphs | `org-depend.el` from `org-contrib` | high | no |
| Escape a block | Force a state change anyway | Override the guard | `C-u C-u C-u C-c C-t` | medium | n/a |
| Dim blocked tasks | Show/skip blocked entries in agenda | See what is actually actionable | `org-agenda-dim-blocked-tasks` | medium | no |
| Priorities | A/B/C cookie after the keyword | Order the agenda | `*** TODO [#A] Write letter` | low | yes ([↗](https://orgmode.org/manual/Priorities.html)) |
| Priority semantics | Sorting only | — | Manual: "Outside the agenda, they have no inherent meaning to Org mode." | — | — |
| Numeric priorities | 0–64 instead of letters | Finer ordering | `[#1]` + `#+PRIORITIES: 1 10 5` | medium | yes |
| Set priority | Command and remote agenda keys | — | `C-c ,`; `S-UP`/`S-DOWN`; agenda `,` `+` `-` | low | yes |
| Statistics cookies | Show child completion on the parent | Progress at a glance while folded | `* Organize Party [33%]` or `[/]` (→ `[1/2]`) | low | yes, but **stale** until an Org command updates it ([↗](https://orgmode.org/manual/Breaking-Down-Tasks.html)) |
| Cookie ambiguity | `COOKIE_DATA: todo` or `checkbox` | Same heading has both TODOs and checkboxes | `:COOKIE_DATA: todo recursive` | medium | partial |
| Recursive statistics | Count the whole subtree, not just children | Deep projects | `:COOKIE_DATA: todo recursive` / `org-hierarchical-todo-statistics` | medium | partial |
| Auto-DONE parent | Hook that closes a parent when all children are done | Reduce manual state upkeep | `org-after-todo-statistics-hook` + a small function | high | no |
| Checkboxes | Lightweight `[ ]`/`[-]`/`[X]` on list items | Steps that are not tasks | `- [ ] Peter`, `- [-] call people`, `- [X] Sarah` | low | yes ([↗](https://orgmode.org/manual/Checkboxes.html)) |
| Checkbox toggling | Toggle, region-toggle, hierarchy roll-up | Fast list handling | `C-c C-c`; parent reflects none/some/all | low | yes |
| Radio-button lists | Choosing one unchecks the others | "Pick one" lists | `C-c C-x C-r`; `#+ATTR_ORG: :radio t` | medium | partial |
| Ordered checkboxes | Boxes must be checked in order | Enforced checklists | `:ORDERED: t` | medium | partial |
| Cookie refresh | Recompute cookies after manual edits | Manual edits desync counters | `C-c #` (buffer: `C-u C-c #`) | low | n/a |
| Closed timestamp | Record when an item was finished | Audit trail | `CLOSED: [2026-12-07 Mon 14:03]`, from `(setq org-log-done 'time)` | medium | yes ([↗](https://orgmode.org/manual/Closing-items.html)) |
| Closing note | Prompt for a note on completion | Why it closed | `(setq org-log-done 'note)` → "Closing Note" subtree | medium | yes |
| State-change logging | Timestamp and/or note per transition | History of a task | `TODO(t) WAIT(w@/!) \| DONE(d!) CANCELED(c@)` | medium | yes ([↗](https://orgmode.org/manual/Tracking-TODO-state-changes.html)) |
| `!` vs `@` vs `/!` | Timestamp, note, and "log on leaving this state" | Fine-grained logging policy | `WAIT(w@/!)` — note on entry, timestamp on exit if the target doesn't log | high | partial |
| LOGGING property | Per-subtree logging override | Quiet subtrees, verbose ones | `:LOGGING: WAIT(@) logrepeat` / `:LOGGING: nil` | medium | partial |
| LOGBOOK drawer | Keep state notes out of the body | Body stays readable | `(setq org-log-into-drawer t)` → `:LOGBOOK:` entries | medium | partial (noisy) |
| Remote state change | Change state from the agenda | Triage without visiting files | `t` in agenda; `C-u t` to take a note | low | n/a |
| State-triggered tags | Tag changes when a state changes | Auto-context | `org-todo-state-tags-triggers` | high | no |
| Repeat logging | Log each repeat of a recurring task | History of recurring work | `org-log-repeat` | medium | partial |

Notes:
- Tasks are deliberately *not* a separate document type: "Org mode does not maintain TODO lists as separate documents … TODO items are an integral part of the notes file" ([TODO Items](https://orgmode.org/manual/TODO-Items.html)).
- Dependency blocking is enforced by Emacs commands only. A plain-text edit or another app can set a parent DONE with open children and nothing marks it inconsistent.
- The `ORDERED` choice is justified in the manual because it must be local to the entry rather than inherited like a tag ([TODO dependencies](https://orgmode.org/manual/TODO-dependencies.html)).

---

## 5. Dates, deadlines, scheduling, repeaters, agenda

### 5a. Timestamps

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Active timestamp | A date that puts the entry in the agenda | Appointments, events | `<2006-11-01 Wed 19:15>` | low | yes ([↗](https://orgmode.org/manual/Timestamps.html)) |
| Inactive timestamp | A date that does *not* trigger the agenda | "When this happened" notes | `[2006-11-01 Wed]` | low | yes |
| Time range | Start–end on one day | Meetings | `<2006-11-02 Thu 10:00-12:00>` | low | yes |
| Date range | Two timestamps joined by `--` | Multi-day events | `<2004-08-23 Mon>--<2004-08-26 Thu>` | low | yes |
| Repeater | `+N` / `++N` / `.+N` with `h d w m y` | Recurring tasks | `<2007-05-16 Wed 12:30 +1w>` | medium | yes (semantics invisible) |
| Diary sexp | Arbitrary Emacs calendar expression | "2nd Thursday of the month" | `<%%(diary-float t 4 2) 22:00-23:00>` | high | no (Lisp in a timestamp) |
| Insert timestamp | Prompt with a natural-language parser and calendar | Not typing ISO by hand | `C-c .` (active), `C-c !` (inactive) | low | n/a ([↗](https://orgmode.org/manual/Creating-Timestamps.html)) |
| Date prompt shortcuts | Parse `+2d`, `fri`, `sep 15`, `w4`, `11am+2:15` | Fast, forgiving entry | `+4d`, `+2tue`, `2012-w04-5`, `11am-1:15pm` | medium | n/a ([↗](https://orgmode.org/manual/The-date_002ftime-prompt.html)) |
| Date arithmetic | Shift date/time under point | Rescheduling | `S-LEFT`/`S-RIGHT` (day), `S-UP`/`S-DOWN` (component) | low | n/a |
| Date clamp | 1970–2037 compatibility range by default | Portability across Emacs builds | `org-read-date-force-compatible-dates` | medium | n/a |
| Custom display format | Show dates in your locale without changing bytes | Readability | `org-display-custom-times` + `org-timestamp-custom-formats` | high | yes (bytes unchanged) |

### 5b. Planning: deadline vs schedule

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| DEADLINE | "Must be finished by" | Due dates, with warnings | `DEADLINE: <2004-02-29 Sun>` | low | yes ([↗](https://orgmode.org/manual/Deadlines-and-Scheduling.html)) |
| SCHEDULED | "I plan to start on" | Start dates; deferred visibility | `SCHEDULED: <2004-12-25 Sat>` | low | yes |
| Warning lead time | Start warning N days early | Don't be surprised | `DEADLINE: <2004-02-29 Sun -5d>` | medium | partial |
| Scheduled delay | Hide a scheduled item for N days | Don't see it too early | `SCHEDULED: <2004-12-25 Sat -2d>`; `--2d` for first occurrence only | medium | partial |
| Insert planning | Command to add/remove each | Not typing keywords | `C-c C-d` (deadline), `C-c C-s` (schedule) | low | yes ([↗](https://orgmode.org/manual/Inserting-deadline_002fschedule.html)) |
| Deadline trees | Sparse tree of due/overdue items | "What's on fire" | `C-c / d`, `C-c / b`, `C-c / a` | medium | yes |
| Overdue forwarding | Undone scheduled/deadline items keep appearing as overdue in today's agenda | Nothing silently falls off | automatic | low | n/a |
| The classic misunderstanding | Scheduling ≠ meeting | Manual calls this "a frequent misunderstanding by Org users" | — | — | — |

### 5c. Repeaters — the part with real semantics

| Repeater | Rule | Example | Consequence | ↗ |
|---|---|---|---|---|
| `+1m` | Fixed interval; shifts base date exactly | `DEADLINE: <2005-10-01 Sat +1m>` | Miss 3 months and it is still overdue by 3 months | [Repeated tasks](https://orgmode.org/manual/Repeated-tasks.html) |
| `++1w` | At least N, rounded up to stay on the same weekday | `DEADLINE: <2008-02-10 Sun ++1w>` | Completing Saturday still lands on Sunday, skipping whole weeks | same |
| `.+1m` | Exactly N from *today* | `DEADLINE: <2005-11-01 Tue .+1m>` | "Batteries" semantics: interval measured from completion | same |
| `+1m -3d` | Repeater first, warning period last | `DEADLINE: <2005-10-01 Sat +1m -3d>` | — | same |
| Mark DONE | Shifts the date and flips the entry back to TODO | `C-c C-t` | The task never actually closes | same |
| Really finish | Numeric prefix `-1` | `C-- 1 C-c C-t` | Leaves it DONE, records the instance | same |
| Multiple stamped repeaters | All shift together | — | — | same |
| Habit ranges | `.+2d/3d` = at most every 2 days, at least every 3 | `SCHEDULED: <2009-10-17 Sat .+2d/4d>` | Drives the habit graph | [Habits](https://orgmode.org/manual/Tracking-your-habits.html) |

Notes: `ox-icalendar.el` exports `RRULE` only for the `++` (cumulate) form; `+` and `.+` are warned about and dropped, with a source `TODO` to add catch-up via `EXDATE` ([source](https://git.sr.ht/~bzg/org-mode/blob/main/lisp/ox-icalendar.el), around `org-icalendar--repeater-type`). This is a documented-in-code limitation of calendar interop.

### 5d. Agenda machinery

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Agenda files | The set of files scanned | Cross-file views | `C-c [` / `C-c ]`; `org-agenda-files` | medium | no (lives in config) ([↗](https://orgmode.org/manual/Agenda-Files.html)) |
| Must list even one file | Manual: "even if you only work with a single Org file, that file should be put into the list" | — | `org-agenda-files` | medium | no |
| Restriction lock | Temporarily scope the agenda to a file/subtree | Focus without changing config | `C-c C-x <` / `C-c C-x >`; `<<` in dispatcher | medium | no |
| Dispatcher | Menu of all views | One entry point | `C-c a` (if bound) / `M-x org-agenda` | medium | no ([↗](https://orgmode.org/manual/Agenda-Dispatcher.html)) |
| Dispatcher keys | `a` calendar, `t`/`T` TODO list, `m`/`M` match, `s` search, `/` regexp search, `#` stuck projects, `!` configure stuck, `<`/`<<` restrict, `*` sticky | Learn one menu | `C-c a t` | medium | no |
| Weekly/daily agenda | Paper-agenda page for a span | "What's today" | `C-c a a`; `org-agenda-span`, `org-agenda-start-day` | medium | no ([↗](https://orgmode.org/manual/Weekly_002fdaily-agenda.html)) |
| Global TODO list | All open TODOs across files | "Everything open" | `C-c a t` | low | no ([↗](https://orgmode.org/manual/Global-TODO-list.html)) |
| TODO list compaction | Ignore scheduled/deadline/timestamped items; hide sublevels | Keep the list usable | `org-agenda-todo-ignore-scheduled`, `…-deadlines`, `…-timestamp`, `org-agenda-todo-list-sublevels` | high | no |
| Tags/property match view | Boolean query over metadata | "All work+boss, not urgent" | `C-c a m` / `M` | medium | no ([↗](https://orgmode.org/manual/Matching-tags-and-properties.html)) |
| Match syntax | `+tag`, `-tag`, `a\|b`, `{regexp}`, `PROP=val`, `PROP<val`, `LEVEL=3`, `TODO="WAIT"` | Rich selection without a query language | `+work-boss+PRIORITY="A"+Effort<*2` | high | no |
| Match limitations | No parentheses; AND binds tighter than OR | — | Manual: "Parentheses are currently not implemented." | — | — |
| Date comparisons | Compare against `"<now>"`, `"<today>"`, `"<+5d>"` | "Due in the next 5 days" | `DEADLINE<="<+5d>"` | high | no |
| Text search view | Boolean word/regexp search over entries | Find notes, not just tasks | `C-c a s`; `+computer +wifi -ethernet` | medium | no ([↗](https://orgmode.org/manual/Search-view.html)) |
| Stuck projects | Projects with no next action | GTD review | `C-c a #`; `org-stuck-projects` | high (needs configuration) | no ([↗](https://orgmode.org/manual/Stuck-projects.html)) |
| Categories | Grouping label for agenda lines | Readability | `#+CATEGORY: Thesis`, `:CATEGORY:` property | low | yes ([↗](https://orgmode.org/manual/Categories.html)) |
| Time grid | Hourly grid for a single day | Day planning | `G`; `org-agenda-use-time-grid` | low | no |
| Sorting / urgency | Priority score plus overdue increments | Most important first | `org-agenda-sorting-strategy`; C/B/A = 0/1000/2000 | medium | no ([↗](https://orgmode.org/manual/Sorting-of-agenda-items.html)) |
| Interactive filters | Hide lines by tag/category/regexp/effort/top headline | Narrow without rebuilding | `/`, `\`, `<`, `=`, `_`, `^`, `\|` | medium | no ([↗](https://orgmode.org/manual/Filtering_002flimiting-agenda-items.html)) |
| Unified filter string | One prompt for many filters | Fast narrowing | `+work-John+<0:10-/plot/` | high | no |
| Limits | Cap entries/effort/todos/tags | "Next 5 things" | `org-agenda-max-entries`, `…-max-effort`; `~` interactively | high | no |
| Follow mode | Other window follows agenda cursor | Preview without switching | `F` | low | no |
| Log mode | Show what was done/clocked on a day | Daily review | `l` / `v l` | low | no |
| Clockreport mode | Inline clock table for the view's span | Time in the agenda | `R` | medium | no |
| Entry text mode | Show N lines of the entry under the agenda line | Context without visiting | `E` | low | no |
| Archives mode | Include archived trees/files | Look back | `v a`, `v A` | low | no |
| Column view in agenda | Properties table over the current view | Batch edit effort/status | `C-c C-x C-c` | high | no ([↗](https://orgmode.org/manual/Agenda-Column-View.html)) |

### 5e. Agenda commands (the remote-control layer)

The agenda buffer is read-only but edits the underlying files "remotely".

| Group | Keys | What it does | ↗ |
|---|---|---|---|
| Motion | `n`/`p`/`C-n`/`C-p` | Move by line | [Agenda commands](https://orgmode.org/manual/Agenda-Commands.html) |
| Visit | `SPC`, `TAB`, `RET`, `L` | Show / go to / switch to the source | same |
| Date span | `d`, `w`, `m`, `y`, `f`, `b`, `.`, `j` | Day/week/month/year, forward/back, today, jump | same |
| State | `t`, `C-S-RIGHT`, `C-S-LEFT` | Change TODO state / keyword set | same |
| Kill / refile / archive | `C-k`, `C-c C-w`, `a`, `$`, `A` | Delete subtree, refile, archive | same |
| Tags / priority / effort / note | `:`, `,`, `+`/`-`, `e`, `z` | Edit metadata in place | same |
| Scheduling | `C-c C-s`, `C-c C-d`, `S-LEFT`/`S-RIGHT`, `>` | Reschedule/deadline/date prompt | same |
| Clocking | `I`, `O`, `X`, `J` | Clock in/out/cancel/goto | same |
| Capture | `k` | Capture with the agenda date as default | same |
| Bulk | `m`, `*`, `u`, `U`, `%`, `B` | Mark many, then archive/tag/schedule/deadline/refile/scatter/function | same |
| Calendar | `c`, `i`, `M`, `S`, `C`, `H` | Calendar, diary insert, moon, sun, other calendars, holidays | same |
| Undo | `C-_` | Undo a remote edit in both buffers | same |

Bulk actions are the strongest single idea here: `B` then `t`/`+`/`-`/`s`/`d`/`$`/`A`/`r`/`S`/`f` applies one operation to many marked entries, with `p` to keep marks. `S` scatters rescheduling randomly across the next N days, optionally weekdays only.

### 5f. Custom views and agenda export

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Custom commands | Named, stored searches | One key for a frequent query | `(setq org-agenda-custom-commands '(("w" todo "WAITING") ("u" tags "+boss-urgent")))` | high | no ([↗](https://orgmode.org/manual/Custom-Agenda-Views.html)) |
| Block agenda | Several views in one buffer | Morning dashboard | `'(("h" "Home" ((agenda "") (tags-todo "home"))))` | high | no |
| Per-command options | Override variables for one view | Different sorting per view | `((org-agenda-sorting-strategy '(priority-down)))` | high | no |
| Export views | Write a view to a file | Printed/shared agenda | `C-x C-w`; `e` exports preconfigured files; `.html`/`.ps`/`.ics`/`.txt` by extension | medium | n/a ([↗](https://orgmode.org/manual/Exporting-Agenda-Views.html)) |
| Batch agenda | Agenda to stdout/CSV from the shell | Scripting, printing | `emacs -batch -l ~/.emacs -eval '(org-batch-agenda "t")'`; `org-batch-agenda-csv` | high | n/a ([↗](https://orgmode.org/manual/Extracting-Agenda-Information.html)) |

Notes on performance, which is architectural: agenda generation scans files. The manual's own advice is to *reduce* the number of files, *reduce* done/archived headlines, disable dimming, disable tag inheritance, and skip property parsing ([Speeding Up Your Agendas](https://orgmode.org/manual/Speeding-Up-Your-Agendas.html)). There is no persistent cross-file query index in core Org.

---

## 6. Tags and properties

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Tags | Colon-delimited labels at the end of a headline | Cross-cutting classification | `* Meeting :work:boss:` | low | yes ([↗](https://orgmode.org/manual/Tags.html)) |
| Tag inheritance | Children inherit ancestor tags | Avoid repeating context | automatic | low | partial (inherited tags are not in the bytes) ([↗](https://orgmode.org/manual/Tag-Inheritance.html)) |
| File tags | Tags for the whole file | Project-wide context | `#+FILETAGS: :Peter:Boss:Secret:` | low | yes |
| Set tags | Command, with completion or single-key UI | Fast tagging | `C-c C-q` / `C-c C-c`; `M-TAB` after `:` | low | yes ([↗](https://orgmode.org/manual/Setting-Tags.html)) |
| Tag list / keys | Predefined tags with hotkeys | One-key tagging | `#+TAGS: @work(w) @home(h) laptop(l)` | medium | yes |
| Mutually exclusive tags | Pick at most one of a group | Context cannot be two places | `#+TAGS: { @work(w) @home(h) @tennisclub(t) } laptop(l)` | medium | yes |
| Fast tag selection | Splash UI, single keys, `SPC` clears | Speed | `C-c C-c w RET` | medium | n/a |
| Tag hierarchy | Group tags expand to members | Taxonomies | `#+TAGS: [ GTD : Control Persp ]`, `[ Control : Context Task ]` | high | partial ([↗](https://orgmode.org/manual/Tag-Hierarchy.html)) |
| Regex tag groups | Group members as regexps | Rule-based tags (`P@2014_x`) | `#+TAGS: [ Project : {P@.+} ]` | high | partial |
| Tag search | Boolean tag query | Select across files | `C-c / m`, `C-c a m`, `+boss+urgent-project1` | medium | no ([↗](https://orgmode.org/manual/Tag-Searches.html)) |
| Property drawer | Key–value block under a headline | Typed-ish metadata | `:PROPERTIES:` / `:Title: Goldberg` / `:END:` | low | yes but noisy ([↗](https://orgmode.org/manual/Property-Syntax.html)) |
| Allowed values | Constrain a property | Fewer typos | `:NDisks_ALL: 1 2 3 4`, `#+PROPERTY: NDisks_ALL 1 2 3 4` | medium | yes |
| Append values | Multi-valued property | Genres, aliases | `:Genres+: Baroque` | medium | yes |
| Buffer-level properties | Defaults before the first headline | File-wide metadata | `#+PROPERTY: var foo` | medium | yes |
| Special properties | Read-only views of metadata | Query/column access to TODO, priority, dates | `TODO`, `PRIORITY`, `SCHEDULED`, `DEADLINE`, `CLOSED`, `ALLTAGS`, `BLOCKED`, `CLOCKSUM`, `CLOCKSUM_T`, `CATEGORY`, `FILE`, `ITEM`, `TIMESTAMP`, `TIMESTAMP_IA`, `TAGS` | medium | no (virtual) ([↗](https://orgmode.org/manual/Special-Properties.html)) |
| Property inheritance | Children inherit parent properties | Avoid repetition | `org-use-property-inheritance` — **off by default** | high | no ([↗](https://orgmode.org/manual/Property-Inheritance.html)) |
| Property search | Sparse tree by property value | "All CDs by Gould" | `C-c / p`; value in `{}` is a regexp | medium | no |
| Column view | Editable table over the outline | Bulk-edit properties; "database" feel | `:COLUMNS: %25ITEM %TAGS %PRIORITY %TODO` | high | no (overlay) ([↗](https://orgmode.org/manual/Column-View.html)) |
| Column summary types | Roll child values up | Totals and averages | `{+}`, `{$}`, `{min}`, `{max}`, `{mean}`, `{X}`, `{X/}`, `{X%}`, `{:}`, `{est+}`, `{@min}` | high | no |
| Capture column view | Write the table out as a static table | Share a snapshot | `org-columns-capture-view` | high | yes (once captured) |

Notes:
- The manual describes properties as enabling "(very basic) database capabilities" ([Properties and Columns](https://orgmode.org/manual/Properties-and-Columns.html)). That is the right expectation level: no types, no referential integrity, no indexes.
- Column-view summary values that are written back overwrite the parent's property in its drawer, not just the display ([Column attributes](https://orgmode.org/manual/Column-attributes.html)).
- Tag inheritance affects only tag/property *searches*, not other agenda types; disabling it "can really speed up agenda generation" ([Tag Inheritance](https://orgmode.org/manual/Tag-Inheritance.html)).

---

## 7. Capture templates and refile

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Capture | Interrupt-light note entry into a target | Get it out of your head now | `C-c c` (if bound) / `M-x org-capture` | medium | n/a ([↗](https://orgmode.org/manual/Capture.html)) |
| Capture buffer | Narrowed indirect buffer on the new node | Edit only what you are capturing | automatic; `C-c C-c` to finish, `C-c C-k` to abort | low | n/a |
| Templates | Named capture recipes | Consistency per capture type | `(setq org-capture-templates '(("t" "Todo" entry (file+headline "~/org/gtd.org" "Tasks") "* TODO %?\n  %i\n  %a")))` | high (Lisp only) | no ([↗](https://orgmode.org/manual/Capture-templates.html)) |
| Template types | `entry`, `item`, `checkitem`, `table-line`, `plain` | Capture into different structures | symbol in the template | medium | no |
| Targets | `file`, `file+headline`, `file+olp`, `file+regexp`, `file+olp+datetree`, `file+function`, `id`, `clock`, `here`, `function` | Where it lands | `(file+olp+datetree "~/org/journal.org")` | high | no |
| Datetree target | Auto-build a year/month/day tree | Journaling | `(file+olp+datetree …)` with `:tree-type week\|month` | medium | yes (result is plain headings) |
| Template escapes | Fill in context | Tasks derived from email/web | `%?` cursor, `%a` annotation link, `%i` region, `%U` inactive timestamp, `%^g` prompt tags, `%^{Prompt}`, `%(sexp)` | high | n/a ([↗](https://orgmode.org/manual/Template-expansion.html)) |
| Template options | `:immediate-finish`, `:prepend`, `:clock-in`, `:time-prompt`, `:unnarrowed`, `:empty-lines`, `:no-save`, `:refile-targets`, hooks | Fine behaviour | property list in the template | high | no |
| Contexts | Which templates appear in which mode | Mode-specific templates | `org-capture-templates-contexts` | high | no ([↗](https://orgmode.org/manual/Templates-in-contexts.html)) |
| Capture from agenda | Capture with the date at point | Planning from the agenda | `k` in agenda | low | n/a |
| Capture from browser | `org-protocol://` URLs | Web → note | bookmarklet handing `org-protocol://capture?...` | high (needs Emacs server + desktop integration) | n/a ([↗](https://orgmode.org/manual/Protocols.html)) |
| Refile | File the captured item properly | Inbox-zero | `C-c C-w` | medium | yes ([↗](https://orgmode.org/manual/Refile-and-Copy.html)) |

Notes: capture is the single highest-ceremony "core" feature: there is no in-file template syntax at all. Everything lives in `org-capture-templates`, so a new user must write Lisp before their first capture. By contrast `#+TODO:` gives in-file keyword configuration, which is why TODO states are far cheaper to adopt than capture.

---

## 8. Logging, clocking, effort

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Clock in/out | Record actual time on a task | Where did the day go | `C-c C-x C-i` / `C-c C-x C-o` | medium | yes but verbose ([↗](https://orgmode.org/manual/Clocking-commands.html)) |
| CLOCK line | The recorded interval | Audit trail | `CLOCK: [2026-12-07 Mon 09:00]--[2026-12-07 Mon 10:30] =>  1:30` | low | yes |
| LOGBOOK drawer | Wraps repeated CLOCK lines | Body stays clean | automatic with `org-clock-into-drawer` | low | partial |
| Modeline clock | Running total in the mode line | Awareness while working | automatic | low | n/a |
| Effort against clock | Planned vs actual in the modeline | Estimate calibration | `:EFFORT: 1:00` | medium | yes |
| Clock history persistence | Resume after restart | Continuity | `(setq org-clock-persist 'history)` + `org-clock-persistence-insinuate` | high | no |
| Dangling clock resolution | Ask what to do with unclosed time | Crash/idle recovery | idle prompt keys `k K s S C`; `org-resolve-clocks` (`C-c C-x C-z`) | medium | n/a ([↗](https://orgmode.org/manual/Resolving-idle-time.html)) |
| Continuous clocking | Next clock starts when the last stopped | No gaps | `org-clock-continuously`; `C-u C-u C-u C-c C-x C-i` | medium | n/a |
| Auto clock-out | Clock out after N idle seconds | Forgotten clocks | `org-clock-auto-clockout-timer` | high | n/a |
| Clock table | Report of clocked time | Timesheets, invoicing | `#+BEGIN: clocktable :scope subtree :maxlevel 2 :block thismonth` / `#+END:`; `C-c C-x C-u` to update | high | partial (values are a snapshot) ([↗](https://orgmode.org/manual/The-clock-table.html)) |
| Clock table scope | `file`, `subtree`, `treeN`, `agenda`, file list, `file-with-archives` | Report across the right set | `:scope agenda-with-archives` | high | no |
| Clock table blocks | `today`, `thisweek`, `2007-Q2`, `untilnow`, `:tstart`/`:tend` | Period reports | `:block lastmonth` | medium | no |
| Clock table shape | `:step day\|week\|month`, `:compact`, `:narrow`, `:formula %` | Readable reports | `:step week :formula %` | high | no |
| Effort estimates | Planned duration property | Planning, quotations | `:EFFORT: 3:12`, `1d3h5min`; `C-c C-x e` | medium | yes ([↗](https://orgmode.org/manual/Effort-Estimates.html)) |
| Effort in column view | Sum effort up a tree / per day | Capacity planning | `%17Effort(Estimated Effort){:}` | high | no |
| Effort filtering | Agenda filter by available time | "What fits in 30 minutes" | `_` in agenda | high | no |
| Relative timer | Count-up timer for note-taking | Meeting notes with timestamps | `C-c C-x 0`, `C-c C-x .`, `C-c C-x -` | medium | yes ([↗](https://orgmode.org/manual/Timers.html)) |
| Countdown timer | Countdown alarm | Timeboxing | `C-c C-x ;` | medium | n/a |

Notes: clock data is ordinary text, so it survives; clock *sums* do not. `CLOCKSUM` is a special property that must be computed ("`org-clock-sum` must be run first", [Special Properties](https://orgmode.org/manual/Special-Properties.html)). Clock tables include archived trees by default.

---

## 9. Habits

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Habit module | Optional module for consistency tracking | "Am I keeping this up?" | `(add-to-list 'org-modules 'org-habit)` (customize `org-modules`) | high (opt-in module) | no ([↗](https://orgmode.org/manual/Tracking-your-habits.html)) |
| Habit definition | A TODO with a style property and a scheduled repeater | Declaring a habit | `:STYLE: habit` + `SCHEDULED: <2009-10-17 Sat .+2d/4d>` | high | partial |
| Min/max interval | `.+2d/4d` = at most every 2 days, at least every 4 | Flexible cadence instead of fixed dates | `.+2d/4d` | high | partial (semantics invisible) |
| Consistency graph | Three-week coloured grid in the agenda | Motivation and pattern recognition | automatic in agenda | low once set up | no |
| Graph colours | Blue (not yet due), green (could do), yellow (due tomorrow), red (overdue), `*` done, `!` today | Reading the graph | automatic | low | no |
| Graph window | How much history/future | Tuning | `org-habit-preceding-days`, `org-habit-following-days` | medium | no |
| Toggle habits | Hide/show or restrict to today | Agenda focus | `K`, `C-u K` | low | no |
| Habit history | State-change log is the data source | Graph needs history | DONE logging enabled | medium | yes (the log lines) |

Notes: habits are the clearest example of "text survives, meaning does not". The history is a plain list of `- State "DONE" from "TODO" [date]` lines; the graph is a rendering of that list, computed only in Emacs.

---

## 10. Tables (including formulas)

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Table | Lines starting with `\|` | Tabular data in plain text | `\| Name \| Phone \|` | low | yes ([↗](https://orgmode.org/manual/Tables.html)) |
| Auto-align | `TAB`/`RET`/`C-c C-c` realigns | Columns always line up | `TAB` | low | yes |
| Hline | `\|-` row separator; rows above are header | Header semantics, formula bounds | `\|-------+-------\|` | low | yes |
| Create from region | Convert CSV/TSV/whitespace to a table | Paste from a spreadsheet | `C-c \|` | low | yes |
| Column width/alignment | Per-column width and alignment cookies | Long text cells | `<6>`, `<r>`, `<c>`, `<>` | medium | partial (cookies are noise) |
| Column groups | Spanning header | Readable reports | `<>` / `\|-` combinations | high | partial |
| Sort | Sort rows by column | Tidy data | `C-c ^` | low | yes |
| Transpose | Swap rows/columns | Reshape | `M-x org-table-transpose-table-at-point` | low | yes |
| Import/export | TSV in/out | Interop with spreadsheets/DBs | `org-table-import`, `org-table-export` | medium | yes |
| Rectangular copy/paste | Copy a block of cells | Bulk edits | `C-c C-x M-w` / `C-w` / `C-y` | medium | n/a |
| Field references | Spreadsheet-style addresses | Formulas | `@2$3`, `$5`, `@-1$-3`, `@>$5` | high | yes ([↗](https://orgmode.org/manual/The-Spreadsheet.html)) |
| Range references | Vectors over a rectangle | Sums, means | `@2$1..@4$3`, `@I..II` | high | yes |
| Remote references | Reference another named table/entry | Cross-table rollups | `remote(FOO, @2$3)` | high | yes |
| Constants | Named values | Readable formulas | `#+CONSTANTS: c=299792458`; `$PROP_Xyz` | high | yes |
| `TBLFM` | Formula line under the table | Persisted recalculation rules | `#+TBLFM: $4=$1+$2` | medium | yes ([↗](https://orgmode.org/manual/Column-formulas.html)) |
| Column formulas | One formula for a whole column | No copy-paste per cell | `$3=$1+$2` | medium | yes |
| Field/range formulas | One-off formulas | Exceptions | `@2$3=$1+$2` | high | yes |
| Calc syntax | Full Calc expressions and modes | Real math | `vsum($2..$5)`, `;%.1f`, `;T` for durations | high | partial |
| Lisp formulas | Elisp as a formula | Anything Calc can't do | `'(org-lookup-first ...)` | high | partial |
| Recalculate | Apply formulas | Refresh results | `C-c *`, `C-u C-c *`, `C-c C-c` on `TBLFM` | low | partial (results are stale until run) |
| Multiple `TBLFM` lines | Switch formula sets | Scenario comparison | two consecutive `#+TBLFM:` lines | high | yes |
| Orgtbl minor mode | Maintain a table inside another format (LaTeX/HTML) | One source, generated table | `orgtbl-mode` + `#+ORGTBL: SEND name …` | high | partial ([↗](https://orgmode.org/manual/Orgtbl-Mode.html)) |
| Org Plot | Plot a table with Gnuplot | Quick charts | `#+PLOT:` | high | partial ([↗](https://orgmode.org/manual/Org-Plot.html)) |

---

## 11. Code blocks, Babel, literate programming

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Source block | Fenced, language-tagged code | Code inside a document | `#+BEGIN_SRC python` … `#+END_SRC` | low | yes ([↗](https://orgmode.org/manual/Structure-of-Code-Blocks.html)) |
| Inline code | Inline callable snippet | Inline values | `src_python{print(1)}` | medium | yes |
| Named block | Name for calling/tangling | Reuse, literate references | `#+NAME: init` | medium | yes |
| Header arguments | Per-block behaviour | Control eval/export/tangle | `:results output`, `:exports both`, `:session`, `:var x=1`, `:tangle yes`, `:noweb yes`, `:cache yes` | high ([↗](https://orgmode.org/manual/Using-Header-Arguments.html)) | yes |
| Evaluate | Run code in place | Notebook-like workflow | `C-c C-c` | medium | n/a ([↗](https://orgmode.org/manual/Evaluating-Code-Blocks.html)) |
| Results | Captured output in the file | Reproducibility | `#+RESULTS:` block; `:results value\|output\|table\|file\|link\|drawer` | medium | yes but stale ([↗](https://orgmode.org/manual/Results-of-Evaluation.html)) |
| Sessions | Persistent interpreter per block group | Stateful exploration | `:session mysession` | high | no |
| Tangle | Extract blocks to source files | Literate programming | `:tangle yes` / `:tangle file.py`; `org-babel-tangle` (`C-c C-v t`) | high | yes ([↗](https://orgmode.org/manual/Extracting-Source-Code.html)) |
| Noweb | Splice blocks into blocks | Composable literate source | `<<block-name>>` | high ([↗](https://orgmode.org/manual/Noweb-Reference-Syntax.html)) | partial |
| Library of Babel | Named reusable blocks across files | Shared snippets | `org-babel-lob-ingest` | high | partial ([↗](https://orgmode.org/manual/Library-of-Babel.html)) |
| Edit in native mode | Edit block in a language buffer | Real editing/indent | `C-c '` | low | n/a |
| Language support | Per-language `ob-LANG` modules | Polyglot documents | `#+BEGIN_SRC R`, `sh`, `emacs-lisp`, … | medium | yes |
| Security prompts | Confirm before evaluating | Running untrusted files is running code | `org-confirm-babel-evaluate` | medium | n/a ([↗](https://orgmode.org/manual/Code-Evaluation-Security.html)) |
| Batch execution | Run Babel from the shell | CI, reproducible builds | `org-babel-execute-buffer` in batch | high | n/a |

Notes:
- "Org cannot manage a source code block if it is placed inside an Org comment or within a fixed width section" ([Working with Source Code](https://orgmode.org/manual/Working-with-Source-Code.html)).
- Header arguments can come from the block, the subtree (`:PROPERTIES: :header-args:`), or global defaults, with local winning — a three-level inheritance scheme that is powerful and easy to misread.

---

## 12. Export and publishing

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Backends | ascii, beamer, html, icalendar, latex, md, odt, org, texinfo, man | One source, many outputs | `(require 'ox-md)` to load optional ones | medium ([↗](https://orgmode.org/manual/Exporting.html)) | n/a |
| Dispatcher | Menu of formats and toggles | Don't remember export commands | `C-c C-e` | low ([↗](https://orgmode.org/manual/The-Export-Dispatcher.html)) | n/a |
| Scope toggles | Subtree / visible-only / body-only / async | Export a section, a view, or a fragment | `C-s`, `C-v`, `C-b`, `C-a` inside the dispatcher | medium | n/a |
| Export settings | Per-file output options | Titles, TOC depth, timestamps, etc. | `#+TITLE:`, `#+OPTIONS: toc:2 num:t`, `#+EXPORT_FILE_NAME:` | medium ([↗](https://orgmode.org/manual/Export-Settings.html)) | yes |
| Select/exclude tags | Export only some subtrees | Drafts, internal sections | `#+SELECT_TAGS: export`, `:noexport:` | low | yes |
| Include files | Compose a document from parts | Modular authoring | `#+INCLUDE: "chapter1.org" :lines "10-20"` | medium | yes |
| Macros | Reusable snippets | Consistent badges/links | `#+MACRO: attn _*/$1/*_` + `{{{attn(text)}}}` | medium | partial ([↗](https://orgmode.org/manual/Macro-Replacement.html)) |
| HTML export | Full site-ready HTML | Publishing | `C-c C-e h h` / `h o` | medium ([↗](https://orgmode.org/manual/HTML-Export.html)) | n/a |
| LaTeX/PDF | Typeset documents, Beamer slides | Papers, talks | `C-c C-e l p`, `C-c C-e l b` | high (TeX install) ([↗](https://orgmode.org/manual/LaTeX-Export.html)) | n/a |
| Markdown export | Org → Markdown | Interop with MD tools | `C-c C-e m m` (needs `ox-md`) | low ([↗](https://orgmode.org/manual/Markdown-Export.html)) | n/a |
| ODT export | Word-processor documents | Office interop | `C-c C-e o o` | medium ([↗](https://orgmode.org/manual/OpenDocument-Text-Export.html)) | n/a |
| iCalendar export | `.ics` for calendar apps | Phone/desktop calendar | `C-c C-e c f` (buffer), `c a` (per agenda file), `c c` (combined) | medium ([↗](https://orgmode.org/manual/iCalendar-Export.html)) | n/a |
| iCalendar semantics | `VEVENT` for timestamps, `VTODO` for TODOs, tags→categories, deadlines→due | Real calendar sync | `org-icalendar-include-todo`, `org-icalendar-use-deadline`, `org-icalendar-alarm-time` | high | n/a |
| Stable UIDs | Reuse `:ID:` as the calendar UID | Update instead of duplicate events | `org-icalendar-store-UID` | medium | partial |
| Publishing | Project-level batch export + upload | Blogs, doc sites | `org-publish-project-alist`; `org-publish` | high ([↗](https://orgmode.org/manual/Publishing.html)) | n/a |
| Citations | `org-cite` with biblatex/CSL processors | Academic writing | `[cite:@key]`, `#+PRINT_BIBLIOGRAPHY:` | high ([↗](https://orgmode.org/manual/Citation-handling.html)) | partial |
| Batch export | Export from the shell | CI/docs builds | `emacs -batch … -f org-export-to-…` | high | n/a |

Notes:
- Only ASCII, HTML, iCalendar, LaTeX and ODT backends load by default; Markdown needs `(require 'ox-md)` ([Exporting](https://orgmode.org/manual/Exporting.html)).
- iCalendar export "only includes headings that contain active timestamps or diary sexps" by default, and one Org entry can become several calendar entries (timestamp, deadline, scheduled, TODO) with prefixed UIDs.
- There is no iCalendar *import* into Org nodes. Emacs can import `.ics` into the diary (`icalendar.el`), and Org's agenda can display the diary, which is a workaround, not an Org feature.

---

## 13. Mobile and sync

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Org Mobile | File-staging sync protocol for external apps | Offline mobile view + capture | `org-mobile-directory`, `org-mobile-push`, `org-mobile-pull` | high ([↗](https://orgmode.org/manual/Org-Mobile.html)) | n/a |
| Staging contents | `index.org`, `agendas.org`, `mobileorg.org`, checksums | App knows what changed | generated files | high | yes |
| Encryption | Encrypt staged files | Public server safety | `org-mobile-use-encryption` (OpenSSL) | high | no |
| Conflict handling | App changes applied; problem entries tagged `FLAGGED` for manual resolution | No silent corruption | review in agenda, `?` then `? z` | high | partial |
| Orgzly Revived (Android) | Outliner + TODO manager over Org files | Mobile capture/agenda | app | medium ([site](https://www.orgzlyrevived.com/)) | n/a |
| Orgro (iOS/Android) | Org viewer/editor with limited structured editing | Reading and light edits | app | medium ([site](https://orgro.org/)) | n/a |
| Organice (web/PWA) | Org in the browser, no Emacs | Desktop/web access | app | medium ([repo](https://github.com/200ok-ch/organice)) | n/a |
| Markor / Org Note / others | Other mobile/desktop implementations | Platform coverage | apps | medium ([tools](https://orgmode.org/tools.html)) | n/a |

Notes, and these are the important ones for orgx:
- Org Mobile is a *file push/pull* protocol with no merge engine. Conflicting or unparseable changes are tagged `FLAGGED` and must be resolved by a human ([Pulling from the mobile application](https://orgmode.org/manual/Pulling-from-the-mobile-application.html)).
- Outside Emacs, consumers implement subsets. Orgro's own FAQ says its sparse-tree query language omits regexps, date-valued properties, group tags, the trailing TODO clause, and inheritance; and that on save it "will recreate the original file from its in-memory representation", warning that "non-semantic white space may not be preserved" and recommending backups ([Orgro FAQ](https://orgro.org/faq/)).
- That is the realistic portability story for any plain-text task format: parsers differ, and round-tripping is lossy at the byte level even when the semantics survive.

---

## 14. Attachments, files, and adjacent features

| Feature | What it is | Problem it solves | Real syntax | Ceremony | Plain text |
|---|---|---|---|---|---|
| Attachments | Per-entry file directory | Reference material next to the note | `C-c C-a` dispatcher | medium ([↗](https://orgmode.org/manual/Attachments.html)) | partial |
| ID-based directory | Directory named by the node's UUID, under `data/` | Fully automatic naming | `:ID: 95d5…` | medium ([↗](https://orgmode.org/manual/Attachment-defaults-and-dispatcher.html)) | partial |
| DIR-based directory | Explicit directory property | Human-chosen layout | `:DIR: Chapter A/` | low | yes ([↗](https://orgmode.org/manual/Attachment-options.html)) |
| Attachment links | `attachment:` scheme | Portable reference to the file | `[[attachment:info.org]]` | low | partial (needs the ID/DIR context) ([↗](https://orgmode.org/manual/Attachment-links.html)) |
| Attach methods | copy / move / hardlink / symlink | Space vs safety vs speed | `C-c C-a c/m/l` | medium | n/a |
| Auto tag | Attached nodes get a tag | Find nodes with files | `org-attach-auto-tag` (default `ATTACH`) | low | yes |
| Git auto-versioning | Commit attachment changes | Versioned binaries | `(require 'org-attach-git)` | high ([↗](https://orgmode.org/manual/Automatic-version_002dcontrol-with-Git.html)) | n/a |
| DnD / yank-media | Drag files or paste images | Getting files in without paths | `org-yank-dnd-method`, `yank-media` | medium ([↗](https://orgmode.org/manual/Drag-and-Drop-_0026-yank_002dmedia.html)) | n/a |
| Org Crypt | Encrypt one entry's body with GPG | Sensitive notes in a plain file | `org-crypt-use-before-save-magic`, tag matcher | high ([↗](https://orgmode.org/manual/Org-Crypt.html)) | no (armoured blob in the file) |
| RSS feeds | Turn feeds into headings | Reading queue | `org-feed-alist`, `C-c C-x g` | high ([↗](https://orgmode.org/manual/RSS-Feeds.html)) | yes |
| Dynamic blocks | Blocks that regenerate (`clocktable`, `columnview`, `org-collector`) | Living reports | `#+BEGIN: clocktable …` + `C-c C-x C-u` | high ([↗](https://orgmode.org/manual/Dynamic-Blocks.html)) | partial |
| Linter | Report syntax mistakes | Catch broken structure | `M-x org-lint` | low ([↗](https://orgmode.org/manual/Org-Syntax.html)) | n/a |
| Element API | Parse buffer to an AST | Build tooling | `(org-element-parse-buffer)` | high | n/a |
| Protocols | External programs drive Org | Browser capture, `store-link`, `open-source` | `org-protocol://capture?url=…` | high ([↗](https://orgmode.org/manual/Protocols.html)) | n/a |

Note: the manual warns that hard links "are not supported on all systems", and that with `:DIR:`/`:ID:` both present, `DIR` wins, including when inherited ([Attachment options](https://orgmode.org/manual/Attachment-options.html)).

---

## 15. What the manual itself treats as beginner/core vs advanced

Two independent signals: (a) the **Compact Guide** (`orgguide`) — which the Quickstart positions as the step "between this quickstart and the manual" ([Quickstart](https://orgmode.org/quickstart.html)) and which is published alongside the manual as a compact cut; (b) the full manual labels certain sections "Advanced". Comparing the Guide's table of contents to the full manual is the cleanest available proxy for "core", though it is a proxy, not a statement by the maintainers.

**In the Compact Guide (core, taught first):** [Guide TOC](https://orgmode.org/guide/)

- Document structure: headlines, visibility cycling, motion, structure editing, sparse trees, plain lists
- Tables (editor level)
- Hyperlinks
- TODO: basic functionality, multi-state workflow, progress logging, priorities, subtasks, checkboxes
- Tags; Properties
- Dates: timestamps, creating timestamps, deadlines/scheduling, clocking
- Capture, refile, archive
- Agenda: files, dispatcher, weekly/daily, global TODO, matching tags/properties, search, agenda commands, custom views
- Markup; Export: dispatcher, settings, TOC, include, comments, ASCII, HTML, LaTeX, iCalendar
- Publishing; source code; miscellaneous

**Not given their own section in the Guide (advanced by omission):** drawers as a topic, blocks as a topic, TODO dependencies, habits, column view, effort estimates, timers, attachments, RSS, Org Plot, the table spreadsheet/formulas, Beamer, ODT, Texinfo, Markdown, citations, Org Mobile, Org Crypt, protocols, speed keys, org-element/lint, TTY notes, `org-contrib`.

**Explicitly labelled "advanced" in the full manual:** [Table advanced features](https://orgmode.org/manual/Advanced-features.html), [Advanced Export Configuration](https://orgmode.org/manual/Advanced-Export-Configuration.html), [Advanced topics in ODT export](https://orgmode.org/manual/Advanced-topics-in-ODT-export.html), the whole [Hacking appendix](https://orgmode.org/manual/Hacking.html).

**The manual's own framing:** "Org keeps simple things simple. When first fired up, it should feel like a straightforward, easy-to-use outliner. Complexity is not imposed, but a large amount of functionality is available when needed. Org is a toolbox. Many users actually run only a — very personal — fraction of Org's capabilities" ([Summary](https://orgmode.org/manual/Summary.html)).

**Features the manual itself de-emphasises or discourages:**

| Feature | Manual's own position | ↗ |
|---|---|---|
| TODO "type" keywords | "much better served by using tags"; implementation "kept just for backward compatibility" | [TODO types](https://orgmode.org/manual/TODO-types.html) |
| Habits | Requires enabling a module (`org-modules`) | [Habits](https://orgmode.org/manual/Tracking-your-habits.html) |
| Custom date display | Lists four concrete breakages (point placement, S-UP/S-DOWN, ranges, table alignment) | [Custom time format](https://orgmode.org/manual/Custom-time-format.html) |
| Archived-tree export | Only the headline is exported by default | [Internal archiving](https://orgmode.org/manual/Internal-archiving.html) |
| Column view in the agenda | Warns sums can be wrong when the same entry appears twice | [Agenda column view](https://orgmode.org/manual/Agenda-Column-View.html) |
| iCalendar fidelity in general | Manual defers to "capabilities of the destination application" | [iCalendar Export](https://orgmode.org/manual/iCalendar-Export.html) |
| `org-contrib` add-ons | Moved out of the Org repository as of 9.5 | [Installation](https://orgmode.org/manual/Installation.html) |

---

## 16. What Org cannot do at all

Split into "structurally absent" (no amount of config gives it), "explicitly limited" (manual says so), and "works only inside Emacs" (true of the data, false of the derived layer).

**Structurally absent**

| Gap | Evidence |
|---|---|
| Backlinks / bidirectional links | No occurrence of "backlink" in the manual text or its index; [Hyperlinks](https://orgmode.org/manual/Hyperlinks.html) is one-directional. Third-party packages exist precisely to add them ([org-super-links](https://github.com/toshism/org-super-links), [vulpea](https://github.com/d12frosted/vulpea)). |
| A query engine / index over notes | Manual's own ceiling is "(very basic) database capabilities" ([Properties](https://orgmode.org/manual/Properties-and-Columns.html)); agenda work is file scanning with manual speed-up advice ([Speeding Up Your Agendas](https://orgmode.org/manual/Speeding-Up-Your-Agendas.html)). |
| Typed or schema-enforced properties | Properties are strings; only "allowed values" lists exist (`Xyz_ALL`) ([Property Syntax](https://orgmode.org/manual/Property-Syntax.html)). |
| Multi-user editing, locking, or merge | No accounts, no locks, no merge. The only sync story is the Org Mobile file push/pull with manual `FLAGGED` resolution ([Pulling](https://orgmode.org/manual/Pulling-from-the-mobile-application.html)). |
| Referential integrity for links | Nothing prevents dangling links; `C-3 C-c C-w` can duplicate `ID`s by design ([Refile and Copy](https://orgmode.org/manual/Refile-and-Copy.html)); uniqueness of CUSTOM_ID/target/name is the user's job ([Internal Links](https://orgmode.org/manual/Internal-Links.html)). |
| Graph view / relationship browsing | No such feature; exists only in third-party layers ([org-roam](https://github.com/org-roam/org-roam), [vulpea](https://github.com/d12frosted/vulpea)). |
| A single canonical parse for all consumers | The formal syntax is a *draft* spec; independent parsers disagree in practice ([Org Syntax](https://orgmode.org/manual/Org-Syntax.html), [Orgro FAQ](https://orgro.org/faq/)). |

**Explicitly limited (the manual or the source says so)**

| Limit | Quote / location |
|---|---|
| No parentheses in match strings | "Parentheses are currently not implemented." ([Matching tags and properties](https://orgmode.org/manual/Matching-tags-and-properties.html)) |
| Agenda column sums can be wrong | Same entry can appear twice (scheduled + deadline) or parent+child; "the summation in the agenda leads to incorrect results" ([Agenda column view](https://orgmode.org/manual/Agenda-Column-View.html)) |
| Dates clamped to 1970–2037 by default | `org-read-date-force-compatible-dates` ([The date/time prompt](https://orgmode.org/manual/The-date_002ftime-prompt.html)) |
| No code blocks inside comments or fixed-width sections | "Org cannot manage a source code block if it is placed inside an Org comment or within a fixed width section" ([Source code](https://orgmode.org/manual/Working-with-Source-Code.html)) |
| Custom timestamp display breaks editing | Four documented consequences ([Custom time format](https://orgmode.org/manual/Custom-time-format.html)) |
| Only `++` repeaters export as `RRULE` | `org-icalendar--repeater-type`; source `TODO` for `EXDATE` catch-up ([ox-icalendar.el](https://git.sr.ht/~bzg/org-mode/blob/main/lisp/ox-icalendar.el)) |
| iCalendar is export-only | Manual has no import path; diary import is an Emacs facility ([iCalendar Export](https://orgmode.org/manual/iCalendar-Export.html)) |
| Hard links may be unsupported | ([Attachment options](https://orgmode.org/manual/Attachment-options.html)) |
| Encryption covers text, not headline or properties | ([Org Crypt](https://orgmode.org/manual/Org-Crypt.html)) |

**Works only inside Emacs (the plain text survives, the behaviour does not)**

| Derived thing | What a non-Emacs reader sees |
|---|---|
| Fold state, indent mode, headline numbering | Nothing (display-only) |
| Statistics cookies | Whatever number was last written; goes stale silently |
| Table formula results, `#+RESULTS`, clock tables | Last snapshot; no recalculation |
| Agenda, habit graph, urgency ordering | Absent |
| TODO dependencies / `ORDERED` enforcement | Absent; invalid states are representable |
| Column view, effort rollups | Absent |
| Capture templates, keyword sets in init file, agenda files list, refile targets | Absent (config, not data) |
| `attachment:` and `id:` link resolution | Needs the ID/DIR context and an Org-aware resolver |

Recent-change flags: 9.8 rebound `C-c C-x C-v` to `org-link-preview` and updated `org-protocol` bookmarklets for Firefox 133/128.5 ESR; the unreleased 10.0 will auto-refresh in-buffer settings (`#+FILETAGS`, `#+TAGS`, `#+ARCHIVE`, `#+CATEGORY`), which removes a long-standing "press `C-c C-c` after editing keywords" step ([ORG-NEWS](https://orgmode.org/Changes.html)).

**Open feature requests, as a proxy for "still missing"** (sample of the last ~12 months from the [tracker's requests feed](https://tracker.orgmode.org/reports/requests.xml); not exhaustive, and a request being open does not prove it will never be implemented):

| Open request | Gap it points at |
|---|---|
| [org-attach: select multiple files via `completing-read-multiple`](https://list.orgmode.org/CAL1eYuLoMyrrSk+o1ddKHgQeMR5Ny+9TigdRrHjzy2YVW5s6FQ@mail.gmail.com) | Attaching is one file at a time |
| [Allow "independent" parent plain-list checkboxes](https://list.orgmode.org/83baca62-ae63-4647-9c38-71c843b0f96b@app.fastmail.com) | Checkbox roll-up is forced; no opt-out for a parent box |
| [Tracking numerical habits](https://list.orgmode.org/87pl2z28bf.fsf@gmail.com) | Habits only model done/not-done, not quantities |
| [Tracking habits with an alternate calendar](https://list.orgmode.org/87qznaw4sa.fsf@gmail.com) | Habit math is Gregorian-only |
| [Org Babel integration with LSP servers](https://list.orgmode.org/CADXuEe8ysU=XU9JT82HWNrxoob7bRWi2KUf4EZy6x8ix4AqMGQ@mail.gmail.com) | Code blocks get font-lock, not language intelligence |
| [org-agenda: combine Clocked and Closed entries](https://list.orgmode.org/87ldaxub2y.fsf@gmail.com) | Clock and state history are separate, unjoinable streams |

---

## 17. Org syntax vs Markdown, since orgx chose Markdown

Org is *not* Markdown, and the differences are not cosmetic. This matters if orgx wants Org users' muscle memory without Org's parser.

| Concept | Org | Markdown (CommonMark/GFM) | Consequence |
|---|---|---|---|
| Heading | `* H1`, `** H2` (stars at column 0) | `# H1`, `## H2` | Files are not interchangeable; both parse `#` comments differently |
| Emphasis | `*bold*`, `/italic/`, `_underline_`, `+strike+` | `**bold**`, `*italic*`, `~~strike~~` | `_x_` means underline in Org, emphasis in MD ([Emphasis](https://orgmode.org/manual/Emphasis-and-Monospace.html)) |
| Code/verbatim | `~code~`, `=verbatim=` | `` `code` `` | — |
| Link | `[[target][desc]]` | `[desc](target)` | Org also auto-links bare URIs and `<...>` |
| Table | `\| a \| b \|` with `\|-` hlines | `\| a \| b \|` with `\|---\|` | Similar, not identical |
| Block | `#+BEGIN_SRC lang` | ```` ```lang ```` | Org blocks are named and foldable |
| Property | `:KEY: value` in a `:PROPERTIES:` drawer | none | MD has no node metadata |
| TODO | `* TODO x` | none (task lists only) | — |
| Comment | `# text`, `#+BEGIN_COMMENT` | `<!-- -->` | — |
| Escaping | zero-width space recommended | backslash escapes | ([Escape Character](https://orgmode.org/manual/Escape-Character.html)) |

Org does ship a Markdown *export* backend (`ox-md`), and Pandoc plus `org-pandoc-import` handle import in practice ([tools](https://orgmode.org/tools.html)); there is no round-trip guarantee.

---

## Candidate features worth stealing

- **TAB-only fold cycle** (folded → children → subtree) — one key, no modal state, instantly teaches the tree. [Visibility Cycling](https://orgmode.org/manual/Visibility-Cycling.html)
- **Sparse tree**: filter in place, keep ancestor context, no separate results pane. [Sparse Trees](https://orgmode.org/manual/Sparse-Trees.html)
- **In-file TODO keyword sets** (`#+TODO: … | …`) so a project can define its workflow without app config. [Per-file keywords](https://orgmode.org/manual/Per_002dfile-keywords.html)
- **Single-key TODO selection** from `TODO(t)` annotations. [Fast access](https://orgmode.org/manual/Fast-access-to-TODO-states.html)
- **Statistics cookies** `[/]` and `[%]` that roll child completion up to the parent line. [Breaking Down Tasks](https://orgmode.org/manual/Breaking-Down-Tasks.html)
- **Tri-state checkboxes** `[ ]` / `[-]` / `[X]` with hierarchical roll-up. [Checkboxes](https://orgmode.org/manual/Checkboxes.html)
- **`ORDERED` property** for "do these in sequence" without a dependency editor. [TODO dependencies](https://orgmode.org/manual/TODO-dependencies.html)
- **`CLOSED:` timestamp on done**, removed again on reopen. [Closing items](https://orgmode.org/manual/Closing-items.html)
- **Start-vs-due split**: `SCHEDULED` (when I intend to work) vs `DEADLINE` (when it must be done). [Deadlines and Scheduling](https://orgmode.org/manual/Deadlines-and-Scheduling.html)
- **Three repeater semantics**: fixed (`+`), catch-up (`++`), from-completion (`.+`). [Repeated tasks](https://orgmode.org/manual/Repeated-tasks.html)
- **Habit ranges** `.+2d/4d` ("at most every 2 days, at least every 4") plus a consistency strip. [Habits](https://orgmode.org/manual/Tracking-your-habits.html)
- **Agenda restriction lock**: scope any view to the current subtree without reconfiguring. [Agenda Files](https://orgmode.org/manual/Agenda-Files.html)
- **Match string** `+work-boss+PRIORITY="A"` — compact, composable, no query builder UI. [Matching tags and properties](https://orgmode.org/manual/Matching-tags-and-properties.html)
- **Unified agenda filter string** with `/`, `\`, `<`, `=`, `_`, `^`. [Filtering/limiting](https://orgmode.org/manual/Filtering_002flimiting-agenda-items.html)
- **Bulk edit with marks** (`m`, `%`, `B`) for state/tag/schedule/archive/refile. [Agenda commands](https://orgmode.org/manual/Agenda-Commands.html)
- **Capture with `%?` cursor and `%a` source link** so a task remembers where it came from. [Template expansion](https://orgmode.org/manual/Template-expansion.html)
- **Refile with outline-path completion** and "refile and keep". [Refile and Copy](https://orgmode.org/manual/Refile-and-Copy.html)
- **Archive convention** `<file>_archive` plus an `ARCHIVE` tag for in-place hiding. [Archiving](https://orgmode.org/manual/Archiving.html)
- **Column view**: the outline as an editable table with summary types. [Column View](https://orgmode.org/manual/Column-View.html)
- **Clock table with `:scope` and `:block`** — a report language, not a fixed report. [The clock table](https://orgmode.org/manual/The-clock-table.html)
- **`#+TBLFM` column formulas** that live in the file with the data. [Column formulas](https://orgmode.org/manual/Column-formulas.html)
- **`#+STARTUP:` per-file view settings** (fold level, indent, numbering). [Initial visibility](https://orgmode.org/manual/Initial-visibility.html)
- **`C-c C-,` structure templates** for inserting blocks without remembering syntax. [Structure Templates](https://orgmode.org/manual/Structure-Templates.html)
- **iCalendar export with UID reuse from a stable node id.** [iCalendar Export](https://orgmode.org/manual/iCalendar-Export.html)
- **`org-lint`**: a "check my document" command that reports structural mistakes with locations. [Org Syntax](https://orgmode.org/manual/Org-Syntax.html)
- **Browser capture via a single URL scheme** (`org-protocol://capture`) rather than an extension per browser. [Protocols](https://orgmode.org/manual/Protocols.html)
