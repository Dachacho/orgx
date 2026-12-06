# 04 — TUI prior art and terminal constraints

Scope: a survey of terminal note/task/PKM tools (what each gets right, what it gets wrong, with issue-tracker evidence) and a sourced inventory of the terminal's engineering constraints — input, mouse, images, clipboard, hyperlinks, notifications, colour, Unicode width, resize/scrollback, accessibility, rendering performance — followed by a framework comparison and a ranked list of the five hardest problems for a TUI note app. Sourced from project docs, specs, issue trackers and changelogs; blog posts and forum threads are labelled as such. Versions and adoption figures are as of December 2026 and will drift.

---

## A. Prior art

Framework column = what the UI is actually built on, not the language of the tool's scripts. "Editor model" distinguishes: **host** (the app is a plugin inside a real editor), **external** (shells out to `$EDITOR`), **built-in** (ships its own cursor/selection/undo), **read-only**.

| Tool | Lang / framework | Storage | Editor model | What it nails | What it botches |
|---|---|---|---|---|---|
| **Vimwiki** (9.5k★) | Vimscript / Vim | One plain-text file per page; own syntax, Markdown or MediaWiki | Host | Link creation is one keypress on a word (`Enter`), diary, HTML export, per-wiki config ([site](https://vimwiki.github.io/)) | Degrades on big files and modern Vim: slow insertion with folds ([#714](https://github.com/vimwiki/vimwiki/issues/714)), slow markup on large files ([#1458](https://github.com/vimwiki/vimwiki/issues/1458)), Vim9 regression ([#1278](https://github.com/vimwiki/vimwiki/issues/1278)) |
| **Neorg** (7.5k★) | Lua / Neovim, `.norg` | Plain text `.norg` | Host | One format for notes, tasks, time-tracking, slides, export — "learn once" ([repo](https://github.com/nvim-neorg/neorg)) | Install is the product's worst feature: `luarocks` dependency, 105-comment issues thread ([#1342](https://github.com/nvim-neorg/neorg/issues/1342)); 9.0.0 shipped breaking changes ([author's post](https://vhyrro.github.io/posts/neorg-9-0-0/)) |
| **nvim-orgmode** (4.0k★) | Lua / Neovim + tree-sitter | `.org` files | Host | Agenda, capture, refile, clocking, repeaters, archiving in Neovim ([repo](https://github.com/nvim-orgmode/orgmode)) | Notification engine blocks the UI thread ([#1118](https://github.com/nvim-orgmode/orgmode/issues/1118)); startup brittleness ([#1048](https://github.com/nvim-orgmode/orgmode/issues/1048)); now requires Neovim 0.12 |
| **Taskwarrior** (6.2k★) | C++ + Rust (TaskChampion) | SQLite `taskchampion.sqlite3` since 3.0 — opaque, JSON blobs per row ([upgrade doc](https://taskwarrior.org/docs/upgrade-3/)) | External (CLI args, `task edit` → editor) | Urgency scoring, hooks, filters, a real sync model | Perf work still open on large DBs ([#3618](https://github.com/GothenburgBitFactory/taskwarrior/issues/3618)); the 2→3 migration silently produced empty DBs for Arch users ([LWN](https://lwn.net/Articles/969904/)); DB schema is explicitly not an API ([maintainer](https://github.com/GothenburgBitFactory/taskwarrior/discussions/3381)) |
| **topydo** (948★) | Python / urwid (columns) | todo.txt | Built-in (columns mode) + CLI | Dependency, due/start, recurrence tags bolted onto todo.txt; vim keys in columns ([README](https://github.com/topydo/topydo)) | todo.txt is one line per task, so no note bodies ([spec](https://github.com/todotxt/todo.txt)); unicode has always been the sore spot ([#21](https://github.com/topydo/topydo/issues/21)) |
| **todoman** (604★) | Python / click | iCalendar `.ics` in a [vdir](https://vdirsyncer.readthedocs.org/en/latest/vdir.html) | External (CLI + `$EDITOR`) | Standards compliance; CalDAV via vdirsyncer; never destroys unknown fields ([README](https://github.com/pimutils/todoman)) | Not a TUI at all; timestamp storage model still being revised ([#125](https://github.com/pimutils/todoman/issues/125)) |
| **jrnl** (7.4k★) | Python | Plain text, optional AES | External / prompt | Best-in-class capture: `jrnl yesterday: ...` becomes a dated entry ([jrnl.sh](https://jrnl.sh/)) | Unicode correctness still under-tested ([#867](https://github.com/jrnl-org/jrnl/issues/867)); no structure to browse, chronology only |
| **nb** (8.5k★) | Bash | Plain-text files + git; Markdown/Org/LaTeX/AsciiDoc | External (any editor) + local web | Single portable script, git-backed history, `[[wiki links]]`, encryption, bookmarking ([README](https://github.com/xwmx/nb)) | Moving a note breaks incoming links/ids ([#435](https://github.com/xwmx/nb/issues/435)) — the classic stable-id failure |
| **buku** (7.3k★) | Python | SQLite `bookmarks.db` | Interactive CLI shell | Tag+full-text search, import/export across a dozen formats ([README](https://github.com/jarun/buku)) | SQLite makes it a single-writer app: "unable to write to database" ([#863](https://github.com/jarun/buku/issues/863)), lock errors ([#743](https://github.com/jarun/buku/issues/743)) |
| **calcurse** (1.3k★) | C / ncurses | Plain text `apts`, `todo`, `notes` under `~/.calcurse` ([man page](https://calcurse.org/files/calcurse.1.html)) | Built-in forms + `$EDITOR` for notes | Calendar, todos and free notes in one screen; hooks; tiny and fast | Sync is a bolt-on: CalDAV recurrence errors, wrong durations ([#364](https://github.com/lfos/calcurse/issues/364), [#23](https://github.com/lfos/calcurse/issues/23)) |
| **khal** (3.1k★) | Python / urwid (`ikhal`) | vdir / iCalendar | External CLI + `ikhal` TUI | Clean CalDAV story via vdirsyncer; scriptable ([README](https://github.com/pimutils/khal)) | `ikhal` is slow to load and save ([#813](https://github.com/pimutils/khal/issues/813), [#164](https://github.com/pimutils/khal/issues/164)) |
| **glow** (28k★) | Go / Bubble Tea v2 + glamour | None — reads `.md` | Read-only pager | The best-looking Markdown in a terminal; `--pager` mode; works over SSH ([repo](https://github.com/charmbracelet/glow)) | Scrolling is slow ([#247](https://github.com/charmbracelet/glow/issues/247)); less/vim-style search still not merged ([#1042](https://github.com/charmbracelet/glow/pull/1042)) — reading and navigating are different problems |
| **vit** (590★) | Python 3.11–3.15 / urwid | Taskwarrior's store, via the `task` CLI | Built-in TUI | Vim keys, per-column colour, speed — and it advertises **"No mouse"** as a feature ([README](https://github.com/vit-project/vit)) | Redraw/resize bugs in small terminals ([#224](https://github.com/vit-project/vit/issues/224)); Python-version churn breaks installs ([#355](https://github.com/vit-project/vit/issues/355)) |
| **taskwarrior-tui** (2.2k★) | Rust / ratatui | Taskwarrior's store, by shelling out to `task` | Built-in TUI | Fast keyboard triage, calendar view, context menus ([repo](https://github.com/kdheepak/taskwarrior-tui)) | Pathologically slow when the env var it expects is missing ([#534](https://github.com/kdheepak/taskwarrior-tui/issues/534), 17 comments); freezes on WSL paths ([#697](https://github.com/kdheepak/taskwarrior-tui/issues/697)) |
| **dstask** (1.2k★) | Go | Git repo; one YAML file per task, **named by UUID4**, plus a Markdown note ([format doc](https://github.com/naggie/dstask/blob/master/etc/DATABASE_FORMAT.md)) | External (`$EDITOR` for the note) | Git as sync/undo; UUID filenames survive sync conflicts while the user sees a sequential id; only unresolved tasks are loaded, so speed is flat with history ([format doc](https://github.com/naggie/dstask/blob/master/etc/DATABASE_FORMAT.md)) | Recurring tasks still missing after years ([#12](https://github.com/naggie/dstask/issues/12), 24 comments) |
| **tui-journal** (795★) | Rust / ratatui | JSON, SQLite **or** iCalendar `VJOURNAL` ([README](https://github.com/AmmarAbouZor/tui-journal)) | Built-in editor **and** external editor | Backend choice, vim visual mode, clipboard sync | No Markdown rendering/preview ([#604](https://github.com/AmmarAbouZor/tui-journal/issues/604), [#414](https://github.com/AmmarAbouZor/tui-journal/issues/414)); no word wrap ([#365](https://github.com/AmmarAbouZor/tui-journal/issues/365)) |
| **zk** (2.9k★) | Go | Markdown + SQLite index at `.zk/notebook.db` ([docs](https://zk-org.github.io/zk/notes/notebook.html)) | External + `fzf` pickers | Link/backlink graph, templates, LSP, editor-agnostic ([docs](https://zk-org.github.io/zk/)) | Large notebooks get slow ([#734](https://github.com/zk-org/zk/issues/734)); index can drop a note ([#787](https://github.com/zk-org/zk/issues/787)) |
| **taskell** (1.8k★) | Haskell / brick | A single Markdown file | Built-in TUI | Kanban over Markdown, Trello import ([README](https://github.com/smallhadroncollider/taskell)) | **Archived**; last push Oct 2023 ([repo metadata](https://api.github.com/repos/smallhadroncollider/taskell)) — a TUI with a bespoke editing model is expensive to maintain |
| **telekasten.nvim** (1.7k★) | Lua / Neovim + telescope | Markdown vault | Host | Zettelkasten + journal + follow-link, inside Neovim ([repo](https://github.com/nvim-telekasten/telekasten.nvim)) | Inherits telescope's config surface; no notable perf complaints found (absence of evidence, not evidence) |

**Emacs Org-mode** is the baseline everything above is measured against: agenda, capture templates, refile, archive, clocking, `#+BEGIN_SRC` blocks ([Org manual](https://orgmode.org/manual/)). Its constraint is the host: every Neovim tool in the table is a partial re-implementation of it, and each one pays for that in fidelity (no `org-babel`, partial agenda) or in install cost.

**"supernote" could not be verified.** As of Dec 2026 the name returns almost exclusively the Ratta Supernote e-ink tablet; a Node.js terminal note-taker of that name that I recall existing appears to be gone or renamed, and I found no repo, npm package or archive to cite. Treat that row as unavailable rather than as a negative finding.

### Patterns worth carrying forward

1. **Three editor camps, three failure modes.** Host plugins (vimwiki, Neorg, nvim-orgmode, telekasten, zk, nb) get a world-class editor for free but pay in install friction (`luarocks`), breaking changes, and a hard ceiling: the app can never change what typing *means*. Full TUIs (vit, taskwarrior-tui, tui-journal, taskell, calcurse) control the interaction but reimplement selection, undo, wrapping and IME — and that is exactly where their bug lists are longest (tui-journal still has no Markdown render, no word wrap).
2. **Line-oriented formats cannot hold prose.** todo.txt's rule is literally "a single line represents a single task" ([spec](https://github.com/todotxt/todo.txt)); that is why topydo, todoman, Taskwarrior and dstask all need a second file/store for notes. Heading-plus-body is the format that avoids this.
3. **Stable identity is where these tools actually break.** nb's `move` breaks links ([#435](https://github.com/xwmx/nb/issues/435)); Taskwarrior's schema is not a public API ([discussion](https://github.com/GothenburgBitFactory/taskwarrior/discussions/3381)). Any link-by-id design has to survive rename and move, and any cache has to be rebuildable.
4. **Opaque stores buy speed and cost transparency.** buku's SQLite is fast and then locks ([#863](https://github.com/jarun/buku/issues/863)); Taskwarrior's SQLite is reliable and then the 3.0 upgrade lost people's data ([LWN](https://lwn.net/Articles/969904/)). The moment the DB is the only copy, every migration is a data-loss event.
5. **Nobody nails capture + structure + browsing.** jrnl owns capture, Org owns structure, glow owns reading. Each tool's complaint list is the other two thirds of the job.
6. **Shelling out to a CLI per keystroke is a trap.** taskwarrior-tui is "exceptionally slow" when it can't find its data dir ([#534](https://github.com/kdheepak/taskwarrior-tui/issues/534)) — the TUI pays a process spawn per refresh.

---

## B. Terminal engineering constraints

### B1. Latency and input handling

| Mechanism | What actually happens | Source |
|---|---|---|
| Emulator-side delay | kitty adds `input_delay` (default **3 ms**) and `repaint_delay` inside its render loop; both can be tuned down at an energy cost | [kitty performance](https://sw.kovidgoyal.net/kitty/performance/) |
| Esc ambiguity | A lone `Esc` is indistinguishable from the start of an escape sequence, so apps use "fragile timing related hacks"; kitty cites neovim#2035 as the bug class | [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) |
| App-side timeout | Vim's `ttimeoutlen` = ms to wait for a key code or mapping to complete; default `-1`, set to **100** in defaults.vim — i.e. a built-in 100 ms penalty on ambiguous keys | [Vim options](https://vimhelp.org/options.txt.html#%27ttimeoutlen%27) |
| Key repeat | Legacy encoding has no repeat/release distinction; the kitty protocol reports `press`/`repeat`/`release` only when the app opts in (flag `0b10`) | [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) |
| Modifiers | Legacy terminals cannot express `ctrl+shift+i` vs `ctrl+I`, `shift+enter`, `super`, or shifted keys on non-US layouts | kitty protocol "Bugs in fixterms"; [Bubble Tea v2 notes](https://charm.land/blog/v2) |
| Detection | Query current progressive-enhancement flags, then request primary device attributes; a DA reply without the flags means unsupported | [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) |
| Adoption (2026) | kitty, Alacritty, foot, Ghostty, iTerm2, Microsoft Terminal, rio, T1K, plus yazi/aerc; shells: fish, nushell | [kitty protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) |
| Paste | Bracketed paste wraps pasted text in `ESC[200~` … `ESC[201~` (DECSET 2004) so apps can tell paste from typing | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) |
| Paste safety | xterm exposes `allowPasteControls` precisely because pasted bytes may contain control sequences; pasted text is untrusted input | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) |
| IME | Platform-dependent: Windows always on; macOS since 2020; X11 via XIM (needs ibus/fcitx); Wayland needs `zwp_text_input_v3`. Apps see committed text, not preedit | [WezTerm `use_ime`](https://wezterm.org/config/lua/config/use_ime.html) |
| IME + key protocol | "Text associated with key events" is opt-in; a pure text event arrives with key number `0`, and behaviour "depends on the OS, keyboard layout, IME system in use" | [kitty protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) |

What makes a TUI *feel* laggy, in rough order of impact across the sources above: a fixed frame tick faster than the terminal needs (repainting identical cells), a key-timeout on `Esc`, spawning a subprocess per keystroke (taskwarrior-tui #534), re-parsing/re-laying-out the whole document per frame (glow #247), and partial paints without synchronized output (B11). kitty's own claim is that keyboard→screen latency is the metric that matters, and that hardware measurements put kitty and Terminal.app at the front ([kitty performance](https://sw.kovidgoyal.net/kitty/performance/)).

### B2. Mouse

| Fact | Detail | Source |
|---|---|---|
| Modes | X10 (9), normal (1000), button-event (1002), any-event (1003), UTF-8 (1005), **SGR (1006)**, urxvt (1015), pixel (1016) | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) |
| Encoding | Default encodes button/coords as `value+32` in single chars, which caps coordinates and mangles big values; SGR mode (1006) is the sane one | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) |
| Selection conflict | xterm's `mouseProtocol` resource decides whether shift-key presses are *withheld* from the mouse protocol so the terminal can do selection; the default (`false`) withholds them | [xterm manual](https://invisible-island.net/xterm/manpage/xterm.html) |
| Multiplexers | tmux only forwards mouse events when `mouse on`, and then it captures them for its own bindings | [tmux(1)](https://man7.org/linux/man-pages/man1/tmux.1.html) |
| Prior art stance | vit lists "**No mouse**" under features | [vit README](https://github.com/vit-project/vit) |

Contested: whether mouse is worth it. The evidence is not that mouse is hard to implement — SGR mode is simple — but that enabling it takes over drag-select and wheel, which users experience as the terminal breaking. Every app that enables it needs a shift-to-select escape hatch, and multiplexers add a second layer that may swallow it.

### B3. Images

| Protocol | Status Dec 2026 | Source |
|---|---|---|
| **kitty graphics** (APC `G`) | kitty, Ghostty, WezTerm ("Kitty graphics support"), iTerm2 (explicitly implements it); PNG (`f=100`) or raw RGB/RGBA; chunked base64; query with `a=q` | [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/), [WezTerm features](https://wezterm.org/features.html) |
| kitty "Unicode placeholders" | Images anchored to text cells via placeholder codepoints, since kitty 0.28 — the sanest way to keep an image attached to text across scrolling. Adoption is thin: WezTerm's implementation was still an open PR in mid-2026 | [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/), [wezterm#7924](https://github.com/wezterm/wezterm/pull/7924) |
| **Sixel** (DCS) | xterm (on by default since patch 359), foot, WezTerm, Konsole, iTerm2 3.3+, Windows Terminal 1.22+, tmux (compiled `--enable-sixel`), zellij 0.31+; **rejected** by kitty and Ghostty, Alacritty | [arewesixelyet](https://www.arewesixelyet.com/) (community tracker), [WT 1.22](https://devblogs.microsoft.com/commandline/windows-terminal-preview-1-22-release) |
| **iTerm2 inline** (OSC 1337 `File=`) | iTerm2, WezTerm; multipart form added in iTerm2 3.5 because older tmux capped a sequence at 256 bytes | [iTerm2 images](https://iterm2.com/documentation-images.html) |
| Safety of unknown codes | kitty graphics uses APC, and "most terminal emulators ignore APC codes, making it safe to use" | [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/) |

Practical consequence: there is no single protocol. A 2026 app that wants images must probe (`a=q` for kitty, DA1 attribute 4 for sixel) and otherwise fall back to block-character art or an external viewer. Ghostty's maintainers argue *against* sixel precisely to collapse this matrix ([discussion](https://github.com/ghostty-org/ghostty/discussions/2496)).

### B4. Clipboard

| Fact | Detail | Source |
|---|---|---|
| OSC 52 | `OSC 52 ; Pc ; Pd ST`, `Pd` base64; `Pc` selects clipboard/primary/cut buffers; `?` reads back. Gated by xterm's `allowWindowOps` and **disabled by default in xterm** | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) |
| tmux | `set-clipboard` set to `on` or `external` (default `external` since 2.6) plus the `Ms` terminfo capability; works over SSH without X11 forwarding | [tmux wiki: clipboard](https://github.com/tmux/tmux/wiki/Clipboard) |
| tmux security | With `set-clipboard on`, *any* process that can write to a pane can set the system clipboard — same for OSC 52 without tmux | [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard) |
| VTE terminals | GNOME Terminal, XFCE Terminal, Terminator do **not** support OSC 52; some versions print the escape as garbage | [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard) (older data — verify at runtime) |
| kitty | Supports OSC 52 but historically appended instead of replacing; workaround `clipboard_control ... no-append` | [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard) |
| iTerm2 | OSC 52 must be enabled in preferences | [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard) |
| st | OSC 52 supported, but pre-0.8.3 truncated long payloads | [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard) |
| kitty's successor | `OSC 5522` — typed payloads with MIME lists, read *and* write, permission prompts, multiplexer-aware | [kitty clipboard](https://sw.kovidgoyal.net/kitty/clipboard/) |

The screen/tmux story is the crux: nested multiplexers require `set-clipboard on` (not `external`) on the outer layer, `Ms` on every layer, and OSC 52 enabled in the terminal — three independent switches, any of which silently disables copy ([tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard)).

### B5. Hyperlinks (OSC 8)

- Syntax: `OSC 8 ; params ; URI ST`, and `OSC 8 ; ; ST` to close. URI is URI-encoded; `file://` requires a matching hostname or the terminal should refuse ([spec](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)).
- Cells are joined into one link by an explicit `id`, otherwise terminals heuristically merge adjacent same-URI cells — and VTE and iTerm2 use *different* heuristics. Full-screen apps are told to assign explicit ids that survive partial repaints ([spec](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)).
- **There is no way to detect support.** The spec says so outright; unsupported terminals ignore the OSC, so the failure mode is "link silently not a link", not corruption ([spec](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)).
- Limits: VTE and iTerm2 cap the URI at 2083 bytes; VTE caps `id` at 250 bytes; multiplexers are expected to prefix ids per pane to avoid collisions ([spec](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)).

### B6. Notifications

| Protocol | Shape | Who implements it | Source |
|---|---|---|---|
| **OSC 9** | `OSC 9 ; message ST` | iTerm2 (Growl legacy), ConEmu; Ghostty converts invalid ConEmu OSC 9 sequences to this | [iTerm2 escapes](https://iterm2.com/documentation-escape-codes.html), [Ghostty OSC 9](https://ghostty.org/docs/vt/osc/9) |
| **OSC 1337 `Notification=`** | key/value: `message`, `title`, `subtitle`, `image` | iTerm2 only | [iTerm2 escapes](https://iterm2.com/documentation-escape-codes.html) |
| **OSC 777 `notify;title;body`** | urxvt perl extension origin | urxvt, foot, contour, Ghostty, WezTerm | [foot PR](https://codeberg.org/dnkl/foot/pulls/236), [tcell #499](https://github.com/gdamore/tcell/issues/499) |
| **OSC 99** | metadata + payload, separate title/body, ids for updating/closing, support query since kitty 0.36 | kitty (and Ghostty) | [kitty desktop notifications](https://sw.kovidgoyal.net/kitty/desktop-notifications/) |
| **OSC 9 ; 4 ; state ; pct** | taskbar/tab progress bar, not a notification | Windows Terminal (ConEmu compat) | [Microsoft Learn](https://learn.microsoft.com/en-us/windows/terminal/tutorials/progress-bar-sequences) |

Contested: VTE. tcell's 2021 survey says "libvte swallows the escape" for OSC 9/777 ([tcell #499](https://github.com/gdamore/tcell/issues/499)); 2026 tooling lists VTE terminals as OSC 777-capable. Either way, notifications must be probed or feature-detected per terminal, not assumed.

Focus-aware notifications are the terminal's job only if it implements focus reporting (`CSI ? 1004`), otherwise the app must track focus itself ([xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)).

### B7. Colour

| Fact | Detail | Source |
|---|---|---|
| Truecolor detection | `COLORTERM=truecolor` (or `24bit`) is the recommended check; S-Lang does exactly this | [termstandard/colors](https://github.com/termstandard/colors) |
| Why it's unreliable | `COLORTERM` is not forwarded by default over `sudo`, `ssh`, so it can be missing where support exists; the doc's advice is to add it to `SendEnv`/`AcceptEnv`/`env_keep` | [termstandard/colors](https://github.com/termstandard/colors) |
| Better probe | Set a background with `48:2:r:g:b`, then `DECRQSS` (`DCS $q m`) and compare the reply; a reply of `40m` or `0$r` means no truecolor | [termstandard/colors](https://github.com/termstandard/colors) |
| terminfo | 24-bit capability `RGB` since ncurses 6.0-20180121, via `setaf`/`setab` | [termstandard/colors](https://github.com/termstandard/colors) |
| 256-colour fallback | The 256-entry palette is *reprogrammable*, so "256 colours" is not a fixed gamut; mapping truecolor down to it requires a real quantiser, not a truncation | [termstandard/colors](https://github.com/termstandard/colors) |
| Light/dark | `OSC 11 ; ?` returns the background colour; that is the only portable signal, and under tmux it is answered by tmux's idea of the outer terminal, which can be stale | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html), [TDN colors](https://toppk.github.io/revenant/tdn/osc/colors/) |
| Dark/light mode notifications | `CSI ? 996 n` query, `CSI ? 997 ; 1 n` (dark) / `; 2 n` (light); `CSI ? 2031 h` enables unsolicited reports. This is a **Contour extension**, not xterm: xterm answers DECRQM with `0` and never replies to 996 | [Contour spec](https://contour-terminal.org/vt-extensions/color-palette-update-notifications/), [control-codes](https://control-codes.page/modes/color-scheme/) |
| 2031 adoption | kitty 0.38.1+, foot 1.23+, Ghostty, VTE 0.82+, iTerm2 3.6.6+, tmux 3.6; a Sept 2026 automated survey measured 5 of 12 terminals | [terminfo.dev](https://terminfo.dev/modes/mode-2031-color-scheme) (community survey) |
| Opting out | `NO_COLOR` convention (any value disables colour) | [no-color.org](https://no-color.org/) |

### B8. Unicode width: the one that breaks layouts

The terminal is a cell grid; the app and the emulator must agree, per string, on how many cells it occupies. They do not share a database, and the Unicode data changes yearly. kitty's spec is blunt about the consequence: if they disagree, "the entire user interface can be broken, leading to catastrophic failures" ([kitty text sizing](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/)).

| Problem | Detail | Source |
|---|---|---|
| East Asian Width | `W`/`F` = 2 cells, `Na`/`H`/`N` = 1, and `A` (Ambiguous) depends on context/locale — the same codepoint is 1 or 2 cells depending on the user's environment | [UAX #11](https://www.unicode.org/reports/tr11/) |
| Grapheme clusters | "User-perceived characters" are extended grapheme clusters, not codepoints; width must be computed per cluster | [UAX #29](https://www.unicode.org/reports/tr29/) |
| Emoji | ZWJ sequences, flags, skin-tone modifiers and variation selectors (`FE0E`/`FE0F`) change both rendering and width; text vs emoji presentation flips width by one cell | [kitty text sizing](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/), [UTS #51](https://www.unicode.org/reports/tr51/) |
| Combining marks | Zero width, and must attach to the previous cell rather than advance the cursor | [kitty text sizing](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/) |
| Unicode version drift | Width assignments change between Unicode versions, so a client on one database and a terminal on another disagree by construction | [kitty text sizing](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/) |
| Real bugs | ratatui: `Buffer::diff` fails to repaint the orphaned half of a wide glyph ([#2933](https://github.com/ratatui/ratatui/issues/2933), [#2932](https://github.com/ratatui/ratatui/issues/2932)); alacritty: CJK corruption on incremental updates in vim/helix ([#8786](https://github.com/alacritty/alacritty/issues/8786)); Textual: trimming removes trailing CJK ([#6735](https://github.com/Textualize/textual/issues/6735)) | as linked |
| Progress | Windows Terminal 1.22 added grapheme-cluster support and Sixel ([devblog](https://devblogs.microsoft.com/commandline/windows-terminal-preview-1-22-release)); kitty's newer `OSC 66` lets the *client* declare cell width per run ([spec](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/)) — neither is portable yet | as linked |
| Library reality | Even Charm's `bubbles/textarea` ships `grapheme.go`, and Rust's `unicode-width` computes width from East Asian Width (UAX #11) over `char`/`str` — it does no grapheme segmentation for you ([bubbles](https://github.com/charmbracelet/bubbles/tree/main/textarea), [unicode-width](https://docs.rs/unicode-width)) | as linked |

Wrapping breaks because wrapping is a width computation plus a break-opportunity computation (UAX #14), and both must match the emulator's. When they disagree you get a one-cell drift per emoji, which compounds into a corrupt right margin and, in a full-screen app, into every subsequent row being redrawn at the wrong column.

### B9. Resize, alternate screen, scrollback

| Fact | Detail | Source |
|---|---|---|
| Resize signal | `SIGWINCH` ("window resize signal", 4.3BSD) | [signal(7)](https://man7.org/linux/man-pages/man7/signal.7.html) |
| Size query | `ioctl(TIOCGWINSZ)` returns rows/cols; there is no push channel other than the signal | [ioctl_tty(2)](https://man7.org/linux/man-pages/man2/ioctl_tty.2.html) |
| Alternate screen cost | "Saving of lines scrolled off the top of the window is **disabled** until the normal screen is restored" | [xterm manual](https://invisible-island.net/xterm/manpage/xterm.html) |
| Opting out | `titeInhibit` makes xterm ignore the alt-screen switch, explicitly so the full-screen app's output lands in scrollback | [xterm manual](https://invisible-island.net/xterm/manpage/xterm.html) |
| Region scrolling | Scrolling regions (DECSTBM) let an app redraw one region instead of the whole screen — the technique irssi uses, and one reason old TUIs behave better with screen readers | [blind.guru](https://blind.guru/blog/2021-06-25-brick.html) (practitioner, BRLTTY dev) |
| Inline vs full-screen | Inline output (a pager or a `println`-style app) keeps native scrollback and terminal text selection; the alternate screen gives you a fixed canvas at the cost of the above. Bubble Tea v2 makes it a per-view flag (`v.AltScreen = true`), i.e. inline is the default mode | [xterm manual](https://invisible-island.net/xterm/manpage/xterm.html), [Charm v2](https://charm.land/blog/v2) |

Re-wrapping on resize is emulator-specific; I could not find a normative source, and behaviour visibly differs (some reflow wrapped lines, some keep hard breaks). Treat "resize reflows my 10k-line document" as undefined, and treat the app's own layout as the only thing you can guarantee.

### B10. Accessibility

| Finding | Evidence |
|---|---|
| CLIs are not automatically accessible. A CHI '21 study of 12 screen-reader users found CLIs are "unstructured text interfaces", that tables and long output are parsed linearly from memory, and that progress bars/spinners are vocalised as raw Unicode | [Sampath et al., CHI '21](https://dl.acm.org/doi/fullHtml/10.1145/3411764.3445544) |
| For terminal screen readers, **cursor position is the primary focus signal**. Hiding the cursor, or parking it in a corner, destroys usability; brick and vty had to be patched to place an invisible cursor at the locus of focus | [blind.guru](https://blind.guru/blog/2021-06-25-brick.html) |
| Modern TUIs are worse than old ones here because they repaint a 2D grid, and the cursor jumps on every update | [The text mode lie](https://pipedot.org/article/75DZ9) (opinion piece, 2026) and the [HN thread](https://news.ycombinator.com/item?id=48002938) |
| The emulator layer is also at fault: most GPU-rendered terminals don't expose their text to OS accessibility APIs at all, and there is no ARIA-equivalent for terminal cells | [Mitchell Hashimoto, HN comment](https://news.ycombinator.com/item?id=48002938) (forum comment, but from the author of Ghostty) |
| Framework support is nascent: ratatui has an open AT-SPI experiment ([#2739](https://github.com/ratatui/ratatui/pull/2739)) after a closed request ([#2610](https://github.com/ratatui/ratatui/issues/2610)); Textual's accessibility issue is open with no resolution ([#2425](https://github.com/Textualize/textual/issues/2425)) | as linked |
| Colour-only meaning fails high-contrast users; `NO_COLOR` and use of the 16 ANSI colours (which users theme) are the two portable mitigations | [no-color.org](https://no-color.org/), [CHI '21 recommendations](https://dl.acm.org/doi/fullHtml/10.1145/3411764.3445544) |

What TUI apps typically fail at, concretely: (a) no semantic structure at all — headings, lists and links are just styled cells; (b) cursor parked away from focus, or hidden; (c) full-screen repaint into an alternate buffer, which removes the linear scrollback a screen reader user navigates; (d) state communicated only by colour; (e) no plain-text/pipeable equivalent of the same operations.

### B11. Performance: 10k-line documents and incremental redraw

| Technique | Detail | Source |
|---|---|---|
| Immediate-mode + diff | ratatui redraws every frame but `Buffer::diff` produces "a minimal sequence of coordinates and Cells necessary to update the UI" — cost is proportional to *changed* cells, not document size | [ratatui Buffer](https://docs.rs/ratatui/latest/ratatui/buffer/struct.Buffer.html), [rendering guide](https://ratatui.rs/concepts/rendering/) |
| Virtualise | Textual keeps a "spatial map" (100×20 tile grid) so only visible widgets are composed; "the time it takes to figure out which are visible stays relatively constant" from 8 to 1000+ widgets | [Textual: algorithms](https://textual.textualize.io/blog/2024/12/12/algorithms-for-high-performance-terminal-apps/) |
| Composite in segments | Textual treats styled *runs* (segments), not characters, as the primitive, because double-width characters make the grid non-uniform | [same](https://textual.textualize.io/blog/2024/12/12/algorithms-for-high-performance-terminal-apps/) |
| Batch frames | DECSET 2026 (`BSU`/`ESU`) holds rendering until the frame is complete; query with `CSI ? 2026 $ p`. A Sept 2026 survey measured support in all 12 terminals tested; xterm (patch 411) ignores it, which is safe | [spec](https://gist.github.com/christianparpart/d8a62cc1ab659194337d73e399004036), [survey](https://terminfo.dev/modes/decset-2026-synchronized-output) |
| Terminal-side ceiling | kitty measures throughput in MB/s and notes that adding a multiplexer roughly **halves** it; it estimates terminals without synchronized updates would gain "20–50%" by implementing them | [kitty performance](https://sw.kovidgoyal.net/kitty/performance/) |
| Whole-document re-render is the failure mode | glow's "poor scrolling performance" ([#247](https://github.com/charmbracelet/glow/issues/247)) is a Markdown renderer being asked to re-flow per frame | as linked |
| Renderer rewrites are normal | Bubble Tea v2 replaced its renderer with the "Cursed Renderer", modelled on the ncurses algorithm, claimed "orders of magnitude" faster, plus built-in colour downsampling via `colorprofile` | [Charm v2 post](https://charm.land/blog/v2) |

The workable model for a 10k-line document: parse once into a tree, keep layout lazy per node, render only the viewport rows, diff cells, wrap the whole paint in 2026. Anything that touches all lines per frame (syntax highlighting, backlink counts, Markdown re-render) must be cached or made incremental.

---

## C. Frameworks people actually ship with

| | **Bubble Tea** (Go) | **Ratatui** (Rust) | **Textual** (Python) | **notcurses** (C) | **curses/ncurses** (C) |
|---|---|---|---|---|---|
| Current | v2.2.0 (Nov 2026); v2.0 Feb 2026 ([releases](https://github.com/charmbracelet/bubbletea/releases)) | 0.30.2 (Jun 2026) ([releases](https://github.com/ratatui/ratatui/releases)) | 8.2.8 (Jun 2026) ([releases](https://github.com/Textualize/textual/releases)) | 3.0.18 (Dec 2026) ([releases](https://github.com/dankamongmen/notcurses/releases)) | system lib; no release cadence |
| Stars | 46.1k | 23.5k | 37.9k | 4.8k | n/a |
| Model | Elm-style `Model/Update/View`, declarative `View` struct in v2 | immediate mode, you own the loop | retained widget tree + CSS-ish styling, async | direct cell/blitter API, "not curses" | imperative windows/pads |
| Gets you | batteries (bubbles: textarea, list, viewport), colour downsampling, keyboard protocol, clipboard, SSH story via Wish | raw speed, cell diffing, huge widget ecosystem, no GC | widgets, layout, devtools/console, web export | truecolour, images, smooth scrolling, quadrants | ubiquity, zero deps |
| Makes you do | Go module churn (v2 moved imports to `charm.land`), renderer is opinionated | everything: event loop, text input, focus, wrapping — text editing needs [`tui-textarea`](https://github.com/rhysd/tui-textarea) | Python startup cost and interpreter speed; fewer low-level escape hatches | small community, few apps, hand-rolled everything | 1970s API, no truecolour/mouse without extensions |
| Real apps | Crush, Soft Serve, gh-dash, glow ([go.mod](https://github.com/charmbracelet/glow/blob/main/go.mod)) | Yazi, bottom, gitui | Posting, Harlequin, Toolong | demos + `ncls`, `ncplayer`, `nctetris` — no flagship third-party app found | htop, irssi, neomutt, ranger, newsboat, ncdu, calcurse, tmux |

Reading of the table: Bubble Tea is where the *product* velocity is (and it absorbed the hard terminal work — keyboard protocol, clipboard, images, colour — into the framework); Ratatui is where the *rendering* rigour is, at the cost of building an editor yourself; Textual is the fastest path to a complex form-heavy app and the weakest on raw terminal features; notcurses has the best graphics story and almost no ecosystem; curses is for tools that must run everywhere and are willing to look like 1995.

---

## D. The five hardest problems, ranked

1. **Unicode width and wrapping agreement.** Every row on screen depends on the app and the emulator computing the same cell width for the same cluster. They use different Unicode versions, ambiguous-width characters are locale-dependent, emoji change width with presentation selectors, and the failure compounds silently into a corrupted right margin. Evidence: kitty's "catastrophic failures" framing ([spec](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/)), UAX #11 ambiguous width ([UAX #11](https://www.unicode.org/reports/tr11/)), ratatui wide-glyph diff bugs ([#2933](https://github.com/ratatui/ratatui/issues/2933)), alacritty CJK corruption ([#8786](https://github.com/alacritty/alacritty/issues/8786)).
2. **Input fidelity: Escape, modifiers, IME, paste.** You cannot distinguish `Esc` from an escape prefix without a timeout (Vim's is 100 ms), cannot see `shift+enter` or `ctrl+shift+i` on legacy encodings, cannot see preedit for CJK, and must treat paste as untrusted bytes. Evidence: [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/), [`ttimeoutlen`](https://vimhelp.org/options.txt.html#%27ttimeoutlen%27), [WezTerm IME matrix](https://wezterm.org/config/lua/config/use_ime.html), [xterm bracketed paste](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html).
3. **A built-in editor that isn't embarrassing.** Choosing "not `$EDITOR`" means owning cursor motion, selection, undo, multiline reflow, grapheme-aware deletion and IME composition — the exact surface where the prior art is weakest: tui-journal still has no Markdown render or word wrap ([#604](https://github.com/AmmarAbouZor/tui-journal/issues/604), [#365](https://github.com/AmmarAbouZor/tui-journal/issues/365)), and ratatui needs a third-party crate for a textarea ([tui-textarea](https://github.com/rhysd/tui-textarea)). Textual's own write-up on why segments, not characters, are the primitive is the clearest statement of the hidden cost ([Textual](https://textual.textualize.io/blog/2024/12/12/algorithms-for-high-performance-terminal-apps/)).
4. **Clipboard and cross-boundary interop.** OSC 52 is off by default in xterm, absent in VTE, requires a preference in iTerm2, needs three separate switches across tmux layers, and is a security footgun when enabled. Evidence: [xterm](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html), [tmux wiki](https://github.com/tmux/tmux/wiki/Clipboard), [kitty OSC 5522](https://sw.kovidgoyal.net/kitty/clipboard/).
5. **Large documents without flicker or scrollback loss.** Diffing and virtualisation are solved in the abstract (ratatui `diff`, Textual's spatial map), but the alternate screen costs the user their scrollback by design ([xterm manual](https://invisible-island.net/xterm/manpage/xterm.html)), and every repaint-heavy app in the prior art has a performance bug on file ([glow #247](https://github.com/charmbracelet/glow/issues/247), [zk #734](https://github.com/zk-org/zk/issues/734), [khal #813](https://github.com/pimutils/khal/issues/813)).

Accessibility is not in the top five because it is not a *solved-elsewhere* problem — it is unsolved everywhere, by every framework surveyed ([ratatui #2739](https://github.com/ratatui/ratatui/pull/2739), [Textual #2425](https://github.com/Textualize/textual/issues/2425), [CHI '21](https://dl.acm.org/doi/fullHtml/10.1145/3411764.3445544)). It is the sixth problem, and the one with no library to lean on.

---

## Candidate features worth stealing

- Link creation by pressing a key on a word already typed, rather than a modal dialog ([Vimwiki](https://vimwiki.github.io/)).
- Explicit link ids assigned per rendered link so a link survives partial repaints and line wraps ([OSC 8 spec](https://gist.github.com/egmontkob/eb114294efbcd5adb1944c9f3cb5feda)).
- A "capture" flow that is a single command line with an inline date prefix ([jrnl](https://jrnl.sh/)).
- Refiling a node into another node from a list view without opening the document ([nvim-orgmode agenda](https://github.com/nvim-orgmode/orgmode)).
- Repeating/recurring dates with explicit semantics for *cumulate*, *catch-up* and *restart* ([Org manual](https://orgmode.org/manual/Repeated-tasks.html)).
- Declaring text width to the terminal instead of guessing it — the escape hatch when your width table disagrees ([kitty OSC 66](https://sw.kovidgoyal.net/kitty/text-sizing-protocol/)).
- Wrapping every frame in `BSU`/`ESU` to eliminate tearing, with a DECRQM probe ([DECSET 2026](https://gist.github.com/christianparpart/d8a62cc1ab659194337d73e399004036)).
- Putting the cursor on the focused element even when it is not visibly a cursor, so screen readers get a focus signal ([blind.guru](https://blind.guru/blog/2021-06-25-brick.html)).
- Reporting progress in the tab/taskbar with `OSC 9;4` for long index rebuilds ([Windows Terminal](https://learn.microsoft.com/en-us/windows/terminal/tutorials/progress-bar-sequences)).
- Per-task Markdown note pages, so a task can grow into a document without a migration ([dstask](https://github.com/naggie/dstask)).
- A permission-aware, MIME-typed clipboard protocol as the *modern* path with OSC 52 as fallback ([kitty OSC 5522](https://sw.kovidgoyal.net/kitty/clipboard/)).
- Keybinding that never requires `Esc` as a prefix, and a documented 0 ms escape timeout, so nothing feels sticky ([kitty protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/)).
