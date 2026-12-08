# orgx design

> Org-mode's color-coded outline hierarchy × OpenCode's stark focus × native macOS craft.

A calm, utilitarian instrument for thinking — never a web app in a window, never a plugin dashboard. Dark is the flagship; light is its daylight counterpart. The editor is the product, chrome recedes, and color encodes structure rather than decorating it.

**Non-negotiables**

- Keyboard first: every editor action has a key, and the keys for the current context live on the **Reveal line**, never in a tooltip. Overlays show only the keys that drive their own rows.
- Typography carries hierarchy; color echoes it.
- Motion only confirms a state change. Anything in the typing path is 0 ms.
- WCAG AA: body and UI text ≥ 4.5:1, large headings and controls ≥ 3:1. `--ink-dim` is decoration, never copy.
- System fonts, native window chrome, one stylesheet.

## 1. Tokens

Drop these at the top of `src/renderer/src/style.css`. They replace `--paper`, `--dim`, `--root-rule`, `--keycap`, and `--measure`.

```css
:root {
  color-scheme: light dark;

  /* Surfaces (Fountain-Pen light) */
  --canvas: #fcfbf8;
  --sidebar: #f3f1ec;
  --elevated: #ffffff;
  --hover: rgb(28 27 24 / 0.04);
  --active: rgb(28 27 24 / 0.07);
  --scrim: rgb(28 27 24 / 0.18);

  /* Ink */
  --ink: #1c1b18;
  --ink-muted: #59564e;
  --ink-dim: #7a766d;          /* 4.1:1 on the darkest light surface */
  --hairline: rgb(28 27 24 / 0.08);
  --hairline-strong: rgb(28 27 24 / 0.15);
  --keycap-bg: rgb(28 27 24 / 0.05);

  /* Accent */
  --accent: #a63d1f;
  --selection: rgb(166 61 31 / 0.14);

  /* Heading hierarchy (Fountain-Pen inks; levels 5 and 6 share) */
  --h1: #a63d1f;
  --h2: #1f568a;
  --h3: #246148;
  --h4: #5e3d7a;
  --h5: #6b4e4b;

  /* Semantic; badge colors measured on their own tint */
  --todo: #b53a18;
  --todo-tint: rgb(181 58 24 / 0.11);
  --done: #1f6b47;
  --done-tint: rgb(31 107 71 / 0.11);
  --danger: #b82e2e;
  --danger-tint: rgb(184 46 46 / 0.10);
  --link: #17666b;
  --link-rule: rgb(23 102 107 / 0.35);

  /* Layout */
  --measure: 68ch;
  --sidebar-width: 228px;
  --radius-overlay: 10px;

  /* Motion */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --fast: 110ms;

  /* The only permitted shadow */
  --shadow-overlay:
    0 1px 1px rgb(29 28 26 / 0.08),
    0 18px 48px rgb(29 28 26 / 0.18);
}

@media (prefers-color-scheme: dark) {
  :root {
    --canvas: #141413;
    --sidebar: #10100f;
    --elevated: #1c1c1a;
    --hover: rgb(255 255 255 / 0.04);
    --active: rgb(255 255 255 / 0.08);
    --scrim: rgb(0 0 0 / 0.35);

    --ink: #e8e6e1;
    --ink-muted: #9e9a92;
    --ink-dim: #7b776f;        /* 3.8:1 on --elevated */
    --hairline: rgb(255 255 255 / 0.07);
    --hairline-strong: rgb(255 255 255 / 0.13);
    --keycap-bg: rgb(255 255 255 / 0.06);

    --accent: #e0a458;
    --selection: rgb(224 164 88 / 0.18);

    --h1: #e0a458;
    --h2: #7eb0e6;
    --h3: #82c496;
    --h4: #b59be6;
    --h5: #d99595;

    --todo: #e87d5a;
    --todo-tint: rgb(232 125 90 / 0.12);
    --done: #6eb886;
    --done-tint: rgb(110 184 134 / 0.12);
    --danger: #e86c6c;
    --danger-tint: rgb(232 108 108 / 0.12);
    --link: #6ec4c4;
    --link-rule: rgb(110 196 196 / 0.35);

    --shadow-overlay:
      0 1px 1px rgb(0 0 0 / 0.50),
      0 18px 48px rgb(0 0 0 / 0.55);
  }
}
```

- Heading color applies to the heading text only. Body text stays `--ink`.
- The only colored fills are the `TODO`/`DONE` badges and the overdue deadline chip.
- Overdue always pairs color with words: `2d overdue`, `Overdue · Dec 1`.
- Selection uses `--selection`; selected text stays `--ink`; the caret uses `--accent`.
- Focus is a 2px `--accent` `outline` at `outline-offset: 2px`, `:focus-visible` only. The editor is the one exception: its caret is the focus mark.

## 2. Typography & rhythm

- Prose and UI: `-apple-system, BlinkMacSystemFont, system-ui, sans-serif`. Mono for `#`, States, `deadline::`, inline code, and keycaps: `ui-monospace, "SF Mono", "JetBrains Mono", monospace`. No loaded fonts, no `-webkit-font-smoothing`: native smoothing keeps stroke weight and contrast intact.
- Body 16px, line-height 1.6, measure 68ch. Headings line-height 1.3. Dates, counts, and deadlines use `font-variant-numeric: tabular-nums`.
- Editor column centered with at least 32px horizontal breathing room and `padding-bottom: 45vh`, so typing never meets the window edge.
- Chrome 13px/1.35, sidebar rows included. Keycaps 11px. Metadata 12px.
- Inline **Title** above the editor: 1.75rem, 700, tracking −0.025em. **Daily Document** subtitle: date in muted mono, 12px, tabular.
- Paragraph breaks stay blank lines in the buffer; no paragraph margins, so every line keeps the same rhythm and the caret never lands off-grid. No justification, no centering.
- Headings get `text-wrap: balance`; prose gets `text-wrap: pretty`.

| Level | Size | Weight | Tracking | Space above | Space below |
| --- | --- | --- | --- | --- | --- |
| `#` | 1.35rem | 700 | −0.02em | 1.25em | 0.4em |
| `##` | 1.15rem | 650 | −0.015em | 1em | 0.35em |
| `###` | 1.02rem | 600 | normal | 0.75em | 0.3em |
| `####`–`######` | 0.95rem | 600 | normal | 0.6em | 0.25em |

Apply these as padding on the heading line, never as margins. Space above is always at least twice the space below. Levels 4–6 share one size; level 4 is violet, levels 5–6 are rose, and only the hash count separates 5 from 6. Below `###`, color and the rail carry the level; size stops shrinking so deep Nodes stay readable.

**Hanging `#` rail.** Keep hashes as editable buffer text and wrap the run in a decoration, never a widget that hides source: `display: inline-block; width: 6ch; margin-right: 0.5ch; text-align: right;` mono 400, `--ink-dim`. A level-1 `#` sits at the right edge of the rail, so every title begins on the same left rail. No second gutter, no indent guides.

## 3. Window & layout

Electron window:

```ts
titleBarStyle: 'hiddenInset',
trafficLightPosition: { x: 16, y: 16 },
backgroundColor: '#141413' // '#fcfbf8' in light
```

- A 48px top strip is the drag region (`-webkit-app-region: drag`). Every control inside it is `no-drag`. No custom title text, no fake traffic lights.
- **Sidebar** is `--sidebar-width` (228px), `--sidebar`, 1px `--hairline` right edge, 48px top clearance for traffic lights. Starts collapsed; the choice is remembered. No canvas gutter — the hairline is the separation.
- Sidebar sections: `TODAY`, `AGENDA`, `DOCUMENTS`. Labels are 11px, uppercase, 0.06em tracking, `--ink-muted`. Rows are 28px, 13px, 12px inset, 4px radius; hover `--hover`. The current row is `--active` fill with `--ink` at 600, and nothing else. Titles truncate with ellipsis.
- Sidebar toggle: 24×24 hit area, 14px hairline icon, `--ink-muted`, in the top strip. Shortcut `⌘\`.
- **Editor canvas:** centered 68ch column, 24px top padding. Inline Title line, hairline divider only on hover/focus, then CodeMirror. No boxed title input, and nothing in the file repeats the Title. An editable Title renames the Document once on commit (`↵` or blur), never per keystroke; the Daily Document's date Title is read-only.
- **Backlinks** sit below editor content, separated by `--hairline`. Collapsed by default; header `BACKLINKS 3` in 11px uppercase tracked mono with the chevron on the left. Rows show source Title, Node heading, and a one-line snippet.
- **Reveal line:** 36px, top `--hairline`, 12px, `--canvas`. Left: save state. Right: 3–4 keycap hints. Transient notices replace the hints, clear on the next keystroke or after 4s, and never wrap: truncate hints at narrow widths. Unavailable actions are absent, never shown disabled.
- At the Daily Document's read-only Title, clicking puts a one-line explanation on the Reveal line, not a dialog.
- Only the editor, Agenda, and overlay lists scroll; the window and sidebar never do.

## 4. Components

### Outline & folding

- Fold chevron: 12×12 inline SVG, 1.5px stroke, `currentColor`, 24×24 hit area. Open: points down in `--ink-muted`, hover `--ink`. Folded: points right in the heading level's color. Fold/unfold is instant, no rotation. `Alt+←` folds the Node under the caret, `Alt+→` unfolds it (`Tab` / `Shift+Tab` demote and promote).
- Folded placeholder: `··· 12 lines`, inline pill, mono 11px, `--ink-muted`, `--elevated`, 1px `--hairline`, 999px radius, `1px 7px` padding; click unfolds. Use the middot character, never an emoji. Fold state is never written to the Document.

### State & deadline (#5)

- State badge: mono 11px / 600, 0.02em tracking, `1px 6px` padding, 4px radius, text `--todo`/`--done` on `--todo-tint`/`--done-tint`. Click or `⌘↵` promotes a plain heading to `TODO` and toggles `TODO ↔ DONE` as one undo step with the caret unmoved (removing a State remains plain-text editing). `⌘↵` follows a Link only when the caret is inside `[[ ]]`; otherwise it toggles the State of the Node holding the caret.
- Off the caret line the badge is a widget; on the caret line the raw keyword is visible and editable. Both occupy identical metrics so nothing shifts.
- A `DONE` heading's text switches to `--ink-muted` with a subtle 1px `--ink-dim` strikethrough on the title text only; the `#` rail, `DONE` badge, deadline chip, and closed chip stay crisp. No opacity on any of them.
- Closed chip (`closed:: YYYY-MM-DD`): an explicitly closed `DONE` Task carries `closed:: YYYY-MM-DD` in its property block. Off-caret, the raw `closed::` line collapses like `deadline::` and draws a quiet inline `Closed Dec 8` chip (same mono 11px tabular `--ink-muted` / 1px `--hairline` styling as the deadline chip) after the title/deadline. Reopening `DONE → TODO` removes `closed::` in the same undo step. `⌘↵` and badge click in the editor stay strictly `TODO ↔ DONE` (never a 3-way cycle).
- Deadline chip: mono 11px, tabular, `1px 6px` padding, 4px radius, `--ink-muted`, 1px `--hairline`. Off-caret: `Dec 1`, or `Dec 1, 2027` outside the current year. Overdue: `Overdue · Dec 1` in `--danger` on `--danger-tint`. Setting or updating a deadline on a plain heading promotes it to `TODO` in the same undo step; `DONE` Tasks stay `DONE`. A parseable deadline draws the chip inline at the end of the heading line, 8px after the title; the raw `deadline:: 2026-12-01` line stays in the buffer, byte for byte, but is collapsed while the caret is elsewhere. It reappears the moment the caret enters it.
- Clicking the chip or `⌘D` opens a one-line inline date input at the end of the heading line, mono 13px, hairline underline, placeholder `dec 1, tomorrow, next friday`; the raw line stays collapsed while the input is open. `↵` commits; `Esc` cancels; invalid input writes nothing and reports on the Reveal line.
- `↵` at the end of a heading that owns properties starts the body on a fresh line below the whole property block, so `deadline::` and `id::` stay attached to the heading. A heading without properties, or a caret anywhere else, keeps ordinary Enter.
- An unparseable deadline (`deadline:: someday`) is never collapsed or turned into a pill: its raw line stays visible with a dotted `--danger` underline (`.cm-deadline-invalid`, `data-parseable="false"`). `⌘D` still opens the input prefilled with the raw value so it can be fixed or cleared.
- The inline input is never a modal and never a second form.

### Links & Backlinks (#7)

- `[[Title]]` uses `--link` with a 1px underline in `--link-rule` at 2px offset. The `[[` and `]]` brackets are `--ink-dim`. Hover moves the underline to `--link`; no layout shift.
- Off the caret line, a click follows the **Link**; on the caret line, `⌘↵` or `⌥`-click follows, while a plain click places the caret. Unresolved Links keep `--danger` with a dotted underline; following one creates the target Document immediately, with no confirm dialog.
- Backlinks use the same row rhythm as sidebar rows. Snippets are `--ink-muted`, one line, ellipsis. Clicking a Backlink pushes the current position onto the back stack; `⌘[` returns.

### Overlays — `⌘K`, `⌘F`, `⌘N` (#6, #9)

One shell for all three:

- Anchored at `top: 14%`; `width: min(560px, calc(100vw - 48px))`; `--elevated`; 1px `--hairline-strong`; 10px radius; `--shadow-overlay`.
- Backdrop `--scrim`, no blur. The overlay appears in 110ms with opacity and `scale(0.985 → 1)` only.
- Input bar 48px: 15px, transparent, no border, `--ink-muted` placeholder, accent caret. No header, no close button, no icon unless it clarifies.
- Rows 32px, 13px, 6px inset, 4px radius. `↑`/`↓` move the active row, which is `--active` in 0ms — no fade, no slide, no scale. Right side: result type at 11px `--ink-muted`, then a monospace keycap (`↩`, `Esc`) in `--keycap-bg` with a 1px hairline and `--ink-muted` text.
- List max-height 50vh and scrolls inside itself; the input stays fixed.
- `⌘K`: when empty, show recent Documents newest first, excluding the current one; typing fuzzy-matches Document Titles and Node headings. `↵` opens; a no-match query offers to create `<query>.md`.
- `⌘F`: results show Document Title, heading path, and matching snippet. Paths and snippets are `--ink-muted`; the match is `--ink` on `--selection`, not a bright highlight.
- `⌘N`: a single input line and nothing else. When the typed text contains a parseable date, it promotes the captured Node to `TODO` (matching `⌘D`), preserving an explicit `DONE` if typed, and showing live `TODO`/`DONE` and `Dec 11` badges inside the input bar on the right (mono 11px, 4px radius) before `↵` is pressed. Explicit `TODO` without a date creates an undated Task; plain text without a date creates a plain Node. No date badge for partial or invalid dates. `↵` appends to today's Daily Document and restores exact prior focus and scroll; `Esc` writes nothing.
- `Esc` closes any overlay and returns focus to the editor. Tab cycles inside an open overlay and cannot leave it. The shell is `role="dialog"` with `aria-modal="true"`.

### Agenda (#8, #15)

- Full canvas, centered 68ch column, 48px top padding. Heading `Agenda` in the same 1.75rem Title style, paired with two quiet inline tabs: `Open` (default) and `Done N` (clickable and keyboard-switchable). No cards, no calendar grid.
- **`Open` tab** section headers: uppercase, 11px mono, 0.08em tracking, `--ink-muted`, 24px top margin. Order: `OVERDUE`, `TODAY`, `NEXT 7 DAYS`, `LATER` (Tasks dated >7 days out, nearest first), `UNDATED`, then conditional `NEEDS FIX`. Empty active sections and `DONE` Tasks stay out of `Open`. Hand-edited stateless dated headings stay surfaced in `Open` with the `—` one-click promoter.
- **`Done N` tab**: dedicated view for all unclosed `DONE` Tasks (any `DONE` Task carrying `closed::` is settled and hidden from Agenda completely). Rows render muted with subtle strikethrough; clicking a row jumps to the Node, clicking the `DONE` badge reopens it to `TODO` in place, and clicking the quiet `Close` action at the right of the row writes `closed:: YYYY-MM-DD` and clears it from Agenda. When `N > 0`, a quiet `Close all` text button sits at the right of the tab bar to close every unclosed `DONE` Task in one step.
- Row grid: state badge, deadline (mono 11px tabular), Node heading (14px, 1fr), Document Title (12px `--ink-muted`, right, ellipsis), plus the quiet `Close` action on `Done` rows. 32px row height; hover `--hover`; keyboard selection `--active` plus a full 1px `--accent` outline; all instant.
- Overdue rows add `2d overdue` in `--danger` beside the date, on top of color.
- Clicking the state badge toggles `TODO ↔ DONE` in place (and promotes stateless dated rows to `TODO`). Clicking the row jumps to the Node and pushes Agenda onto the back stack. `↑`/`↓` select, `←`/`→` or `1`/`2` switch tabs, `↵` jumps, `C` closes the selected `Done` row (`⇧C` closes all), `Esc` returns.
- Empty state is one line: `No open Tasks. Capture one with ⌘N.` in `Open` (or `No dated Tasks. Capture one with ⌘N.` when no Tasks exist at all), and `No finished Tasks waiting to be closed.` in `Done`. No illustration.
- `NEEDS FIX` lists Nodes with unparseable `deadline::` values, raw value in mono, linking straight to the Node.

### Save & external-edit banner (#4)

- Save state lives only on the Reveal line. Left: a 6px `--done` dot and `Saved` in `--ink-muted`, or a `--danger` dot and persistent `Not saved — <reason>` in `--danger`. Never `Synced`, never a spinner, never a save button.
- A clean buffer reloads silently on external change and keeps caret and scroll sensible.
- A dirty buffer gets a calm inline bar above the editor, below the Title: `--elevated`, a full 1px `--danger` border, `10px 12px` padding, 4px radius. Text 13px: `File changed on disk`. Actions at right are plain text buttons: `Reload from disk` in `--danger`, `Save as copy` in `--ink-muted`. Never a modal; the banner disappears only after a successful reload, copy, or save.

### First run & states (#10)

- `welcome.md` is a normal Document: no modal, no tour, no special styling. It appears in the sidebar and recent Documents, never opens over today's Daily Document, and is never recreated after deletion.
- Empty Workspace: the same calm canvas, caret ready, no empty-state card. Empty Agenda: one line, as above. Empty search: the create offer, never a dead `No results`.
- Loading: none. Reads are local, the editor keeps its last frame, and a rebuilding Index falls back to a substring scan. Never a spinner, skeleton, or progress bar.
- Errors: one line on the Reveal line in `--danger`, naming the file and the recovery; the buffer is never discarded, and save failures persist until resolved.

## 5. Motion

| Action | Timing |
| --- | --- |
| Keystroke, caret, fold/unfold, State toggle, deadline commit, palette row selection, Agenda navigation | 0 ms |
| Sidebar toggle, overlay enter, hover, banner appearance | 110 ms `--ease-out` |

- No motion delays input or navigation; no spring, bounce, overshoot, or parallax. Under `prefers-reduced-motion: reduce`, all durations are 0 ms and `scroll-behavior: auto`.

## 6. Never

- Gradients, glow, neon, glassmorphism, backdrop blur.
- Any shadow besides `--shadow-overlay`.
- Card soup: no rounded cards for sidebar items, results, Agenda rows, or Backlinks.
- Borders thicker than 1px except the 2px focus ring.
- Bars down one side of a row; selection and alerts use a fill, a full border, or a leading mark.
- Emoji as icons; raw Unicode fold arrows (`▾`, `▸`); icon fonts.
- Modals, `alert`/`confirm`/`prompt`, sheets, drawers, wizards, onboarding tours.
- Spinners, skeletons, progress bars, artificial latency, save buttons, `Synced`.
- Toast stacks, snackbars, notification badges; transient notices belong on the Reveal line.
- Hover scale, bouncing panels, animated gradients, letter-spaced body copy, centered or justified paragraphs.
- A pure-black canvas, a pure-white page canvas (`--elevated` may reach `#fff`), more than four hints on the Reveal line, or `outline: none` without a visible replacement.
- Hover-only actions, color-only status, purple as emphasis (violet belongs to heading level 4 only).

## 7. Accessibility & platform

Measured against the composited background, not the raw token:

| Pair | Light | Dark |
| --- | --- | --- |
| `--ink` / `--canvas` | 16.6:1 | 14.8:1 |
| `--ink-muted` / `--canvas` | 7.1:1 | 6.6:1 |
| `--ink-dim` / lowest surface | 4.0:1 | 3.8:1 |
| Heading levels 1–5 | 6.1–8.4:1 | 7.1–9.3:1 |
| `TODO`, `DONE` on their tints | 4.8–5.3:1 | 5.1–6.4:1 |
| `--danger` on `--danger-tint` | 5.0:1 | 4.7:1 |
| `--link` / `--canvas` | 6.4:1 | 9.1:1 |
| `--accent` focus ring | 6.1:1 | 7.8:1 |

- `--ink-dim` never carries copy; it marks the hash rail and decorative rules only. Under `prefers-contrast: more`, promote hairlines to `--hairline-strong` and `--ink-dim` to `--ink-muted`.
- Every focusable control outside the editor shows the accent ring; overlay focus is trapped and returned on close; `Esc` always exits. The editor's caret and selection are its focus mark.
- Hit areas are at least 24×24 even when the visual is 12px. Text uses `rem`/`em`; no fixed heights around text.
- Let macOS draw overlay scrollbars; `color-scheme` keeps native controls in step. Selection is allowed in the editor, disabled on chrome. The Reveal line's save state and notices use `aria-live="polite"`.
- Usable at 200% zoom with the keyboard alone, in both themes.

## 8. Implementation map

- One stylesheet: `src/renderer/src/style.css`. No framework, Tailwind, CSS-in-JS, external fonts, or icon packages. Inline SVG only, 1.5px stroke, `currentColor`.
- Preserve the existing editor hooks: `.cm-outline-hashes`, `.cm-outline-heading`, `.cm-outline-level-N`, `.fold-marker`, `.cm-foldPlaceholder`. Add `.state-badge`, `.deadline-chip`, `.cm-deadline-invalid`, `.cm-link`, `.overlay`, `.overlay-row`, `.agenda-row`, `.banner`.
- Keep old token names as aliases for one migration step. Theme follows system `prefers-color-scheme`; a future manual switch mirrors the same values under `[data-theme="dark"]` / `[data-theme="light"]`, never a second palette.
- Check every UI change in both themes, at 100%, 125%, and 200% zoom, with the keyboard alone. `npm run verify` stays green.
