# 06 — Editing feel: what can be measured

Scope: the moment-to-moment feel of typing in a note app — latency, typography, caret and scroll behaviour, motion, sound, colour, and the gap between being fast and feeling fast. Numbers are given with the method and the measurer. Vendor benchmarks are labelled as vendor benchmarks; practitioner writing is labelled as practitioner writing. Everything is dated because this field drifts. Conclusion up front: most of "feel" is measurable, and the measurable part is almost entirely *absence of interference*, not added delight.

**Confidence note.** The latency literature is strong on thresholds and weak on modern Electron apps: the best public editor benchmarks are 2015 (Fatin), 2017 (Luu) and a 2026 vendor benchmark (Peeknext). Typography has good controlled studies for line length and leading, and essentially none for "which font feels nice". Caret behaviour, typewriter scrolling and focus dimming are documented as *features* by the apps that ship them, not as *findings*; I say so where that is the case. Where I found no study, I write "no controlled evidence found" rather than inventing a consensus.

---

## 0. The "fun" hypothesis

The brief says the core loop should be "simple and fun". Those are two different claims and the evidence supports them very unevenly.

| Claim | What the evidence actually shows | Verdict |
|---|---|---|
| Fast feels good | The editors praised specifically for feel describe it in latency and frame-budget terms, not in features: Sublime's "we do less" ([Bond, 2021](https://wbond.net/thoughts/building_a_high_performance_text_editor)), Zed's "so responsive it almost disappeared" ([Zed, 2023](https://zed.dev/blog/videogame)), Panic's "fun, but not at the expense of power" ([nova.app](https://nova.app/)) | Supported, and measurable |
| Delight features make it fun | The writing apps that ship typewriter sounds and focus dimming ship them **off by default**, opt-in and remembered ([Calmly](https://www.calmlywriter.com/help/focus-and-appearance/typing-sounds/), [FocusWriter](https://opensource.com/article/20/12/focuswriter)) | Supported as *opt-in ornament*, not as core loop |
| Fun is a stable target | Auditory reward habituates: repeated sounds lose both perception and attention-shift ([CHI 2019, repetition suppression](https://doi.org/10.1145/3290605.3300743)); continuous UI sounds "fade into the background of consciousness" ([Brewster, ch. 12](https://www.dcs.gla.ac.uk/~stephen/papers/Brewster_Chapter_12.pdf)) | **Contradicted** — novelty decays, friction does not |
| More animation = more polished | Apple: "generally avoid adding motion to UI interactions that occur frequently" ([HIG Motion](https://developer.apple.com/design/human-interface-guidelines/motion)); NN/g: at 500 ms animation "starts to feel like a real drag" ([Laubheimer, 2020](https://www.nngroup.com/articles/animation-duration/)) | **Contradicted** for the core loop |

**Plain reading.** "Fun" is doing two jobs in that sentence. One is *flow* — nothing between the thought and the characters, which is Nielsen's direct manipulation and is measurable to the millisecond. The other is *delight* — novelty, sound, motion — which habituates, is the first thing users turn off, and in the case of animation directly adds latency to the thing they do most. The rest of this document is about the first job. If you optimise the second job you will build a toy that tests well for a week.

The honest reframe: **the target is not "fun", it is "uninterrupted"**. "Fun" is what users report when that is achieved. Optimise the worst keystroke, the worst scroll, the worst file open — then let them call it fun.

---

## 1. Latency

### 1.1 Thresholds, and what they actually measured

| Threshold | Claim | Who measured, how | Consequence for a keystroke |
|---|---|---|---|
| ~2 ms | Simple-task latency is perceptible | Luu, citing empirical work; high-speed camera studies ([Luu, 2017](https://danluu.com/input-lag/)) | Perception can resolve it, but no keyboard-to-display chain reaches it; not a useful target |
| 50 ms | "Feels immediate"; the processing budget inside a 100 ms response | Google RAIL, derived from Nielsen ([web.dev/rail](https://web.dev/articles/rail)) | Handle the key in ≤50 ms so it can paint by 100 ms |
| **~100 ms** | Limit for "the user feels the system is reacting instantaneously"; below this the outcome feels caused by the user | Nielsen, *Usability Engineering* 1993, restated 2014 ([NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)) | The practical target: character on screen within 100 ms of keydown |
| ~100 ms | Perceptual fusion: two stimuli inside one perceptual cycle (~100 ms, range 50–200 ms) fuse; "if you used a text editor that took longer than T_p response time to display each keystroke, you would notice" | Card, Moran & Newell's Model Human Processor, summarised in [Calvin CS300 notes](https://cs.calvin.edu/courses/cs/300hci/24fa/assets/readings/human_abilities/) | The 100 ms figure is biological, not a design convention |
| ~250 ms | "If a user operates a control and nothing appears on the display for more than approximately 250 msec, she is likely to become uneasy, to try again" | Raskin, *The Humane Interface*, ch. 4 ([full text](https://flylib.com/books/en/4.378.1.28/1/)) | The "did it register?" threshold — worse than slow, because it causes repeat input |
| 1 s | Flow of thought stays uninterrupted; beyond it the user feels the computer is working | Nielsen 1993/2014 | Applies to actions (open note, switch document), not keystrokes |
| 10 s | Attention leaves the task | Nielsen 1993/2014 | Only relevant to indexing / import |
| 150 ms | Average interval between keys for "relatively fast" typing (minimum ~40 ms) — about 80 wpm | Fatin, Typometer methodology, 200 keystrokes per run ([Fatin, 2015](https://pavelfatin.com/typing-with-pleasure/)) | At >150 ms per keystroke, latency exceeds the gap between keys, so keystrokes overlap and the user types blind |

**Where typing "feels wrong".** There is no single cliff. Three regimes, from the same sources:

- **≤50 ms of handler work:** reads as direct manipulation. The character is yours.
- **50–100 ms to paint:** still "instant" by Nielsen's definition, but you are at the edge; at 100 wpm the user is producing a key every 120 ms, so a 100 ms delay is most of the interval.
- **>150 ms sustained, or >200 ms at p95:** the user is typing ahead of the display. This is the regime users describe as "laggy", and it is where correction behaviour changes: delayed visual feedback degrades typing accuracy and increases errors even when the user does not consciously notice the delay ([Fatin, 2015](https://pavelfatin.com/typing-with-pleasure/), citing typing-research literature).

**Mean is the wrong statistic.** Luu's terminal measurements show every terminal reaching perceptible latency at the 99.9th percentile even when the median is ~5 ms ([Luu](https://danluu.com/term-latency/)). Peeknext formalises it as "tail spread = P95 − median"; VS Code on a 753k-line file measures 27.9 ms median but **171.9 ms P95**, a 144 ms spread ([Peeknext, 2026](https://peeknext.com/use-cases/zero-latency-typing/)). A user does not experience the median; they experience the stall.

### 1.2 What editors praised for feel actually do

| Editor | What they say the mechanism is | What was measured |
|---|---|---|
| **Sublime Text** | "At our core, we do less" — custom UI toolkit, static layout engine, pre-allocated vectors, arenas, interned strings, no async in the UI ([Bond, 2021](https://wbond.net/thoughts/building_a_high_performance_text_editor)) | 8.2 ms average on an empty file, Windows 7, 2015 (GVim 0.9 ms, Atom 49.4 ms) ([Fatin](https://pavelfatin.com/typing-with-pleasure/)); 20.2 ms median / 30.4 ms P95 on a 753k-line file, 2026 ([Peeknext](https://peeknext.com/use-cases/zero-latency-typing/)); GPU glyph batching cut frame time 52 ms → 3 ms ([Sublime, 2021](https://www.sublimetext.com/blog/articles/hardware-accelerated-rendering)) |
| **Zed** | GPU-rendered UI (GPUI), 120 Hz, "common actions within one or two frames… about 8 to 16 ms", "especially true for typing" ([GPUI profiling, 2025](https://yara.blue/posts/gpui_profiling/)); goal of ≤4 ms full-window redraw on M1 ([Zed Weekly #29](https://zed.dev/blog/zed-weekly-29)) | 43.2 ms median / 57.3 ms P95 on a 753k-line file, 2026 ([Peeknext](https://peeknext.com/use-cases/zero-latency-typing/)) — i.e. the frame budget is met, the file-size stress is not |
| **Nova** | Wrote its own text layout manager after bugs in Apple's; fully native ([Panic, quoted on HN](https://news.ycombinator.com/item?id=24495330)) | Fast on normal files; "performance drops noticeably" on a 2 MB / 50k-line file and on a 109 MB / 450k-line file, and disabling syntax highlighting "didn't help it much" ([review, 2020](https://coyotetracks.org/blog/panic-nova/)); 101 MB RSS vs VS Code 355 MB |
| **Obsidian** | Electron + CodeMirror; user-configurable text/UI/mono fonts, 16 px, line-height 1.5 ([docs](https://docs.obsidian.md/Reference/CSS+variables/Foundations/Typography)) | Not benchmarked officially; long forum trail of typing lag that scales with note size (2,500 words onward in one report) and vault size ([forum](https://forum.obsidian.md/t/laggy-typing/51444), [forum](https://forum.obsidian.md/t/slow-typing-to-mars-and-back/66543)); Electron 37 regression in 1.9.10 ([forum](https://forum.obsidian.md/t/obsidian-1-9-10-is-slower-lags-choppy-electron-37/104728)) |
| **VS Code** | Electron; rAF-batched rendering, with a 2022 PR adding a "render immediately when typing" path that bypasses the batch for text input ([PR #164192](https://github.com/microsoft/vscode/pull/164192)) | 26 ms on an empty file, 50–60 ms with code loaded, 2020 (user-reported, [issue #27378](https://github.com/microsoft/vscode/issues/27378)); 32.9 ms vs MacVim 37.5 ms on a 240 Hz display, 2023 (user-reported, same issue) |

**Two readings of this table.** The first: the fastest editors own the whole stack, or at least the text layout. The second, more useful: **Electron is not the reason Electron editors feel slow.** VS Code at 26–33 ms is inside one to two frames, comparable to a native editor on the same box. What kills Obsidian in the forum reports is document size and vault size — app-level work — which is exactly the thing a note app can bound.

### 1.3 Where the milliseconds go

| Layer | Typical cost | Source / method |
|---|---|---|
| Keyboard scan + debounce + USB poll + transfer | **8–22 ms, average ~14 ms** | Fatin's component model (1 kHz matrix scan, ~7–12 ms debounce, 125 Hz USB poll); Luu's measured 15–60 ms keypress-to-USB across 20 keyboards |
| OS event → app handler | <1 ms unloaded; unbounded under load | Fatin; Luu's tail measurements under compile load |
| **App: parse, highlight, layout, paint** | **0.9 ms (GVim) to 49.4 ms (Atom), same hardware** | Fatin, 2015. The only layer with no upper bound |
| Frame quantization | 0–16.7 ms at 60 Hz; 0–8.3 ms at 120 Hz | Arithmetic from refresh rate; RAIL |
| Compositor / buffering | Up to ~2 buffered frames — 90 ms at 24 Hz vs 18 ms predicted | Luu's refresh-rate experiment: "latency equivalent to 2 buffered frames" |
| Display | ~12 ms average (8 ms refresh + 4 ms pixel response) | Fatin |

**Arithmetic floor.** Keyboard 14 + half a frame 8 + display 12 ≈ **34 ms at 60 Hz** with zero app cost; ~30 ms at 120 Hz. So a 100 ms target leaves roughly 60–65 ms for everything you control. That is the budget, and it is generous — until a 2,500-word note makes the app spend 200 ms re-highlighting on every keystroke.

**The dominant term is yours.** On identical hardware, Atom's 49 ms vs GVim's 0.9 ms is 48 ms of application work. Nothing about the OS, the keyboard or the monitor explains it.

### 1.4 Measuring it in an Electron app

Four levels, cheapest first:

| Level | Instrument | What it gives | Caveats |
|---|---|---|---|
| Handler only | `performance.now()` around the `keydown`/`input` handler | Sync work in your code | Misses layout, paint and compositing — the parts that actually hurt |
| Event Timing API | `PerformanceObserver({type:'event', durationThreshold:16})`; fields `startTime`, `processingStart`, `processingEnd`, `duration` | Input delay, handler time, and **time to next paint**, already split the way INP splits it ([W3C Event Timing](https://www.w3.org/TR/event-timing/), [Chrome INP guide](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/identify-inp-causes)) | `duration` is rounded to 8 ms and is "next paint" inside update-the-rendering, not photons ([Chursin, 2026](https://olegchursin.com/notes/inp-from-first-principles)); default buffer threshold is 104 ms, so set `durationThreshold` explicitly |
| DevTools | Performance panel → **Input** track, **Frames**, and the Long Animation Frames API (`styleDuration`, `layoutDuration`, `forcedLayoutDuration`) | Attributable breakdown: script vs style vs layout vs paint | Trace overhead; not for shipping telemetry |
| Ground truth | 240 fps camera (4.2 ms/frame) or 1000 fps for sub-40 ms; Typometer (Windows screen capture) | True key-to-photon | Slow, manual, and the only number that matches what the user sees |

Two implementation facts that change the measurement:

- **Chromium dispatches discrete events immediately** (`keydown`, `keyup`, `mouseup`) but aligns continuous events (`wheel`, `mousemove`, `touchmove`) to rAF since Chrome 60, cutting hit tests 35% ([Chrome, 2017](https://developer.chrome.com/blog/aligning-input-events)). Typing is on the immediate path; scrolling is not.
- **CodeMirror 6 only renders the viewport** and does its reading in a measure phase scheduled with `requestAnimationFrame` ([CM6 System Guide](https://codemirror.net/docs/guide/)). So one keystroke can cost a full frame before anything is painted. VS Code's proposed fix (PR #164192) was to render synchronously inside `type()` rather than wait for the batch ([PR #164192](https://github.com/microsoft/vscode/pull/164192)). If you measure 16–33 ms and cannot find it in your handler, look for the rAF boundary.

**What to instrument in CI:** p50, p95, p99 and max for (a) keydown → next paint, (b) document open → first character, (c) fold/unfold → next paint, (d) agenda jump → target visible. The p95 is the product; the median is marketing.

---

## 2. Typography

### 2.1 Measure (characters per line)

| Source | Finding | Method |
|---|---|---|
| **Dyson & Haselgrove, 2001** | **55 characters per line** produced the highest comprehension and the fastest normal-speed reading; 100 cpl was significantly worse for comprehension; 25 cpl was slowest to read | n=36, Arial 10 pt on 12 pt leading, 25/55/100 cpl, ~1,000-word documents, multiple-choice + recognition tests ([IJHCS 54:585](https://dl.acm.org/doi/10.1006/ijhc.2001.0458)) |
| Butterick | 45–90 characters including spaces; "two to three alphabets" | Typographic convention, not a study ([Practical Typography](https://practicaltypography.com/line-length.html)) |
| WCAG 1.4.8 (AAA) | Text blocks must be able to render at **≤80 characters** (40 for CJK) | Normative requirement, mechanism must exist ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html)) |
| WCAG 1.4.12 (AA) | Must tolerate **line-height ≥1.5**, paragraph spacing ≥2×, letter-spacing ≥0.12×, word-spacing ≥0.16× | Normative; the test is that nothing breaks when a user overrides ([W3C](https://www.w3.org/TR/WCAG22/)) |

The convergence is 55–80 characters. At 16 px Inter-like metrics that is roughly **620–780 px of text column**, narrower than most laptop windows but close to what the most popular Markdown notes app already does: Obsidian caps the text column at **700 px** by default via its "Readable line length" setting, on since 0.7.0 ([changelog](https://obsidian.md/changelog/2020-06-09-desktop-v0.7.0/), [plugin doc](https://community.obsidian.md/plugins/page-width)). This is the single cheapest typographic improvement available and it is also the one users notice as "this reads like a document, not a web page".

The 25 cpl result matters too: a narrow column is not automatically better. Very short lines disrupt eye movements and add scrolling, and were read slowest in Dyson's study.

### 2.2 Size and leading

| Parameter | Value | Basis |
|---|---|---|
| Body size | **16 px** minimum for prose on desktop | Obsidian's default ([docs](https://docs.obsidian.md/Reference/CSS+variables/Foundations/Typography)); Apple's macOS body is 13 pt (~17 px) with a 10 pt (13 px) floor ([HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography)) — the floor is for UI labels, not reading |
| Leading | **1.5** | WCAG 1.4.12 minimum tolerance; Obsidian's default (`--line-height-normal: 1.5`) |
| Paragraph spacing | ≥1 em, or first-line indent, not both | WCAG 1.4.8 / 1.4.12 |
| Evidence for 1.5 | Mixed but directionally supportive. Single spacing was read significantly slower than 1.5 or double in a small visual-search task (n=14) ([Williams & Scharff](https://www.laurenscharff.com/research/SWExp.html)); younger and older adults both *preferred* 1.5 or double with no performance difference ([Petrie et al., ASSETS 2013](https://doi.org/10.1145/2513383.2513414)); 1.8 was judged *worse* than 1.0 for comprehension ([Rello et al., 2016, summarised](https://techcomm.nz/Story?Action=View&Story_id=156)) | Don't go below 1.4; don't go above ~1.7 for prose |

The honest summary: **1.5 is a floor with weak evidence and strong consensus**, and the evidence that exists is about preference and search speed more than continuous reading. It is cheap and it cannot hurt.

### 2.3 Proportional vs monospace, and the "hybrid"

| Question | Evidence | Answer |
|---|---|---|
| Serif vs sans for body text | 42-study review (2000–2025): "serifs are not a significant legibility factor"; just over half of serif-vs-sans studies found no effect ([Ho Sang & Petrarca, 2025](https://journals.uc.edu/index.php/vl/article/download/8855/7099/13208)). Book-length review of screen studies: "no difference in the legibility of serif typefaces and sans serif typefaces" ([Richardson, 2022](https://doi.org/10.1007/978-3-030-90984-0)) | Pick on tone, not legibility. The choice is free |
| Monospace for prose | No controlled study found. iA's rationale is a design argument: mono says "work in progress", slows reading to writing pace, and makes typos more visible ([iA, 2017](https://ia.net/topics/in-search-of-the-perfect-writing-font)). A typographic critic's response: "Do monospaced fonts slow reading speed? Are there studies?" ([practitioner](https://silverdrag0n.wordpress.com/tag/ia-writer-duospace/)) | Aesthetic/behavioural claim, not an evidence-based one |
| Why mono might help anyway | The plausible mechanism is **spacing**, not sameness: increasing space above/below and around words reduces crowding and speeds word identification, with benefit up to ~1.25–1.5× standard spacing ([Chung 2004, summarised in Legible Typography](https://legible-typography.com/en/6-overview-of-research-typography)) | Generous spacing gets the benefit without the typeface |
| The hybrid ("duospace") | iA gives m/M/w/W 1.5× width so the text keeps monospace rhythm but flows ([iA, 2018](https://ia.net/topics/a-typographic-christmas)) | A taste-driven compromise. Their own report that a proportional Nitti made people "read measurably less text" is unquantified |
| "Monospace structure, proportional text" | Nothing tests this as a package. It decomposes into two defensible claims: columns that must align need a fixed pitch; prose needs proportional shapes | Defensible as a *rule*, not as a *font* |

**The rule the evidence supports:**

- **Proportional** for node bodies, headings, anything read as prose.
- **Monospace (or tabular figures)** only where characters must line up: `key:: value` dates and ids, indentation guides, tables, code, and the heading line's state keyword if you want the keywords to form a column down the page.
- **Generous word and line spacing** everywhere; that is where the legibility gain actually comes from.
- A single "duospace" face for everything buys you a look, not a measurement.

### 2.4 What the five apps actually ship

| App | Body face | Measure | Controls exposed | Stated rationale |
|---|---|---|---|---|
| **iA Writer** | Nitti (mono), Duo, Quattro — all custom | Fixed by the app; opinionated by design ([Rands](https://randsinrepose.com/archives/bear-an-elegant-combination-of-design-whimsy-and-voice/)) | Font choice; focus mode separate ([settings](https://ia.net/writer/support/basics/settings)) | Mono as honesty and pacing; "the typographic rawness… tells the writer: this is not about how it looks" ([iA](https://ia.net/topics/in-search-of-the-perfect-writing-font)) |
| **Bear** | Avenir Next, replaced by BearSansUI in Bear 2 | Adjustable **line width** slider | Font, size, line height, line width, paragraph spacing; 7 faces ([review](https://thesweetsetup.com/apps/the-best-note-taking-apps-for-ios/), [Bear 2](https://randsinrepose.com/archives/300-times-a-day/)) | Typography as mood; "enough control to design your writing space" |
| **Ulysses** | San Francisco by default; any system font | Adjustable line width | Font, line height, paragraph spacing, first-line indent, line width, **insertion point style** ([docs](https://help.ulysses.app/editor-customization-guide)) | Plain text, distraction-free; "reading also needs to be a pleasant experience" ([2014](https://stories.ulysses.app/designing-the-ulysses-editor/)) |
| **Obsidian** | Inter in the default theme (forum-reported) | Capped at **700 px** by default ("Readable line length", on since 0.7.0) | Separate interface / text / monospace fonts; 16 px; 1.5; readable-line-length toggle ([docs](https://docs.obsidian.md/Reference/CSS+variables/Foundations/Typography)) | User control, theme ecosystem |
| **Craft** | System / Serif / Mono / Rounded | Document/page style | Document-level only; **no custom font upload**; contrast warning with auto-fix ([docs](https://support.craft.do/en/write-and-edit/styling)) | Style as expression; "make it unmistakably" |

Pattern: **the writing-first apps constrain the measure and expose the face; the notes-first apps expose everything.** Bear and Ulysses both put "line width" in the same panel as font and size, which is a quiet admission that measure matters more than face.

---

## 3. Caret and scrolling

### 3.1 Caret

| Mechanism | Status | Evidence |
|---|---|---|
| Blink **on** by default | Documented as helping you find the caret | WCAG co-chair: "the reason the cursor blinks is specifically so that it will catch your eye" ([Vanderheiden, 2013](https://lists.w3.org/Archives/Public/public-wcag2ict-tf/2013Sep/0010.html)) |
| Blink **off** | Documented accessibility need, not a preference | macOS: Accessibility → Motion → *Prefer non-blinking cursor*, honoured by Safari/Chrome/Firefox/Edge ([Soueidan, 2026](https://www.sarasoueidan.com/blog/caret-styling-accessibility/)); Windows: 200–1200 ms range, `-1` = no blink ([Microsoft](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/dnacc/flashing-user-interface-and-the-getcaretblinktime-function)) |
| 530 ms per phase | Platform default | Windows `CursorBlinkRate` default; AppKit's `NSTextInsertionPointBlinkPeriodOn/Off` are in the same ~0.5 s range ([Microsoft](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/dnacc/flashing-user-interface-and-the-getcaretblinktime-function), [constant doc](https://docs.rs/quadraui/latest/quadraui/caret_blink/constant.DEFAULT_BLINK_PERIOD.html)) |
| WCAG 2.2.2 applies? | Not really — and the remedy is the OS setting, not a per-page control | 2.2.2 needs >5 s of automatic blinking; a caret is small enough never to trigger 2.3.1, and the WCAG discussion concludes the *system* should provide the off switch ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html), [thread](https://lists.w3.org/Archives/Public/public-wcag2ict-tf/2013Sep/0010.html)) |
| Width | 1 px default; thick/high-visibility carets are a documented low-vision aid | Windows exposes thickness plus a "text cursor indicator"; browsers currently ignore both ([Soueidan, 2026](https://www.sarasoueidan.com/blog/caret-styling-accessibility/)) |
| Contrast | The caret is a focus indicator: 3:1 against adjacent colours | WCAG 1.4.11 and 2.4.7, argued in [Soueidan](https://www.sarasoueidan.com/blog/caret-styling-accessibility/) |
| **Custom caret animation** | Avoid | The CSS spec asks UAs to offer a disable setting; there is no way to detect the user's caret preference, and `prefers-reduced-motion` does not cover it ([Soueidan](https://www.sarasoueidan.com/blog/caret-styling-accessibility/)) |

**What to do:** use the platform caret. Honour the OS non-blinking setting (on macOS, Chromium already does if you use a native `contenteditable`/caret rather than drawing your own; a canvas-drawn caret must check it itself). Never add a pulse, fade or "breathing" caret — it is the one animation that runs continuously in the user's focal point.

### 3.2 Typewriter scrolling (keep-caret-centred)

| Claim | Status |
|---|---|
| Keeps the current line at a fixed vertical position while typing | Documented feature: iA Writer's Typewriter mode centres the cursor ([iA](https://ia.net/writer/support/editor/focus-mode/focus-mode-mac)); Ulysses' **Fixed Scrolling** lets you pin the line to top, middle, bottom or "variable" ([Ulysses](https://help.ulysses.app/editor-customization-guide)) |
| Improves writing flow | **No controlled evidence found.** Vendors describe it; neither publishes a study |
| Has a known failure mode | iA's own docs: focus mode plus typewriter centring "might result in the screen jumping vertically" when you select text to edit; they recommend turning it off during editing ([iA](https://ia.net/writer/support/editor/focus-mode)) |
| Requires an escape hatch | Ulysses ships "variable" precisely so the caret can be moved freely until you start typing |

Verdict: **preference, shipped as a toggle, off or "variable" by default.** It solves a real problem (the caret drifting to the bottom edge) but creates a worse one (the document moving under a text selection). If you ship it, copy Ulysses' variable mode, not iA's always-centred mode.

### 3.3 Smooth vs instant scroll, and anchoring

| Mechanism | Status | Source |
|---|---|---|
| **Scroll anchoring** — keep the visual position stable when content above the viewport changes size | Documented fix for a documented problem. Browsers do it by default, selecting an anchor node and adjusting offset; `overflow-anchor: none` opts out | [W3C CSS Scroll Anchoring](https://www.w3.org/TR/css-scroll-anchoring-1/), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_anchoring/Overview) |
| Anchoring inside an editor | The editor must own it. CM6 tracks height for the whole document (estimated, then measured) and renders only the viewport, so the browser's anchor node logic is not in control | [CM6 System Guide](https://codemirror.net/docs/guide/) |
| **Instant** caret-follow | Correct default. The caret moving is a position change, not an animation; animating it adds latency to every keystroke and can trigger vestibular symptoms | Inference from [WCAG 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) and [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/motion) |
| **Smooth** for long programmatic jumps (agenda → node, search hit → node) | Defensible: animation helps "real-time reorientations in time and space", which is exactly a long jump | [Tversky et al., 2002](https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/_Morrison_Betrancourt_AnimationCanitfacilitate.pdf) |
| Smooth scroll must respect reduce-motion | `prefers-reduced-motion` does **not** disable `scroll-behavior: smooth` automatically; you must | [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using_for_accessibility) |

**The distinction that matters:** a jump the user asked for and can watch (agenda → node) may animate. A scroll the user did not ask for and cannot stop (the document sliding because the caret moved) must not. The first preserves object continuity; the second steals it.

### 3.4 Focus mode and dimming

| Claim | Status |
|---|---|
| Dimming everything but the current sentence/paragraph helps concentration | Documented feature with a stated rationale ("helps keep you focused by highlighting only what you're writing"), and iA says "according to user feedback" it works best in full-screen dark mode ([iA](https://ia.net/writer/support/editor/focus-mode)) |
| Controlled evidence | **None found.** No study of dimming in a text editor surfaced in this search |
| Low-contrast dimmed text is an accessibility hazard | Dimmed text still has to meet 4.5:1 if it is content the user must read; if it is decorative at that moment, arguably not, but you cannot know which | [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| Ulysses' variant is safer: highlight current line/sentence/paragraph, keep the rest readable | Vendor doc: "the rest of the text is still readable but fades into the background" ([Ulysses](https://help.ulysses.app/editor-customization-guide)) | Prefer "highlight the active thing" over "hide the inactive things" |

Verdict: **preference**, and a risky one. If shipped, make the dim floor a contrast ratio rather than an opacity, and make it a toggle that does not survive a restart until the user asks for it.

---

## 4. Motion

### 4.1 When animation helps comprehension

The strongest review in this area is discouraging:

> "The research on the efficacy of animated over static graphics is not encouraging… animations are often too complex or too fast to be accurately perceived… most, if not all, of the successes of animation seem to be due to advantages in extra information conveyed or additional procedures, rather than the animation of the information per se."
> — Tversky, Morrison & Bétrancourt, *Animation: can it facilitate?*, IJHCS 57:247 (2002) ([PDF](https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/_Morrison_Betrancourt_AnimationCanitfacilitate.pdf))

What survives the review: animation is worth it for **continuous change, real-time reorientation in time and space, and causal/temporal sequence** — and even then a well-annotated static diagram can match it. It is not worth it for **discrete state changes**, which is what folding a subtree, toggling a checkbox and changing a state keyword are.

Apple's guidance is narrower but consistent, and adds the frequency rule:

> "In apps, generally avoid adding motion to UI interactions that occur frequently… don't make people wait for an animation to complete before they can do anything."
> — [Apple HIG, Motion](https://developer.apple.com/design/human-interface-guidelines/motion)

### 4.2 Durations and easings

| Purpose | Duration | Source |
|---|---|---|
| Simple feedback (toggle, checkbox, state change) | **~100 ms** | [NN/g, 2020](https://www.nngroup.com/articles/animation-duration/) |
| Panel / modal / substantial screen change | **200–300 ms** | NN/g |
| Large movement across a screen | **≤400 ms**; 400 is "very slow" | NN/g |
| Anything at 500 ms+ | "starts to feel like a real drag" | NN/g |
| Exits | 50–100 ms shorter than entrances (300 in, 200–250 out) | NN/g |
| Material short tokens | 50 / 100 / 150 / 200 ms | [M3](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs) |
| Material medium tokens | 250 / 300 / 350 / 400 ms | M3 |
| Material long tokens | 450 / 500 / 550 / 600 ms | M3 |
| Standard easing | `cubic-bezier(0.2, 0, 0, 1)` | M3 |
| Emphasized decelerate (entrances) | `cubic-bezier(0.05, 0.7, 0.1, 1)` | M3 |
| Emphasized accelerate (exits) | `cubic-bezier(0.3, 0, 0.8, 0.15)` | M3 |

**Apple publishes no duration table.** The HIG gives qualitative rules (brief and precise, cancellable, avoid on frequent interactions) and SwiftUI supplies springs (`.smooth`, `.snappy`, `.spring(duration:bounce:)`); any millisecond figure attributed to Apple is third-party reconstruction ([HIG Motion](https://developer.apple.com/design/human-interface-guidelines/motion)). For a web app, Material's tokens are the only first-party numbers you can copy directly.

Note the conflict: Material's "long" tokens (450–600 ms) reach or pass the point NN/g says starts to drag. Material reserves them for "large expressive transitions"; NN/g's ceiling is 400 for large movement and 500 absolute. For a text editor, NN/g wins: nothing in the core loop deserves 450 ms.

### 4.3 Reduce motion is a requirement, not a nicety

| Requirement | Detail |
|---|---|
| WCAG 2.3.3 (AAA) | Motion triggered by interaction can be disabled unless essential to the function or information ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)) |
| Sufficient technique | `@media (prefers-reduced-motion: reduce)` or the inverse `no-preference` pattern ([C39](https://w3c.github.io/wcag/techniques/css/C39)) |
| The preference is not "none" | It means non-essential motion off; essential state changes stay ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using_for_accessibility)) |
| Electron | `systemPreferences.getAnimationSettings()` returns `prefersReducedMotion`, `shouldRenderRichAnimation`, `scrollAnimationsEnabledBySystem` ([Electron docs](https://www.electronjs.org/docs/latest/api/system-preferences)); the renderer also gets the CSS media query |
| Replace, don't remove | Apple: under Reduce Motion, replace slides/zooms with a dissolve, highlight fade or colour shift — the state change must still be legible ([App Store criteria](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/reduced-motion-evaluation-criteria/)) |

Practical: every animation in the app needs three states — normal, reduced (cross-fade or instant), and interrupted (input accepted mid-animation). Apple's "let people cancel motion" means the animation cannot lock input.

### 4.4 Folding and unfolding a subtree

This is the one motion case the brief asks about specifically, and the evidence points the opposite way from the intuition.

| Consideration | Evidence | Consequence |
|---|---|---|
| Is it a discrete state change? | Yes — folded/unfolded. Tversky: animation has no demonstrated advantage for discrete changes | No explanatory benefit to animate it |
| How often does it happen? | Org-mode's TAB cycle is a core editing verb; a user may fold/unfold dozens of times a minute while navigating | Apple: avoid motion on frequent interactions |
| Does it convey hierarchy? | Yes — but the indentation and the fold marker already do. Apple calls this a "hierarchical context transition" and says *if* you animate it, keep it, replace with a dissolve under reduce motion | The information is carried by position and the marker, not by travel |
| What does it cost? | In a virtualized editor, animating height forces layout every frame and fights the height map (CM6 estimates heights, then measures what is drawn) ([CM6](https://codemirror.net/docs/guide/)) | 8–16 ms of layout per frame for the duration, on top of the keystroke budget |

**Recommendation the evidence supports:** **instant**, with the fold marker changing state and the heading staying put. If it must animate, animate only the marker/opacity at ~100 ms, never the document height. That preserves object continuity by *position* rather than by *travel*, which is the cheap version of what Tversky says animation is for.

---

## 5. Sound

### 5.1 What is actually known

| Claim | Evidence | Strength |
|---|---|---|
| Well-designed sound can carry information the eye misses and reduce errors | Brewster's sonically-enhanced buttons: users recovered from slip-off errors significantly faster with significantly fewer clicks, and preferred the buttons, with **no increase in annoyance** (n=12 per experiment) ([Brewster, ch. 7](https://www.dcs.gla.ac.uk/~stephen/papers/Brewster_Chapter_12.pdf)) | Moderate, small n, 1990s lab tasks |
| Sound habituates | "Continuous sounds can fade into the background of consciousness after a short period"; change or cessation brings it forward | Strong, and it is the mechanism behind both the benefit and the failure |
| Repetition kills alarms | Repeated auditory alarms show repetition suppression; pitch- or intensity-modulated alarms reduce it ([CHI 2019](https://doi.org/10.1145/3290605.3300743)) | Moderate |
| Annoyance is mostly volume, and sound is public | "The annoyance of sound is most often due to excessive intensity"; sound leaks to colleagues in a way graphics do not ([Brewster](https://www.dcs.gla.ac.uk/~stephen/papers/Brewster_Chapter_12.pdf)) | Strong, and the reason every writing app defaults sound off |
| Per-keystroke sound improves writing | **No study found.** Apps that ship it describe it as atmosphere, not efficacy | Absent |

### 5.2 What writing apps do

| App | Feature | Default |
|---|---|---|
| Calmly Writer | Typewriter / keyboard / taps, three volumes, pitch varies per key so it "does not turn into a loop" ([docs](https://www.calmlywriter.com/help/focus-and-appearance/typing-sounds/)) | **Off** |
| FocusWriter | Typewriter theme, carriage return on Enter ([review](https://opensource.com/article/20/12/focuswriter)) | **Off**, opt-in |
| WriteMonkey | Per-key sounds, users describe typing "gibberish just to hear the typewriter sounds" ([users page](https://writemonkey.com/users.php)) | Opt-in |
| Dactylo | Four machines, rate-limited repeats, carriage return, bell in manuscript view ([docs](https://dactyloapp.com/help/sounds-and-ambience/)) | Opt-in |
| I Write Like | Full simulation incl. shift clunk and line-length-dependent carriage return; rate-limits held keys ([blog, 2025](https://blog.iwl.me/2025/12/13/typewriter-sounds/)) | Opt-in |

Every implementation solves the same two problems: **variation** (so it is not a loop) and **rate limiting** (so held keys do not machine-gun). That is an admission that the raw version is unpleasant.

### 5.3 The habituation arithmetic

At 60–100 wpm (5 characters per word) a user produces **5–8.3 keystrokes per second**, i.e. **18,000–30,000 sounds per hour**. Any per-keystroke sound is either:
- quiet enough to habituate — in which case it stops providing feedback, or
- loud enough to stay salient — in which case it is annoying within minutes.

Notification sounds have the same problem at lower frequency: a sound on every save is a sound every few seconds while typing, and saves are the one event a local-first editor should make **invisible**. The correct signal for "saved" is a state change in text, not a noise.

### 5.4 Rules

- **Off by default**, opt-in, remembered.
- Never on keystroke, save, or state change by default.
- If shipped, rate-limit and vary (as Dactylo and I Write Like do).
- Never the only feedback for anything (WCAG 1.4.2: audio that plays automatically for >3 s needs a pause/stop or independent volume control — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html)).
- No notification sound for background events in a single-user local app; there is nobody to notify.

---

## 6. Colour and theme

### 6.1 The numbers that are required

| Requirement | Ratio | Scope |
|---|---|---|
| Body text | **4.5:1** | Text <18 pt (24 px), or <14 pt (18.5 px) bold ([WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)) |
| Large text | **3:1** | ≥18 pt / 24 px, or ≥14 pt / 18.5 px bold |
| UI components and states, meaningful graphics | **3:1** | Against adjacent colours ([WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)) |
| Never colour alone | — | "Colour is not used as the only visual means of conveying information, indicating an action, prompting a response, or distinguishing a visual element" ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)) |
| Tolerance | Must survive a user stylesheet at 1.5 line-height, 2× paragraph, 0.12 letter, 0.16 word | [WCAG 1.4.12](https://www.w3.org/TR/WCAG22/) |

Note the WCAG 1.4.1 nuance that is easy to miss: a **lightness** difference of ≥3:1 counts as a non-colour distinction. That is why "red vs green at the same lightness" fails but "dark red vs light green" can pass — though if the *meaning* depends on telling red from green, you still need a second cue.

### 6.2 Using colour for task state

The vocabulary already solves this: state is a **keyword in the text** (`TODO`, `NEXT`, `DONE`), not a colour. Colour is then redundant reinforcement, which is exactly the relationship WCAG 1.4.1 wants.

| State | Colour cue (optional) | Non-colour cue (required) |
|---|---|---|
| TODO | neutral / accent | keyword text; hollow marker |
| NEXT | accent hue | keyword text; filled marker |
| DONE | green | keyword text + strikethrough and/or check |
| Overdue | red | date text + icon or weight change |
| Blocked / waiting | amber | keyword text + icon |

Two OS-level hooks make this testable in Electron: `nativeTheme.shouldDifferentiateWithoutColor` (macOS, maps to `NSWorkspace.accessibilityDisplayShouldDifferentiateWithoutColor`) and `nativeTheme.inForcedColorsMode` / `shouldUseHighContrastColors` (Windows high contrast) ([Electron](https://www.electronjs.org/docs/latest/api/native-theme)). In forced-colors mode the OS overrides your palette entirely; if state is only colour, it disappears.

### 6.3 Dark mode

| Claim | Evidence |
|---|---|
| Dark mode is better for reading | **Contradicted.** Proofreading was consistently better with dark text on light than light on dark, independent of ambient light (dark room vs office) and of chromaticity; mean effect η²≈0.13, "large" (n=80 in experiment 1) ([Buchner & Baumgartner, *Ergonomics* 50:1036, 2007](https://www.tandfonline.com/doi/abs/10.1080/00140130701306413)) |
| Dark mode reduces eye strain | Not supported by that study: physiological measures and self-reported eyestrain/headache did not differ by polarity. The advantage is performance, and the authors attribute it to familiarity and pupil constriction (better retinal image), not comfort |
| So don't ship dark mode? | No — ship it as an environment preference. The finding is about *equal-luminance* proofreading, not about a user in a dark room at 2 a.m. |
| Dark surface should be pure black | No. Material uses **#121212**, because pure black maximises contrast against light content and increases strain; body text is ~87% white, not 100%, because pure white "bleeds" ([Material](https://m2.material.io/design/color/dark-theme.html), [Google codelab](https://codelabs.developers.google.com/codelabs/design-material-darktheme)) |
| Body text on dark must still hit 4.5:1 at the lightest elevation | Material targets ≥15.8:1 white-on-surface at 0 dp so that 4.5:1 survives every elevation overlay ([Material](https://m2.material.io/design/color/dark-theme.html)) |
| Saturated accents vibrate on dark | Desaturate; saturated colours also fail 4.5:1 more often ([Material](https://m2.material.io/design/color/dark-theme.html)) |

**Practical:** two themes, not a colour picker. Light theme default (the polarity evidence), dark theme following the OS via `nativeTheme.shouldUseDarkColors` ([Electron](https://www.electronjs.org/docs/latest/api/native-theme)). If you allow custom text/background colours, copy Craft's guardrail: warn on low contrast and offer an automatic fix ([Craft](https://support.craft.do/en/write-and-edit/styling)).

---

## 7. What "feels fast" vs what is fast

### 7.1 The budget table

| Window | What the user concludes | Source |
|---|---|---|
| 0–16 ms | Motion is smooth; a frame was produced | [RAIL](https://web.dev/articles/rail) |
| 0–100 ms | "I caused that" — direct manipulation | RAIL, Nielsen |
| 50 ms | Process the input; leave the rest of the 100 ms for paint | RAIL |
| 100–1000 ms | "The system is doing something" — still in flow | RAIL, Nielsen |
| 1–10 s | "At the mercy of the computer" but still able to hold the goal; progress feedback only above ~10 s | Nielsen |
| >10 s | User leaves the task | Nielsen |

The two numbers that matter for a local editor are **50 ms of work per keystroke** and **100 ms to paint**, because those are what the user's hands outrun.

### 7.2 Which perceived-performance techniques apply

| Technique | Applies to a local-first editor? | Why |
|---|---|---|
| **Local echo** (render from memory on keydown, persist asynchronously) | **Yes — mandatory.** This is the whole architecture | Local-first means the local copy is primary; there is no request to wait for ([Kleppmann et al., 2019](https://www.inkandswitch.com/essay/local-first/)) |
| **Optimistic UI** | Mostly **no** | Optimistic UI exists to hide a network round-trip that might fail. With no round-trip there is nothing to be optimistic about; the write either hit the in-memory document or it did not |
| **Skeleton screens** | **No** for note content | There is no network fetch to cover. Only relevant for a cold index build, which is a different screen |
| **Spinner** | **No** | "No spinners: your work at your fingertips" is the first local-first ideal ([Kleppmann et al.](https://www.inkandswitch.com/essay/local-first/)) |
| **Progress with count** | Yes, but only for real work (indexing N files, importing) | Nielsen: percent-done only above ~10 s; below that, a count is less annoying than a bar |
| **Instant first paint** | Yes: open the document from the last known state, re-read/repair in the background | Same principle as "trust the local cache by default" ([Kleppmann et al.](https://www.inkandswitch.com/essay/local-first/)) |
| **Debounced autosave with an honest state** | Yes: show `edited → saved` as text, not a spinner | The user's real question is "is my work on disk", not "is the app busy" |

### 7.3 The skeleton-screen evidence is not on your side anyway

| Study | n | Result |
|---|---|---|
| Viget, 2017 | 136 (70 MTurk, rest organic) | Skeleton **worst** on every measure: 59% agreed it loaded quickly vs 74% spinner, 66% blank; perceived wait 2.82 s vs 2.41 s spinner vs 2.29 s blank ([Viget](https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens)) |
| Mejtoft & Långström, ECCE 2018 | 14 | No significant difference in perceived speed or ease of navigation; skeleton scored slightly higher on average, spinner users found the target slightly faster ([ACM](https://dl.acm.org/doi/10.1145/3232078.3232086)) |
| Break Free, 2018 | 80 | Skeleton **best** on perceived duration and emotion ([write-up](https://www.breakfreegraphics.com/design-blog/everything-you-need-to-know-about-skeleton-screens/)) |

Three studies, three answers, all small. The only conclusion they support is that the effect is unreliable; none of them supports adding a skeleton to a screen that could have shown the content.

### 7.4 What "feels fast" actually consists of

Ranked by evidence strength:

1. **The worst keystroke, not the average.** Optimise p95/p99; a 27 ms median with a 172 ms P95 is a slow editor ([Peeknext](https://peeknext.com/use-cases/zero-latency-typing/)).
2. **Nothing between key and character.** Local echo, viewport rendering, no synchronous disk ([Kleppmann](https://www.inkandswitch.com/essay/local-first/), [CM6](https://codemirror.net/docs/guide/)).
3. **No layout shifts while reading.** Scroll anchoring and stable heights ([W3C](https://www.w3.org/TR/css-scroll-anchoring-1/)).
4. **No animation on frequent actions.** Apple's frequency rule ([HIG](https://developer.apple.com/design/human-interface-guidelines/motion)).
5. **Honest state.** "Saved" that means saved; errors that say what failed and what was kept.

Everything else — sound, dimming, decorative themes, easing curves — is a rounding error against those five, and several of them subtract from item 1.

---

## What to copy, what to avoid

- **Copy:** handle a keystroke in ≤50 ms and paint in ≤100 ms — [RAIL](https://web.dev/articles/rail).
- **Copy:** measure p95 and max, not the mean; report tail spread — [Peeknext](https://peeknext.com/use-cases/zero-latency-typing/), [Luu](https://danluu.com/term-latency/).
- **Copy:** render only the viewport and keep document height estimated — [CodeMirror 6](https://codemirror.net/docs/guide/).
- **Copy:** bypass rAF batching for text input if the frame boundary is your bottleneck — [VS Code #164192](https://github.com/microsoft/vscode/pull/164192).
- **Avoid:** blaming Electron for latency; the app's own per-keystroke work is the dominant term — [Fatin](https://pavelfatin.com/typing-with-pleasure/).
- **Copy:** 55–80 characters per line, 16 px body, 1.5 leading — [Dyson & Haselgrove](https://dl.acm.org/doi/10.1006/ijhc.2001.0458), [WCAG 1.4.12](https://www.w3.org/TR/WCAG22/).
- **Copy:** proportional body text, monospace only where columns must align — [Richardson](https://doi.org/10.1007/978-3-030-90984-0).
- **Avoid:** claiming duospace improves legibility; iA's case is a design rationale, not a study — [iA](https://ia.net/topics/in-search-of-the-perfect-writing-font).
- **Copy:** the platform caret, with the OS non-blinking setting honoured — [Microsoft](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/dnacc/flashing-user-interface-and-the-getcaretblinktime-function), [Soueidan](https://www.sarasoueidan.com/blog/caret-styling-accessibility/).
- **Avoid:** typewriter scrolling as a default; it is a preference with a documented selection conflict — [iA](https://ia.net/writer/support/editor/focus-mode).
- **Copy:** scroll anchoring so content above the viewport cannot move the page — [W3C](https://www.w3.org/TR/css-scroll-anchoring-1/).
- **Avoid:** animating fold/unfold height; frequent, discrete, and it costs layout every frame — [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/motion), [Tversky](https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/_Morrison_Betrancourt_AnimationCanitfacilitate.pdf).
- **Copy:** ~100 ms for feedback, 200–300 ms for panels, never 500 ms — [NN/g](https://www.nngroup.com/articles/animation-duration/).
- **Copy:** `prefers-reduced-motion` plus Electron's `getAnimationSettings().prefersReducedMotion`, and accept input mid-animation — [WCAG 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), [Electron](https://www.electronjs.org/docs/latest/api/system-preferences).
- **Avoid:** sound on by default; per-keystroke sound is 18,000–30,000 events an hour and habituates — [Brewster](https://www.dcs.gla.ac.uk/~stephen/papers/Brewster_Chapter_12.pdf), [CHI 2019](https://doi.org/10.1145/3290605.3300743).
- **Copy:** 4.5:1 text, 3:1 UI and large text, and state carried by the keyword as well as the colour — [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html).
- **Avoid:** claiming dark mode is better for reading; proofreading is measurably worse light-on-dark — [Buchner & Baumgartner](https://www.tandfonline.com/doi/abs/10.1080/00140130701306413).
- **Copy:** local echo, no spinner, honest saved state — [Kleppmann et al.](https://www.inkandswitch.com/essay/local-first/).
- **Avoid:** skeleton screens as a perceived-speed trick; the evidence is three studies with three answers — [Viget](https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens).
- **Avoid:** "fun" as a target; target the worst keystroke and the worst scroll, and let users report the fun — [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/motion), [NN/g](https://www.nngroup.com/articles/animation-duration/).
