# Desktop shells and stacks for a local-first notes app

**Research note — 7 December 2026.** Scope: how to ship a single-user, local-first notes app with a rich text-editing UI, across macOS, Windows and Linux. The app is text-heavy, keyboard-first, offline, open source, built by one developer, and needs no images in v0.

This is evidence, not a recommendation. Every number below is attributed; where sources disagree, the disagreement is shown rather than averaged.

## How to read this

- Evidence is attributed in the source column. A named benchmark means a third-party measurement with a published method; vendor documentation/claims and practitioner reports (issues, forums) are named as such. A statement without an attribution is either arithmetic from cited numbers or an explicit judgement.
- **Cold start is not one thing.** Some harnesses time process launch to first frame, some to "first list painted", some to "window on screen", and some start counting after Chromium has booted. Comparisons across harnesses are unsafe; comparisons within one harness are fair. The single most useful cross-check is the same app built twice, which two of the benchmarks below do.
- **Idle memory is not one thing.** Working set double-counts shared pages; private memory does not; macOS "footprint" excludes shared framework pages. The process tree matters: a Tauri window also runs WebKit's WebContent, GPU and Networking processes, which are easy to leave out.
- I ran no benchmarks myself. No source was paywalled. One vendor blog (Forasoft) is used only for a secondary size claim and is labelled as such.

### Versions checked (7 December 2026)

| Component | Current version | Evidence |
|---|---|---|
| Electron | 45.6.1 (45.0 on 20 Oct 2026; majors every 8 weeks; latest 3 supported) | [Electron releases](https://releases.electronjs.org/schedule), [endoflife.date](https://endoflife.date/electron) |
| Tauri | 2.13.0 (28 Nov 2026); 3.0 in alpha | [Tauri changelog](https://v2.tauri.app/release/tauri/all-versions/), [release alert](https://releasealert.dev/cratesio/tauri) |
| Wails | 3.1.0 (1 Nov 2026); v3.0 stable 26 Oct 2026 | [Wails v3.0 release](https://wails.io/blog/wails-v3-released/), [v3.1](https://wails.io/blog/wails-v3-1-released/) |
| Flutter | 3.50 (11 Nov 2026) | [Flutter 3.50](https://flutter.dev/blog/whats-new-in-flutter-3-50) |
| Avalonia | 12.2.1 (1 Dec 2026); 12.0 on 7 Apr 2026 | [Avalonia releases](https://github.com/AvaloniaUI/Avalonia/releases), [12.0](https://avaloniaui.net/blog/avalonia-12) |
| .NET | 11 (Nov 2026) | [Avalonia 12.2](https://avaloniaui.net/blog/release-12-2) |
| macOS / Windows | macOS 26/27 era; Windows 11 (build 26300 in the benchmarks); WinUI 3 via Windows App SDK 1.8 | [WinUI issue #12554](https://github.com/microsoft/microsoft-ui-xaml/issues/12554) |

### Don't start on these in December 2026

- **Electron 39 and older are end-of-life.** Electron 39 ended support on 5 May 2026; only 43, 44 and 45 get fixes. [endoflife.date](https://endoflife.date/electron)
- **Tauri 1.x is the previous major.** 2.x is the current line; 3.0 is in alpha. [Tauri 2.0](https://v2.tauri.app/blog/tauri-20/)
- **Wails v2 is maintenance.** The v3 release says v2 "continues to receive critical updates"; new projects should use v3. [Wails v3](https://wails.io/blog/wails-v3-released/)
- **Avalonia 11 is the previous major.** 12.x is current. [Avalonia 12](https://avaloniaui.net/blog/avalonia-12)
- **GTK3/WebKitGTK 4.1 on Linux is legacy.** It is still Tauri 2's target; Wails v3 has moved to GTK4/WebKitGTK 6.0, and Tauri's migration is an open PR. Treat GTK3 as a compatibility burden, not a forward-looking choice. [Tauri webviews](https://v2.tauri.app/reference/webview-versions/), [wry#1767](https://github.com/tauri-apps/wry/pull/1767)

---

## 1. The options, one screen each

### 1.1 Electron

**Architecture.** Electron embeds Chromium, V8 and Node.js in the app. A main process owns windows and OS integration; every `BrowserWindow` gets its own renderer process; GPU and utility processes are separate. Your JavaScript and assets sit in an `app.asar`. [Electron's process model](https://www.electronjs.org/docs/latest/tutorial/process-model) is the reason an "empty" Electron app is four processes before your code runs.

**Footprint (small real app).**

| Measurement | Value | Source / method |
|---|---|---|
| 10k-row React app, on disk | **357.1 MB** (75 files) | adarSonmez, Windows 11, release build; [repo](https://github.com/adarSonmez/desktop-framework-benchmark) |
| Same app, NSIS installer | 115.7 MB | same |
| Counter app, on disk | 367.4 MB | Dawloom, Windows 11, one window; [blog](https://dawloom.com/blog/tauri-vs-electron-vs-wpf-benchmark/) |
| Counter app, NSIS installer | 106.1 MB | same |
| Main `.exe` alone / locales | 234.6 MB / 48.3 MB | same; app code is "a few kilobytes" |
| Hello-world bundle, macOS | 252.2 MB on disk; 113.8 MB zip | Carson Rodrigues, M4 Mac, release arm64; [blog](https://carsonrodrigues.com/blog/rune-tauri-electron-measured) |
| Hello-world + MCP client, macOS | 268.7 MiB | Wolinski, M1 Pro, [benchmark](https://wolinski.com/blog/tauri-vs-electron-ipc-memory.html) |

**Startup and idle memory.**

| Measurement | Value | Source / method |
|---|---|---|
| Cold start, 10k-row app | **725 ms** | adarSonmez; process launch → first list painted, median of 10 warm runs, one cold |
| Warm start | 546 ms | same |
| Idle working set / private | **348 MB / 220 MB** | same; whole process tree |
| Hello-world, time to window | 449 ms | Carson; median of 20 launches |
| Hello-world, idle footprint | 89.2 MB | same; all processes |
| Hello-world, first frame | 326 ms | Wolinski; median of 30 launches |
| Empty window, idle footprint | **86.0 MiB** | same; median of 10, 5 s after first frame |
| Six windows, idle | ~409 MB | Costa Alexoglou / Hopp, April 2025, quoted by Dawloom; N=1 |
| Another same-app test, idle | 128 MB | Better Stack, macOS, 10 launches; [guide](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/) |

**Text editing.** Electron gives you Chromium's text stack: IME, selection, bidi, spellcheck and accessibility are the browser's, and the quality is high on macOS and Windows. Spellcheck is built in: Hunspell on Windows/Linux, native APIs on macOS. It is on by default since Electron 9, and on Windows/Linux it downloads Hunspell dictionaries **from a Google CDN by default** — a privacy wrinkle for a local-first app, changeable with `setSpellCheckerDictionaryDownloadURL`. [Electron spellchecker docs](https://www.electronjs.org/docs/latest/tutorial/spellchecker)

The catch is that "free" undo/redo only applies to a plain `<textarea>`. Rich editors built on `contenteditable` (ProseMirror, Lexical, TipTap) bring their own document model and undo stack because the browser's is not reliable enough. Electron does not change that; it is a web-editor problem.

Accessibility is Chromium's, and Chromium deliberately gates the accessibility tree until assistive technology is detected, because building it is expensive. Electron exposes `app.setAccessibilitySupportEnabled()` and, on macOS, the `AXManualAccessibility` attribute. [Electron accessibility docs](https://www.electronjs.org/docs/latest/tutorial/accessibility/) This is workable but not free: a 2025 regression broke screen-reader detection in v37 ([#48039](https://github.com/electron/electron/issues/48039)), and VS Code's VoiceOver/Braille bug in 2026 turned out to be a Chromium line-API bug that affected native textareas too ([VS Code #319725](https://github.com/microsoft/vscode/issues/319725); fixed in Chromium 152 and Electron 43.6/44).

**Packaging.** macOS: Developer ID, hardened runtime, notarisation, JIT entitlements, and signing every nested helper app inside-out. Electron's own docs warn that `safeStorage`, login items and `autoUpdater` misbehave without a proper signature. [Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) Windows: NSIS/Squirrel plus Authenticode; SmartScreen reputation still applies. Linux: AppImage/deb/rpm. Auto-update is first-class (`autoUpdater`, Squirrel, electron-updater). Mac App Store builds need sandbox entitlements; keeping access to a user-chosen folder across launches needs security-scoped bookmarks, per Apple's [sandbox file-access rules](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox.md).

**Consistency and complaints.** One Chromium on every OS is the most consistent rendering story of the cross-platform options. The complaints are about weight and native feel, not layout drift: installers over 100 MB, idle memory near 100 MB before app data, and 250–450 ms before the first frame. Obsidian and Logseq then add app-level problems (below).

**Ecosystem.** TypeScript/JavaScript, the largest desktop-web ecosystem, Electron Forge and electron-builder, Chrome DevTools. Learning curve is low for a web developer; the main/renderer/preload security model and code signing are the non-obvious parts.

**Apps.** Obsidian (its changelog records Electron upgrades, e.g. [v0.8.12 "Update Electron to v10.1.1"](https://obsidian.md/changelog/page/24/)), Logseq (its [package.json](https://raw.githubusercontent.com/logseq/logseq/master/package.json) ships Electron), VS Code, Slack, Joplin, Trilium.

---

### 1.2 Tauri 2

**Architecture.** A Rust core owns the window, menus, filesystem and IPC; the UI runs in the OS webview — WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux. No browser engine is bundled. Tauri describes the webview as "dynamically linked at runtime", which is why the binary is small and why platform differences are yours to handle. [Tauri architecture](https://v2.tauri.app/concept/architecture/), [webview versions](https://v2.tauri.app/reference/webview-versions/)

**Footprint.**

| Measurement | Value | Source / method |
|---|---|---|
| 10k-row app, on disk / NSIS | **4.1 MB / 1.3 MB** | adarSonmez, same React bundle as the Electron row |
| Counter app, on disk / NSIS / zip | 3.00 MB / 1.05 MB / 1.21 MB | Dawloom, Windows 11 |
| Hello-world, macOS on disk / zip | 3.9 MB / 1.7 MB | Carson, M4 |
| Hello-world + MCP, macOS | 7.3 MiB | Wolinski, M1 Pro |
| Another macOS build | 57 MB bundle | Better Stack; an outlier its harness does not explain, so not used in comparisons |

**Startup and idle memory — the numbers that contradict the marketing.**

| Measurement | Tauri | Electron | Source / method |
|---|---|---|---|
| Cold start, 10k-row app | **1,162 ms** | 725 ms | adarSonmez, Windows 11 |
| Warm start | 614 ms | 546 ms | same |
| Idle working set / private | **407 MB / 212 MB** | 348 MB / 220 MB | same |
| Peak working set | 515 MB | 450 MB | same |
| Processes | 7 | 4 | same |
| Hello-world, time to window | 372 ms | 449 ms | Carson, macOS |
| Hello-world, first frame | 377 ms | 326 ms | Wolinski, macOS |
| Empty window, idle | 59.5 MiB | 86.0 MiB | Wolinski, macOS |
| Counter app, idle private | 142 MB | 149 MB (one run) | Dawloom, Windows 11 |
| Six windows, idle | ~172 MB | ~409 MB | Hopp, quoted by Dawloom; N=1 |
| Same app, idle | 109 MB | 128 MB | Better Stack, macOS |

The pattern: Tauri wins **disk** by 60–120×, wins **idle memory** by ~1.4× on macOS with one window, and is often **slower to start** and **heavier on Windows** with a real app. The "10× less memory" claim does not survive a process-tree measurement. On Windows, WebView2 is still Chromium; you saved the download, not the engine — private memory was 212 MB vs 220 MB, a 4% difference.

**Text editing.** On macOS (WKWebView) and Windows (WebView2) you inherit a good browser text stack: IME, selection, bidi, spellcheck and accessibility mostly work. On Linux you inherit WebKitGTK, and that is where the specific failures are:

- The IME candidate window can appear outside the input, so inline composition is impossible ([tauri#11412](https://github.com/tauri-apps/tauri/issues/11412), open since Oct 2024, updated Aug 2026). Chinese input failed outright on Ubuntu 22.04 ([#11128](https://github.com/tauri-apps/tauri/issues/11128)). The NoteGen app had to tell users to switch from Wayland to X11 because fcitx5 did not work ([note-gen#651](https://github.com/codexu/note-gen/issues/651)).
- Spellcheck is **off by default** in WebKitGTK until the app enables it at the web-context level. `spellcheck="true"` in HTML does nothing. See the Wails PR that adds the missing options ([wails#5087](https://github.com/wailsapp/wails/pull/5087), open) and a real app's fix ([frostmail#208](https://github.com/frostyard/frostmail/pull/208)).
- Accessibility: NVDA does not read a frameless Tauri window ([#12901](https://github.com/tauri-apps/tauri/issues/12901)); WebView2 content can become unfocusable after the host window loses and regains activation ([#15624](https://github.com/tauri-apps/tauri/issues/15624)); a tray icon broke VoiceOver's `<select>` handling in WKWebView ([#15221](https://github.com/tauri-apps/tauri/issues/15221)).
- Rendering: `backdrop-filter` does not render on Ubuntu 24.04 ([#14811](https://github.com/tauri-apps/tauri/issues/14811)), `border-radius` renders wrong in WSL Ubuntu ([#14756](https://github.com/tauri-apps/tauri/issues/14756)), `box-shadow` only renders on moving targets ([#15176](https://github.com/tauri-apps/tauri/issues/15176)), transparent windows crash or ghost on NVIDIA ([#14924](https://github.com/tauri-apps/tauri/issues/14924)), and text blurs after a Wayland resize ([wry#1727](https://github.com/tauri-apps/wry/issues/1727)).

**Packaging.** Tauri's bundler produces DMG/app, NSIS/MSI, AppImage/deb/rpm. macOS needs Developer ID + notarisation, with the usual Apple ID or App Store Connect key; the docs also cover ad-hoc signing for Apple Silicon. [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/) Windows needs WebView2: preinstalled on Windows 11 and Windows 10 1803+, otherwise the installer downloads the Evergreen bootstrapper. Offline installer adds ~127 MB; fixed-version WebView2 adds ~180 MB and Microsoft warns the fixed binaries are over 250 MB, which erases the size advantage. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), [Windows installer options](https://v2.tauri.app/distribute/windows-installer/)

Auto-update is a plugin with signed manifests (minisign). Mac App Store builds need the sandbox plus a provisioning profile; Tauri's own docs say you must make the app work in a sandbox. Crucially, **security-scoped bookmarks are not built in**: the request has been open since March 2022 ([#3716](https://github.com/tauri-apps/tauri/issues/3716)), and a third-party plugin exists to fill the gap ([tauri-plugin-scoped-bookmarks](https://docs.rs/crate/tauri-plugin-scoped-bookmarks/latest)). For a folder-based notes app on the Mac App Store, that is a concrete piece of work.

**Consistency.** Three engines, three rendering behaviors. The Linux engine is also older than you may think: Tauri still targets WebKitGTK 4.1 on GTK3, and its own version table maps Ubuntu 22.04 to WebKit 2.36 / Safari 16.0-equivalent ([table last updated 17 May 2026](https://v2.tauri.app/reference/webview-versions/)). The GTK4/WebKitGTK 6.0 migration is an open PR in wry, +8,426/−2,587 lines ([wry#1767](https://github.com/tauri-apps/wry/pull/1767), Jul 2026). Wails v3, by contrast, already defaults to GTK4 + WebKitGTK 6.0 ([Wails v3](https://wails.io/blog/wails-v3-released/)). That inversion is worth knowing.

**Ecosystem.** Tauri 2.0 stable was 2 Oct 2024; 2.13.0 is 28 Nov 2026; patches land roughly every two weeks; 3.0 is in alpha. MSRV is 1.90 as of 2.12, and Windows 7 support was dropped. [Tauri 2.12](https://v2.tauri.app/blog/tauri-2.12/) Rust + TypeScript; the learning curve is Rust ownership plus Tauri's capability/permission model plus per-webview QA.

**Apps.** Lokus, MarkFlowy, mdSilo, Inkstone, NoteGen, Hyprnote, Spacedrive, Yaak; see the curated [awesome-tauri-apps](https://github.com/fiiles/awesome-tauri-apps). The note apps are mostly small; I found no large-vault performance dataset comparable to Obsidian's or Logseq's.

---

### 1.3 Wails

**Architecture.** Go backend, HTML/CSS/JS frontend, system webview. Wails v3 (stable 26 Oct 2026) defaults to GTK4 + WebKitGTK 6.0 on Linux, supports multiple windows, services, and mobile (experimental). [Wails v3 release](https://wails.io/blog/wails-v3-released/) Like Tauri, no browser engine is bundled.

**Footprint.**

| Measurement | Value | Source / method |
|---|---|---|
| Counter app, on disk / zip | **11.19 MB / 4.50 MB** | Dawloom, Windows 11, Wails 2.16 (Go) |
| Idle private / working set | **205–209 MB / 361–365 MB** | same, 7 processes, median of 2 runs |
| A real app's claim | "reduced from Electron's large footprint to just 41.9 MB" | eDEX-UI Go, listed in [awesome-wails](https://github.com/wailsapp/awesome-wails); a claim, not a harness |
| Startup | not published in the benchmarks I found | — |

Wails' Windows idle memory was the **highest** of the four stacks Dawloom measured (Tauri 142, Electron 149, Wails 205–209, WPF 74 MB private). The binary is small; the WebView2 process tree is not. The harness used Wails 2.16; v3 changes the Linux stack (GTK4/WebKitGTK 6.0) but not the Windows WebView2 engine, so the Windows memory figure should carry over approximately.

**Text editing.** Same webview family, same class of issues as Tauri: WKWebView/WebView2 are good; WebKitGTK is the weak link. Wails v3's GTK4/WebKitGTK 6.0 default is newer than Tauri's 4.1, which may reduce (not eliminate) Linux rendering and IME surprises. The spellcheck gap is documented in Wails' own issue/PR queue ([#5087](https://github.com/wailsapp/wails/pull/5087)). Wails' smaller issue volume means fewer known bugs but also fewer fixes you can find by searching.

**Packaging.** Wails v3 introduced "Wake" (`wails.yaml`) for packaging and signing: Windows, Apple and Linux package signing, ad-hoc Apple signatures, and Apple notarisation through Go with a team API key. The v3.1 notes say Apple acceptance of Wake's Go-generated Developer ID signatures is still unverified, and AppImage/Void signing is not included. [Wails v3.1](https://wails.io/blog/wails-v3-1-released/) Auto-update is not in the v3.0 feature list; treat it as yours to build. The v3.0 release notes list multiple windows, services, GTK4/6, iOS/Android experimental, and a Taskfile-based build — no updater. [Wails v3.0](https://wails.io/blog/wails-v3-released/)

**Consistency.** Same three-engine story as Tauri. The Linux stack is more modern, but GTK4/WebKitGTK 6.0 availability on older distros is the trade: Wails keeps a GTK3 tag through v3.0.x and removes it in v3.1. [Wails roadmap](https://v3.wails.io/status/)

**Ecosystem.** Go 1.26+, `wails3` CLI, Taskfile/Wake. Cadence has been unsettled: the v3.0 announcement promised weekly minor releases, and the 2 Dec 2026 monthly update moved to fortnightly because weekly had not happened in practice. [Wails v3.0](https://wails.io/blog/wails-v3-released/), [December update](https://wails.io/blog/monthly-update-december-2026/) Learning curve is lower than Rust for many developers, but the v2→v3 port is described as "a real port rather than a version bump", and the ecosystem is much smaller than Electron's. Desktop Insights counts 121 tracked apps using Wails (0.4%), mostly utilities and developer tools ([desktopinsights](https://desktopinsights.com/tech/wails)).

**Apps.** Justnotes (Markdown editor), Quillite Markdown, Voidraft, Zettl; see [awesome-wails](https://github.com/wailsapp/awesome-wails). No large PKM with published performance data.

---

### 1.4 Flutter desktop

**Architecture.** Dart is AOT-compiled; Flutter ships its own rendering engine (Impeller on desktop in 2026, Skia before) and draws every pixel. The platform embedder only provides a window, input and GPU surface. No webview, no DOM, no browser. [Flutter desktop](https://flutter.dev/development/desktop)

**Footprint and startup.**

| Measurement | Value | Source / method |
|---|---|---|
| 10k-row app, on disk | **26.5 MB** (12 files) | adarSonmez, Windows 11, Flutter 3.47 + Impeller |
| Cold start | **3,067 ms** | same; process launch → first list painted |
| Warm start | **2,336 ms** | same |
| Idle working set / private | 197 MB / 207 MB (as printed) | same; the private > working-set figure looks like a measurement artifact |
| Base binary, typical | 20–30 MB | multiple secondary write-ups; e.g. [Rustify](https://rustify.rs/articles/rust-tauri-vs-flutter-2026) |
| Engine overhead | ~4–8 MB over native | [Forasoft](https://www.forasoft.com/blog/article/cross-platform-app-development-flutter-pros-cons), secondary |
| Benchmark suite peak | 196 MB / 37 MB app | [Nucleus](https://nucleusframework.dev/en/docs/performance/benchmarks/), M4, not idle |

The startup number is the outlier: the same benchmark says Flutter spends ~2.2 s before Dart `main()` runs (engine/GPU init), then ~130 ms from `main()` to first frame. Other write-ups claim Flutter desktop starts in a few hundred ms. **The sources disagree.** The benchmark's method is explicit (release builds, warm runs, first list painted), so I weight it; but it is one Windows machine. Treat 2+ seconds as a real risk, not a universal constant.

**Text editing.** This is Flutter's weakest area for a text-heavy app. Flutter implements text input through its own engine and platform channels; it does not get the OS text view for free. The 2026 issue trail is active:

- Linux crashed with `wstring_convert: to_bytes error` when an IME split a UTF-16 surrogate pair ([#190046](https://github.com/flutter/flutter/issues/190046), Jul 2026, closed Sep 2026).
- Windows IME context lifecycle was still being fixed ([#190043](https://github.com/flutter/flutter/pull/190043), open draft, Nov 2026).
- macOS text input was being migrated off platform channels ([#197949](https://github.com/flutter/flutter/pull/197949), WIP Dec 2026).
- RTL `TextField` broke when inserting emoji between existing emoji ([#181759](https://github.com/flutter/flutter/issues/181759), open).
- Flutter 3.50 (Nov 2026) says text editing and selection are "noticeably steadier" across mobile, web and desktop — an improvement claim, not a guarantee. [Flutter 3.50](https://flutter.dev/blog/whats-new-in-flutter-3-50)

Rich text is **not** in the framework. You choose between `super_editor` (supported: macOS, web, Android, iOS; Windows/Linux "unverified" — [README](https://github.com/superlistapp/super_editor)), `flutter_quill` ([pub.dev](https://pub.dev/packages/flutter_quill)), or building your own, which is what AppFlowy did after finding the existing editors insufficient ([AppFlowy blog](https://appflowy.com/blog/how-we-built-a-highly-customizable-rich-text-editor-for-flutter)). For a notes app, this is months of work before the first paragraph is editable.

Accessibility is via Flutter's `Semantics` tree; desktop support exists but is less mature than mobile/web. Flutter's docs list desktop screen readers, but a 2026 PR to expose semantics hints on desktop is still open ([#192979](https://github.com/flutter/flutter/pull/192979)). Desktop spellcheck is not the OS service by default; plan to wire a `SpellCheckService` or live without underlines.

**Packaging.** macOS via Xcode: sign, notarise, App Store entitlements, sandbox; Flutter's docs warn that the entitlements editor updates only one of two files and can silently break release builds. [Flutter macOS build](https://docs.flutter.dev/platform-integration/macos/building) Windows via MSIX (`msix` package) or Inno/NSIS plus Authenticode; Linux via deb/AppImage/Snap/Flatpak. Flutter's desktop docs cover building and signing, not updating; use the store, Sparkle, WinGet, or a third-party package.

**Consistency.** Pixel-identical across platforms is real, and for a text app that is a genuine benefit (no WebKit/Chromium layout drift). The cost is that text *behavior* is not native: selection handles, IME candidate placement, context menus and accessibility all have to match each OS by hand, and the framework has historically lagged there.

**Ecosystem.** Flutter 3.50 (Nov 2026); stable releases every few months (3.44 May 2026, 3.50 Nov 2026); Canonical became lead maintainer/steward of Flutter Desktop in 3.44 ([Flutter 3.44](https://flutter.dev/blog/whats-new-in-flutter-3-44)). Dart is a new language for a TS/Rust developer. Adoption signal: AppFlowy (~69k stars) and Superlist are the notable desktop products.

**Apps and complaints.** AppFlowy is the proof that a block editor can ship on Flutter, and the cautionary tale: users report 15 s freezes on Linux launch and 15 s per form click ([#8166](https://github.com/AppFlowy-IO/AppFlowy/issues/8166)), a review summarises 10–40 s freezes on Windows ([ToolGPA](https://toolgpa.com/tools/appflowy)) alongside months of "general poor performance" ([#8634](https://github.com/AppFlowy-IO/AppFlowy/issues/8634)), and Wayland being laggy versus X11 ([#8104](https://github.com/AppFlowy-IO/appflowy/issues/8104)). Those are app-level bugs, but they show what a text-heavy Flutter app feels like when the editor and indexing are not carefully engineered.

---

### 1.5 Avalonia / .NET

**Architecture.** .NET (C#/XAML) with Avalonia's own Skia-based renderer; it does not use native controls. It targets Windows, macOS, Linux, iOS, Android and WebAssembly from one project. Avalonia 12 targets .NET 10/11 and SkiaSharp 3.0; Native AOT is supported. [Avalonia 12](https://avaloniaui.net/blog/avalonia-12)

**Footprint.**

| Measurement | Value | Source / method |
|---|---|---|
| Counter app, framework-dependent, on disk | **26.86 MB** (33 files; needs .NET 10 runtime) | Dawloom, Windows 11, Avalonia 12.1 |
| Counter app, Native AOT, on disk | **34.68 MB** (4 files) | same |
| WPF framework-dependent, on disk / idle private | 0.16 MB / 74.3 MB | same, for contrast |
| Startup / idle for Avalonia | not published in the benchmarks I found | — |

The framework-dependent number is misleading for distribution: the user must have the .NET desktop runtime, or you ship self-contained and land in the 100+ MB range like WPF's 139.55 MB. [Dawloom](https://dawloom.com/blog/tauri-vs-electron-vs-wpf-benchmark/)

**Text editing.** Avalonia's built-in `TextBox` is a plain text control. There is **no built-in `RichTextBox`**: the migration docs say to use a third-party control such as AvalonEdit. [Avalonia controls docs](https://docs.avaloniaui.net/docs/migration/wpf/controls) A first-party `RichTextEditor` exists, but it is **Avalonia Pro/Enterprise only** — a paid subscription, license key in the `.csproj`. [RichTextEditor docs](https://docs.avaloniaui.net/controls/documents/richtexteditor/) For an open-source solo project, that is a licensing decision, not just a technical one. The community `AvRichTextBox` exists and tracks Avalonia 12, but calls itself a "poor-man's version" and still has table/copy-paste gaps. [AvRichTextBox](https://github.com/cuikp/AvRichTextBox)

IME support is documented as full on Windows/macOS/Linux (via IBus/Fcitx), with composition underlines and candidate selection in `TextBox`. [Avalonia text input docs](https://docs.avaloniaui.net/docs/input-interaction/text-input) The issue tracker shows the edges: creating a second window can break IME composition permanently ([#22273](https://github.com/AvaloniaUI/Avalonia/issues/22273), open Sep 2026), dead keys/accented characters were broken on Linux ([#18596](https://github.com/AvaloniaUI/Avalonia/issues/18596), fixed), and IME handling on macOS needed a keyDown fix in 12.1.2 ([release notes](https://github.com/AvaloniaUI/Avalonia/releases)). The native Wayland backend only became opt-in in 12.1 and is still described as early/experimental, with KDE global menu, window icons and blur missing. [Avalonia Linux docs](https://docs.avaloniaui.net/docs/platform-specific-guides/linux)

**Spellcheck is not built in.** There is an open feature request from June 2026 ([#21567](https://github.com/AvaloniaUI/Avalonia/issues/21567)). You would implement it yourself or use a third-party control.

Accessibility is automation peers: UIA on Windows, NSAccessibility on macOS, AT-SPI2 on Linux. AT-SPI2 landed in 12.0 — PR merged Feb 2026, 12.0 released Apr 2026 — and there are still label-reporting bugs ([#21724](https://github.com/AvaloniaUI/Avalonia/issues/21724)). [Avalonia accessibility docs](https://docs.avaloniaui.net/docs/app-development/accessibility)

**Packaging.** `dotnet publish` per RID; macOS needs codesign + notarisation (and App Store entitlements/sandbox); Windows needs MSIX or an installer plus Authenticode, and the Windows App SDK runtime if you use WinUI (not Avalonia); Linux needs deb/rpm/AppImage. Auto-update is not in the framework; Velopack is the common third-party answer. One project, three OS packages, but the signing/notarisation work is the same as everyone else's.

**Consistency.** One renderer, so layout is consistent; DPI/scaling and platform integration are the recurring complaints. Devolutions' Remote Desktop Manager, a 1M+ user app, shipped a five-monitor HiDPI bug where the Avalonia UI was extremely small under Ubuntu 26.04 Wayland/XWayland, and the fix took multiple releases ([Devolutions forum](https://forum.devolutions.net/topics/55172/rdm-linux-2026204-ui-extremely-small-on-ubuntu-2604-waylandxwayland)). That is the class of bug you get when you own the renderer.

**Ecosystem.** Avalonia 12.0 (Apr 2026), 12.1 (Jul 2026), 12.2.1 (Dec 2026); .NET 11 support; 410M builds in H1 2026 and 5.7M projects (vendor claim). [Avalonia](https://avaloniaui.net/) C#/XAML is familiar to .NET developers, but a TS/Rust developer is learning a new UI stack plus XAML.

**Apps.** Lunacy (Icons8), Remote Desktop Manager (Devolutions), JetBrains dotMemory/dotTrace, Unity Version Control; 90 community apps, 42 open source ([showcase](https://avaloniaui.net/showcase)). I found no notable notes/PKM app on Avalonia.

---

### 1.6 Native SwiftUI/AppKit + WinUI

**Architecture.** Two applications, not one: AppKit/SwiftUI with TextKit 2 on macOS; WinUI 3 (Windows App SDK) or Win32 on Windows. Shared logic can be Rust/C++/a small sync core, but the UI and text editing are per-OS.

**Footprint and startup.**

| Measurement | Value | Source / method |
|---|---|---|
| SwiftUI benchmark binary | 0.34 MB (system frameworks excluded) | [Nucleus](https://nucleusframework.dev/en/docs/performance/benchmarks/), M4 |
| SwiftUI benchmark peak RAM | 268 MB | same; peak during a suite, not idle |
| WinUI 3 MSIX vs unpackaged, same AOT binary | ~550 ms vs ~250 ms warm | practitioner, 6th-gen i5, 5 runs; [Reddit](https://www.reddit.com/r/dotnet/comments/1uow6tc/winui_3_packaged_msix_launch_2_3x_slower_than/) |
| WinUI 3 MSIX first launch after install | 2.1–2.9 s before any managed code | [WindowsAppSDK #6963](https://github.com/microsoft/WindowsAppSDK/issues/6963), Nov 2026 |
| Native app launch | no published apples-to-apples number; native apps do not boot a browser | — |

The binary size comparison is not apples-to-apples: SwiftUI/AppKit live in the OS, so 0.34 MB excludes the "engine". What it does show is that a native app has no browser-engine floor.

**Text editing.** This is the strongest argument for native, and the strongest warning.

On macOS, the framework text views give you a lot for free. Apple's WWDC26 TextKit session says: "With these, you get an incredible amount for free. Text input, selection, accessibility, undo and redo, dictation, inline predictions, and more." That applies to `NSTextView`, `UITextView` and SwiftUI `TextEditor`; the session's second path, a custom TextKit view, gives control but "you give up everything that the framework text views provide". [WWDC26 TextKit](https://developer.apple.com/videos/play/wwdc2026/370/)

The caveat is SwiftUI's `TextEditor`. It became a rich-text editor only with iOS/macOS 26: binding to an `AttributedString` gives bold, italic, underline, fonts, colours, kerning, paragraph styling and Genmoji, plus a formatting-definition API for custom controls ([WWDC25 session 280](https://developer.apple.com/videos/play/wwdc2025/280/), [Apple docs](https://developer.apple.com/documentation/swiftui/building-rich-swiftui-text-experiences)). Before that it was plain text, and large-document behaviour is still the weak point: reports with the `String` binding show latency at 3,000–5,000 words and a 347,023-character string "very sluggish" for editing and selection ([StackOverflow 2021](https://stackoverflow.com/questions/65678715/editing-large-amounts-of-text-in-swiftui), [2023](https://stackoverflow.com/questions/77136540/achieving-apple-notes-app-smooth-text-editing-performance-on-ios)); a 2025 practitioner hit a selection crash and moved to a third-party `NSTextView` wrapper ([justdoswift](https://justdoswift.substack.com/p/choosing-a-text-editor-in-swiftui)). For precise control of Markdown styling, syntax hiding or viewport layout, the practical answer is still `NSTextView` or a custom TextKit 2 view. Bear did exactly that: its editor is C++/ObjC/Swift on TextKit, and it opens *Moby Dick* (206,052 words) in 55 ms. [Bear engineering](https://blog.bear.app/2023/08/behind-the-scenes-of-the-journey-to-bear-2/) A 2026 solo-built native notes app reports a 3.8 MB note parsing in ~12 ms, first screens styling in ~48 ms, and a ~6 ms keystroke cycle with AppKit + TextKit 2. [HelloNotes](https://hellotham.com/blog/2026-07-27-hellonotes-1-0/)

On Windows, `RichEditBox` is the native rich-text control, and it has a large-document problem. Microsoft's own issue says loading a 1 MB text file into `TextBox`/`RichTextBlock`/`RichEditBox` makes apps "unsustainably slow, or just crash"; a commenter measured a 600 KB `RichEditBox` load blocking the UI for 2 seconds. [microsoft-ui-xaml#1842](https://github.com/microsoft/microsoft-ui-xaml/issues/1842) Text selection performance in `TextBox`/`RichEditBox` is a separate open bug ([#9498](https://github.com/microsoft/microsoft-ui-xaml/issues/9498)). And IME is not automatically safe: the candidate window is not shown in unpackaged WinUI 3 apps on Windows 11 build 26300 ([#12554](https://github.com/microsoft/microsoft-ui-xaml/issues/12554), Nov 2026), and `TextBox`/`AutoSuggestBox` inside a `MenuFlyout` does not respond to IME ([#10989](https://github.com/microsoft/microsoft-ui-xaml/issues/10989)). If you want a Bear-quality editor on Windows, you are writing a custom text engine — which is what the Inklet app did (memory-mapped file, per-line layouts, `CoreTextEditContext` for IME). [Inklet changelog](https://github.com/John-Donnelly/Inklet/blob/master/CHANGELOG.md)

So: macOS native gives you the best text editing for free; Windows native gives you a control that is fine for small notes and degrades badly for book-length ones. "Native" is not one quality level.

**Packaging.** macOS: Xcode, Developer ID, notarisation, hardened runtime, App Sandbox for the Store, Sparkle for direct-download updates. Windows: MSIX (Store re-signs; free) or MSI/EXE with Authenticode; unpackaged WinUI 3 needs the Windows App SDK runtime installed or self-contained deployment, which Microsoft says is slower to load and uses more memory. [Microsoft deploy overview](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/deploy-overview) Two pipelines, two signing identities, two update mechanisms.

**Consistency.** Per-platform perfection, at the cost of implementing every feature twice. A bug fix in the macOS editor does not fix Windows, and the two editors will diverge.

**Ecosystem.** SwiftUI/AppKit and WinUI 3 are mature but OS-locked; you need two skill sets. A TS/Rust developer learns Swift and C#/XAML. Release cadence is the OS cadence (annual), not a framework's.

**Apps.** Bear, Apple Notes, HelloNotes (macOS); OneNote (Windows, native but not a WinUI 3 showcase) and Notepad (Windows 11's WinUI 3 rewrite). Bear is the existence proof that a native TextKit editor can be both fast and rich; HelloNotes is the 2026 proof that one developer can build one.

---

### 1.7 Local server + browser

**Architecture.** A small server (Go, Rust, Node, Python) owns files and an index; the UI is a web app in the user's browser, talking HTTP/WebSocket to localhost. There is no app bundle to sign. SilverBullet is the clearest example: the server owns file access and serves the client; the client does editing, indexing, Space Lua and plugs; a service worker provides offline cache and sync. [SilverBullet architecture](https://docs.silverbullet.md/Reference/Internals/Architecture) Its ADR is explicit that all application logic moved to the client, the server became "a file store", and the trade-off is that every client rebuilds its own index — "cold starts of clients can be quite expensive for large spaces". [SilverBullet ADR 007](https://docs.silverbullet.md/Reference/Internals/ADR/007%20Core%20Application%20Logic%20on%20the%20Client)

**Footprint.**

| Measurement | Value | Source / method |
|---|---|---|
| SilverBullet server binary, Linux x86_64 zip | **21.1 MB** | GitHub release 3.0.1, asset size; [release](https://github.com/silverbulletmd/silverbullet/releases/tag/3.0.1) |
| SilverBullet `sb` CLI, Linux x86_64 zip | 4.0 MB | same |
| SilverBullet server memory | "single to low double digits" MB after the Rust rewrite | [ADR 007](https://docs.silverbullet.md/Reference/Internals/ADR/007%20Core%20Application%20Logic%20on%20the%20Client) |
| SilverBullet docs' server guidance | "a few hundred megabytes of RAM is sufficient" | [server deployment](https://docs.silverbullet.md/Administration/Server/Server%20Deployment); generic deployment guidance that conflicts with the ADR's lower figure |
| Browser memory | not included in the server figure; the browser tab is a separate Chromium/WebKit process tree | — |
| Startup | no published number; server start + browser tab + client index build | — |

**Text editing.** You get the browser's text stack, which is the same Chromium/WebKit stack as Electron/Tauri, with the same strengths (IME, selection, bidi, spellcheck, accessibility) and the same caveat (rich editors own their undo). The difference is that the user chooses the browser, so you support Chrome, Firefox and Safari rather than one bundled engine. That is either a feature (no installer) or a bug (three engines, no control).

**Packaging.** A single binary or Docker image; no app-bundle signing, no notarisation, no installer, no auto-update. That is the lowest distribution burden of any option. The costs move to operations: the user must start a server, pick a port, handle auth/TLS if it listens beyond localhost, and keep it running. SilverBullet also ships a desktop app that embeds the server ([desktop docs](https://docs.silverbullet.md/Administration/Desktop/Install)); Actual Budget ships an Electron wrapper around the same local-server architecture ([Actual architecture](https://actualbudget.org/docs/contributing/project-details/architecture/)). Jupyter is the same shape at a larger scale: browser client, Jupyter Server, separate kernel process over ZeroMQ. [Jupyter architecture](https://docs.jupyter.org/en/stable/projects/architecture/content-architecture.html)

**Consistency.** Depends on the user's browser. Safari/WebKit and Firefox/Gecko differ from Chromium in CSS, fonts, IME edge cases and accessibility. You also inherit browser behaviors that are wrong for an app: tab throttling in the background, zoom affecting layout, Ctrl+W closing the app, no native menu bar, drag-and-drop of files into the page.

**Ecosystem.** The web stack is the most mature ecosystem in the world; the "app framework" is whatever you choose. SilverBullet 3.0.1 (26 Nov 2026) is actively developed; Actual, Jupyter and Syncthing prove the pattern at scale. Syncthing is the purest version: one Go binary, an embedded HTML/JS GUI served on `127.0.0.1:8384`, a REST API, and no separate desktop shell at all. [Syncthing GUI docs](https://docs.syncthing.net/dev/web.html), [REST API](https://docs.syncthing.net/dev/rest.html)

**Apps and complaints.** SilverBullet users get a local-first Markdown space with Lua scripting; the known cost is client-side indexing on large spaces (author's own statement). Actual users get a local SQLite database and an Electron shell; the architecture is a Node child process + WebSocket + React UI, which is a local server wearing a desktop coat. Jupyter adds a server, port and kernel lifecycle on top of the browser UI — that is the operational cost of the pattern, independent of text editing.

---

## 2. Cross-stack measurements

### 2.1 Small real app, Windows 11 (same benchmark, same app)

The cleanest comparison is adarSonmez's repo: one 10,000-row virtualized list with search, sort, CRUD and JSON storage, built six times, measured on one Windows 11 machine, medians of 10 warm runs. Electron and Tauri run the **exact same React bundle**, so the gap is the shell.

| Stack | On disk | Installer | Cold start | Warm start | Idle working set | Idle private | Processes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Electron 45 | 357.1 MB | 115.7 MB | 725 ms | **546 ms** | 348 MB | 220 MB | 4 |
| Tauri 2 + WebView2 | **4.1 MB** | **1.3 MB** | 1,162 ms | 614 ms | 407 MB | **212 MB** | 7 |
| Flutter 3.47 | 26.5 MB | — | 3,067 ms | 2,336 ms | **197 MB** | 207 MB | 1 |
| .NET MAUI XAML (WinUI 3) | 272.9 MB | — | 3,005 ms | 1,618 ms | 267 MB | 209 MB | 1 |
| .NET MAUI Blazor (WebView2) | 285.8 MB | — | 5,030 ms | 1,366 ms | 603 MB | 343 MB | 7 |

Source: [adarSonmez/desktop-framework-benchmark](https://github.com/adarSonmez/desktop-framework-benchmark), AMD Ryzen 7 7840HS, 15 GB RAM, Windows 11 build 26300. MAUI rows are included because they are the closest thing to a WinUI 3 measurement in the same harness; they are not native WinUI 3.

### 2.2 Counter app, Windows 11 (second harness)

| Stack | On disk | Installer | Idle private | Notes |
|---|---:|---:|---:|---|
| Tauri 2.12 | **3.00 MB** | **1.05 MB** | 142 MB | 7 processes; one later run 143.9 MB |
| Electron 44.4 | 367.40 MB | 106.1 MB | 149 MB | **one run only** |
| Wails 2.16 | 11.19 MB | — | 205–209 MB | 7 processes |
| WPF .NET 10, framework-dependent | 0.16 MB | — | **74.3 MB** | needs .NET runtime |
| Avalonia 12.1, framework-dependent | 26.86 MB | — | not measured | needs .NET 10 runtime |
| Avalonia 12.1, Native AOT | 34.68 MB | — | not measured | self-contained |

Source: [Dawloom](https://dawloom.com/blog/tauri-vs-electron-vs-wpf-benchmark/), Windows 11 laptop, 15 s after launch, all child processes. The Electron figure is a single run, so the Tauri/Electron memory gap here is "about the same", not 5×. The WPF row is the useful control: a native toolkit with no browser engine uses half the memory.

### 2.3 Shell floor, macOS hello-world

| Stack | On disk | Zip | Time to window / first frame | Idle footprint | Source |
|---|---:|---:|---:|---:|---|
| Tauri | 3.9 MB | 1.7 MB | 372 ms | 65.1 MB | Carson, M4, 20 launches |
| Electron | 252.2 MB | 113.8 MB | 449 ms | 89.2 MB | same |
| Tauri | 7.3 MiB | — | 377 ms | 59.5 MiB | Wolinski, M1 Pro, 30 launches |
| Electron | 268.7 MiB | — | 326 ms | 86.0 MiB | same |

The shell floor is roughly **60–90 MB and 300–450 ms** on macOS, and **200–350 MB and 350–750 ms** on Windows for a real app. Native is below that; Flutter's engine is above it; local-server adds a server and a browser.

### 2.4 What the spread means

1. **Disk is where Tauri's advantage is real.** 3–4 MB vs 250–370 MB is 60–120×. That is a product difference (download time, enterprise policy, "small tool" feel), not a rounding error.
2. **Runtime memory is not 10×.** With a real app on Windows, Tauri's private memory was 212 MB vs Electron's 220 MB; working set was *higher* for Tauri (407 vs 348 MB) because WebView2's helpers are counted. On macOS hello-world, the gap is ~1.4×. Hopp's six-window test (172 vs 409 MB) shows that window count widens the gap, because Electron starts a renderer per window.
3. **Startup is a tie or a Tauri loss.** Electron won three of four same-app comparisons (273 vs 311 ms; 326 vs 377 ms; 725 vs 1,162 ms); Tauri won one (449 vs 372 ms). "Rust is faster" does not translate to faster first paint when the OS webview has to initialize.
4. **Flutter's engine initialization is the outlier.** 2+ seconds before Dart `main()` on one Windows machine is a different class of cold start from a webview shell. It may be machine-specific; it is not a number to ignore.

---

## 3. Text editing: what you get, what breaks

### 3.1 Matrix

`✓` = usable out of the box; `◐` = works with caveats or per-platform gaps; `✗` = not provided / must build.

| Stack | IME | Selection | Undo/redo | Accessibility | Bidi | Spellcheck | Rich text component |
|---|---|---|---|---|---|---|---|
| Electron | ✓ | ✓ | ✓ (plain text); editor-owned for rich | ✓ (gated tree, APIs) | ✓ | ✓ (Hunspell / native macOS) | ✓ CodeMirror, ProseMirror, Lexical, TipTap |
| Tauri 2 | ✓ macOS/Windows; ◐ Linux | ✓ | ✓; editor-owned | ◐ (focus bugs) | ✓ | ◐ (off by default on WebKitGTK) | ✓ same web editors |
| Wails 3 | ✓ macOS/Windows; ◐ Linux | ✓ | ✓; editor-owned | ◐ | ✓ | ◐ (same gap) | ✓ same web editors |
| Flutter | ◐ (active bug trail) | ✓ | ✓ | ◐ desktop | ◐ | ◐ (bring a service) | ✗ (`super_editor`, `flutter_quill`, or DIY) |
| Avalonia 12 | ◐ (edge-case bugs) | ✓ | ✓ | ✓ (AT-SPI2 since 12.0) | ◐ | ✗ (open feature request) | ✗ free; paid `RichTextEditor` |
| Native macOS | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ `NSTextView` |
| Native Windows | ◐ (unpackaged IME bug) | ◐ (large-file perf) | ✓ | ✓ | ✓ | ✓ | ✓ `RichEditBox`, but degrades badly at ~1 MB |
| Local server + browser | ✓ (browser-dependent) | ✓ | ✓; editor-owned | ✓ (browser-dependent) | ✓ | ✓ | ✓ web editors |

### 3.2 What breaks, specifically

**Electron.** The text stack is Chromium's, so the failure modes are Chromium's. (a) The accessibility tree is not built until AT is detected; enabling it "can significantly affect performance", and on Linux Chromium/Electron expose only an `application → frame` skeleton until launched with `--force-renderer-accessibility`. [xa11y](https://xa11y.dev/explanation/accessibility-quirks/) (b) On macOS, a Chromium line-API bug broke VoiceOver Braille display alignment for about a year, affecting native textareas and ARIA textboxes alike; fixed in Chromium 152 / Electron 43.6+ ([VS Code #319725](https://github.com/microsoft/vscode/issues/319725)). (c) Spellcheck dictionaries are downloaded from a Google CDN by default; for an offline-first app, override the URL or ship dictionaries ([docs](https://www.electronjs.org/docs/latest/tutorial/spellchecker)). (d) IME on Linux is Chromium's, which is generally good but depends on the GTK/IBus stack; I found no Electron-specific Linux IME issue comparable to Tauri's.

**Tauri / Wails.** The split is by engine, not by framework. macOS WKWebView and Windows WebView2 are good; Linux WebKitGTK is where text input, spellcheck and rendering break (see §1.2). For a text app, the Linux IME issue is the one that would make a user say "this app does not work": the candidate window outside the input, fcitx5 not switching, Chinese input failing. These are not cosmetic.

**Flutter.** Flutter owns the text pipeline, so every OS input method is a port. The 2026 bugs are exactly the kind that a text-heavy app cannot ship with: a Linux crash on surrogate-pair deletion, Windows IME context lifecycle, macOS text input migration still WIP, RTL emoji insertion. The framework is improving (3.50), but the bug trail is the evidence of the tax. Rich text is a separate build-vs-buy decision on top.

**Avalonia.** `TextBox` is fine for a search box or a title; it is not a rich-text editor. The first-party `RichTextEditor` is paid, and the free path is a community control that describes itself as a "poor-man's version". Spellcheck is a missing feature. IME works in the common case but has multi-window and Linux dead-key bugs. If the product's core is "a beautiful text editor", this stack asks you to either pay or build.

**Native.** macOS is the only stack where a framework text view gives you IME, selection, accessibility, undo/redo, dictation and inline predictions "for free" (Apple's words). Windows is the opposite: `RichEditBox` is the native rich control, and it is known to choke at 1 MB, with a 600 KB load blocking the UI for 2 seconds. SwiftUI's `TextEditor` is not a full substitute on macOS either: it gained `AttributedString` rich text in macOS 26, but its large-document behaviour is still reported as sluggish, and precise Markdown styling leads back to `NSTextView`. The native path is excellent if you accept `NSTextView` on macOS and a custom engine on Windows; it is not "free on both".

**Local server.** The browser's text stack is the same as Electron's/Tauri's on Chromium, and it is the user's choice on Firefox/Safari. You get good IME/a11y/spellcheck for free, but you lose native menus, native drag-and-drop, and control over the browser's keyboard shortcuts. Undo is the editor library's, same as any web editor.

---

## 4. Packaging and distribution burden

| Stack | macOS | Windows | Linux | Auto-update | Store / sandbox |
|---|---|---|---|---|---|
| **Electron** | Developer ID + notarise + hardened runtime + JIT entitlements; sign nested helper apps inside-out; DMG/zip | NSIS/Squirrel + Authenticode; SmartScreen reputation; MSIX for Store | AppImage/deb/rpm | First-class (`autoUpdater`/Squirrel/electron-updater) | MAS sandbox + security-scoped bookmarks; helper entitlements |
| **Tauri 2** | Developer ID + notarise; DMG/app; ad-hoc possible | NSIS/MSI; WebView2 bootstrapper (online/offline/fixed); Authenticode | AppImage/deb/rpm; build on oldest glibc you support | Updater plugin + signed manifest (minisign) | MAS sandbox + provisioning profile; scoped bookmarks **not built in** ([#3716](https://github.com/tauri-apps/tauri/issues/3716)) |
| **Wails 3** | codesign/notarise; Wake supports Apple signing + notarisation (Go-generated Developer ID signatures unverified) | NSIS/MSIX; WebView2; Authenticode via Wake | AppImage/deb/rpm; GTK4/WebKitGTK 6.0 default; GTK3 legacy tag | Not in v3.0 feature list; DIY | No first-class MAS/sandbox story found |
| **Flutter** | Xcode sign + notarise; entitlements/sandbox; DMG | MSIX (`msix`) or Inno/NSIS + Authenticode; VC++ redistributables | deb/AppImage/Snap/Flatpak | No framework updater; store/Sparkle/WinGet/third-party | MAS sandbox + entitlements; Store via MSIX |
| **Avalonia** | `dotnet publish` + codesign/notarise; DMG; MAS possible | MSIX or installer + Authenticode; .NET runtime or self-contained | deb/rpm/AppImage | No framework updater; Velopack common | MAS sandbox; Windows Store MSIX |
| **Native** | Xcode + Developer ID + notarise + MAS sandbox; Sparkle | MSIX (Store re-signs, free) or MSI/EXE + Authenticode; Windows App SDK runtime or self-contained | (no Linux target) | Sparkle / MSIX / Store | MAS sandbox; MSIX |
| **Local server** | Sign the binary if distributing a download (Gatekeeper); no installer | Sign the `.exe` if distributing; no installer | Binary/tarball/Docker; distro packages optional | None built in; `syncthing upgrade`-style or Docker pull | No sandbox; localhost auth/TLS is your job |

Sources: Electron [code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) and [notarization](https://www.electron.build/v26/docs/features/code-signing/notarization/); Tauri [macOS signing](https://v2.tauri.app/distribute/sign/macos/), [App Store](https://v2.tauri.app/distribute/app-store/), [Windows installer](https://v2.tauri.app/distribute/windows-installer/); Wails [v3.1](https://wails.io/blog/wails-v3-1-released/); Flutter [macOS build](https://docs.flutter.dev/platform-integration/macos/building); Microsoft [code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [WinUI unpackaged](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/unpackage-winui-app); Apple [sandbox file access](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox.md).

### The money and the paperwork

- Apple Developer Program is **$99/year**; notarisation requires a Developer ID certificate and a Mac (or macOS CI runner). A free account can sign but not notarise. [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/)
- Windows code signing in 2026: Microsoft Store MSIX is re-signed by Microsoft for free; Azure Artifact Signing (formerly Trusted Signing) is **$9.99/month** but individual developers are limited to the US/Canada; OV certificates are **$129–$300/year** and require an HSM/token; EV is **$349+/year** and, since 2024, **no longer bypasses SmartScreen** — it builds reputation like OV. [Microsoft code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [2026 price survey](https://onesign.sg/blog/industry-news/code-signing-certificate-prices-2026)
- SmartScreen still warns on a new signed app until it accumulates "several weeks and hundreds of clean installs"; signing mainly preserves publisher reputation across releases. [Indie signing guide](https://zeroraised.com/blog/how-to-code-sign-a-windows-app-as-an-indie-developer)
- macOS notarisation is not App Review; it is an automated scan. It requires a valid Developer ID signature, hardened runtime, a secure timestamp, and no prohibited entitlements. Electron needs `allow-jit` and `allow-unsigned-executable-memory`; Tauri's bundler signs inside-out but does not sign files you add under `bundle > macOS > files`, and notarisation credentials fail soft (a green CI job can still produce an un-notarised app). [Notarisation in CI](https://aipps.dev/articles/electron-tauri-macos-notarization-ci-signing-order-nested-helpers-entitlements)

---

## 5. Cross-platform consistency and the complaints users file

| Stack | What is consistent | What users actually complain about |
|---|---|---|
| **Electron** | One Chromium → same CSS, fonts, JS, IME across OSes | Installer size (100–350 MB), idle memory (~90–350 MB), startup (0.3–0.7 s shell; seconds with app data), native feel, a11y; app-level: vault indexing, plugins, graph |
| **Tauri 2** | Nothing rendering-wise; same code runs on three engines | Linux: IME, spellcheck off, backdrop-filter/border-radius/box-shadow, NVIDIA crashes, Wayland blur; macOS: first-frame stalls when occluded, old WebKit on old OS; Windows: WebView2 bootstrap/runtime |
| **Wails 3** | Same three-engine caveat; Linux stack is GTK4/WebKitGTK 6.0 | Same Linux text/IME class; smaller community means fewer known workarounds; v3 port churn |
| **Flutter** | Pixel-identical rendering everywhere | IME/selection behavior differs by OS; a11y lags; engine init ~2 s in one benchmark; AppFlowy's 15 s Linux launch / 10–40 s Windows freezes; Wayland lag |
| **Avalonia** | One Skia renderer → consistent layout | HiDPI/multi-monitor scaling (RDM), Wayland backend experimental, IME edge cases, no spellcheck, paid rich text |
| **Native** | Perfect per OS, because it is per OS | Two codebases; SwiftUI `TextEditor` limits; WinUI `RichEditBox` large-file and IME bugs; feature divergence |
| **Local server** | Only what the browser normalizes | Browser matrix (Chromium/Gecko/WebKit), tab throttling/zoom/shortcuts, no native menus, server lifecycle, cold-start indexing on large spaces |

### The two complaints that matter most for a text app

1. **Linux text input.** This is the single most repeated cross-stack failure. Tauri has open IME positioning and fcitx5 issues; NoteGen tells users to switch to X11; WebKitGTK spellcheck is off unless enabled. Electron's Chromium does not have the same trail of open Tauri issues, which is a real advantage on Linux.
2. **Large-document editing.** Native Windows `RichEditBox` degrades badly at ~1 MB; SwiftUI `TextEditor` is sluggish at tens of thousands of characters; Flutter's text pipeline is still being fixed; web editors (CodeMirror) are the one stack with published large-document behavior: 1M lines virtualized to 61–89 DOM line elements, 4.1 ms/key on a 1 MB file, 31 ms/key at the end of a 50,000-character line. [SevyDevy](https://www.sevydevy.com/learn/browser-code-editor-design), [CodeMirror huge doc demo](https://codemirror.net/examples/million/), [DevOfCodes](https://devofcodes.com/open-editor.html)

---

## 6. Ecosystem maturity in 2026

| Stack | Release cadence | Language for a TS/Rust dev | Tooling | Learning curve | Adoption signal |
|---|---|---|---|---|---|
| **Electron** | Major every 8 weeks; latest 3 supported | TypeScript/JS | Forge, electron-builder, DevTools, huge plugin ecosystem | Low | Obsidian, VS Code, Slack, Logseq, Joplin |
| **Tauri 2** | Patches ~2 weeks; 2.13.0 Nov 2026; 3.0 alpha | Rust + TS | create-tauri-app, plugins, capabilities, DevTools | High (Rust + IPC + per-webview QA) | ~105k GitHub stars; Lokus, Spacedrive, Yaak |
| **Wails 3** | v3 stable Oct 2026; fortnightly minors since Dec 2026 | Go + TS | wails3 CLI, Taskfile/Wake | Medium (Go) | 121 tracked apps, mostly utilities |
| **Flutter** | Every few months (3.44 May, 3.50 Nov 2026) | Dart | flutter create/build, DevTools | Medium (new language) | AppFlowy (~69k stars), Superlist |
| **Avalonia** | 12.0 Apr, 12.1 Jul, 12.2 Nov 2026 | C#/XAML | dotnet CLI, templates, DevTools | Medium | 410M builds H1 2026; Lunacy, RDM, JetBrains |
| **Native** | OS annual | Swift + C# | Xcode, Visual Studio | High (two stacks) | Bear, Apple Notes, OneNote, HelloNotes |
| **Local server** | Continuous (SilverBullet 3.0.1 Nov 2026) | Any + web | Browser DevTools | Low for web devs | SilverBullet, Actual, Jupyter, Syncthing |

The learning-curve column is the one that most affects a solo developer. Tauri is not "Electron with Rust"; it is a second language, an IPC boundary, a capability system and three webviews. Wails removes the Rust tax but keeps the three-webview tax. Flutter/Avalonia remove the webview tax but add a new UI framework and, for rich text, a build-vs-buy problem. Native removes the framework tax but doubles the platform work.

---

## 7. Scoring against the orgx constraints

Scores are **judgements from the evidence above**, not measurements: 5 = best fit, 1 = worst. Equal weights; if "tiny footprint" or "instant startup" is weighted more heavily, the ranking changes (see the note after the table).

| Option | Instant startup | Tiny footprint | Keyboard-first | Text-heavy | Offline | Open source | Solo dev | Cross-platform | No images | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Electron** | 3 | 1 | 5 | 4 | 5 | 5 | 4 | 5 | 5 | **37** |
| **Tauri 2** | 3 | 5 | 4 | 3 | 5 | 5 | 3 | 3 | 4 | **35** |
| **Wails 3** | 3 | 4 | 4 | 3 | 5 | 5 | 3 | 3 | 4 | **34** |
| **Flutter desktop** | 1 | 3 | 3 | 2 | 5 | 5 | 2 | 4 | 3 | **28** |
| **Avalonia/.NET** | 4 | 3 | 3 | 2 | 5 | 4 | 2 | 3 | 3 | **29** |
| **Native SwiftUI + WinUI** | 5 | 5 | 5 | 4 | 5 | 5 | 1 | 1 | 5 | **36** |
| **Local server + browser** | 2 | 3 | 3 | 4 | 5 | 5 | 5 | 5 | 5 | **37** |

How to read the scores:

- **Electron's 37 is not a recommendation.** It wins on text editing, keyboard, cross-platform consistency and ecosystem; it loses badly on footprint and startup. It is the "rent one engine and one text stack" option.
- **Tauri's 35 is a footprint bet.** If "tiny footprint" is a hard constraint, Tauri is the only cross-platform GUI option that scores 5 there. It pays with three engines, Linux text-input risk, and a Rust learning curve.
- **Native's 36 is a two-codebase bet.** It has the best text editing on macOS and the best startup/footprint, but a solo developer must build and maintain two apps. The Windows text control weakens the "text-heavy" score.
- **Local server's 37 is a packaging bet.** It has the lowest distribution burden and the highest cross-platform reach, but the worst startup and no native integration. It is a different product shape, not just a different shell.
- **Flutter and Avalonia score lowest for this app**, not because they are bad frameworks, but because a text-heavy, keyboard-first notes app needs a mature rich-text editor, and neither gives you one for free (Flutter: build/third-party; Avalonia: paid Pro control).

---

## 8. Worry 1: is Electron's slowness the shell or the apps?

**Short answer: mostly the apps.** The shell sets a floor of roughly 60–90 MB idle and 300–450 ms to first frame on macOS, and 200–350 MB / 350–750 ms on Windows with a real app. Above that floor, the numbers are dominated by what the app puts in the renderer: indexing, plugins, graph simulation, and full-document work on the UI thread.

### The floor

| Measurement | Value | Source |
|---|---:|---|
| Empty Electron window, idle footprint | 86.0 MiB | Wolinski, M1 Pro, median of 10 |
| Empty Electron window, first frame | 326 ms | same, median of 30 |
| Electron hello-world, time to window | 449 ms | Carson, M4, median of 20 |
| Electron 10k-row app, idle working set | 348 MB | adarSonmez, Windows 11 |
| Electron 10k-row app, cold start | 725 ms | same |
| Electron 10k-row app, on disk | 357.1 MB | same |

That is heavy compared with a native app, but it is not "10 seconds to open a note". A 300 ms shell plus a fast renderer can feel instant.

### The app layer

| App / scenario | Measurement | Source |
|---|---|---|
| Obsidian, 999 files, startup | 2,016 ms total: initialization 1,260 ms, vault 233 ms, workspace 169 ms, core plugins 76 ms, community plugins 278 ms | [Obsidian forum, Jun 2026](https://forum.obsidian.md/t/performance-on-large-vaults/114864) |
| Obsidian, same vault with plugins on a bad run | 10,317 ms total: vault 3,806 ms, community plugins 4,247 ms | same |
| Obsidian, 10.5k files, typing | ~280 ms freeze every ~2.0 s; 88.8% of samples in `getAllPropertyInfos`, 8.0% in `updatePropertyInfoCache` | [Obsidian forum, Aug 2026](https://forum.obsidian.md/t/performance-280-ms-renderer-stall-every-2-seconds-in-large-vault-caused-by-getallpropertyinfos/117693) |
| Obsidian, 104k files | 27.1 s startup, 2.6–3.3 GB JS heap; 8.7 s with all plugins off; after moving 56k images out: 19.0 s, 892 MB | [Practitioner measurement, Jul 2026](https://note.com/biomatter/n/n1bd56290a730?hl=en) |
| Obsidian graph, 25,300 notes / 59,867 links | 14.4 s app busy, 556 freezes >50 ms, 124 ms/frame, +420 MB | [Speed Graph comparison](https://github.com/jrayas/speed-graph) |
| Logseq, ~2,000 pages / 430 journals | 4 minutes to open on a 2017 MacBook Pro SSD; 10+ minutes on a HDD | [Logseq forum](https://discuss.logseq.com/t/logseq-performance-very-bad-as-graph-grows/22314) |
| Logseq, 7,500 pages | >30 s startup; 10,000 pages crashed | [Goedel benchmark](https://www.goedel.io/p/tft-performance-logseq) |
| Logseq, 1,400–3,000 pages | 400 MB–1 GB memory; UI slowdowns as graph grows | [Logseq forum](https://discuss.logseq.com/t/im-moving-my-main-graph-away-from-logseq-here-are-the-reasons-why/15229) |

These are **app-level** failures: a full-vault property scan on the renderer main thread, a plugin doing its own indexing in the renderer, a graph layout that runs on the UI thread. The 280 ms stall is the clearest: the profiler points at `getAllPropertyInfos()` in `app.js`, not at Chromium.

### Is it "many DOM nodes"?

Partly, but that is a design choice. CodeMirror 6, the editor Obsidian uses, virtualizes: a 1,000,000-line file produced 61 line elements at the top and 89 after jumping to line 500,000; the DOM never held more than ~90 lines. [SevyDevy](https://www.sevydevy.com/learn/browser-code-editor-design) And the editor is fast on ordinary files: 4.1 ms of work per key on a 1 MB file, 31 ms/key at the end of a 50,000-character line. [DevOfCodes](https://devofcodes.com/open-editor.html)

The graph is the opposite case: it is canvas/WebGL (PixiJS), not DOM, and it still takes 124 ms/frame at 25k nodes in the built-in view. A WebGL replacement gets 8.3 ms/frame by moving layout to a worker/WASM and drawing instanced geometry. [Speed Graph](https://github.com/jrayas/speed-graph) So "many DOM nodes" is not the whole story; "work on the UI thread" is.

### What this means for the Electron reputation

Electron makes it easy to build an app where all state, indexing and plugins live in one renderer. When that happens, the shell gets blamed for the app's architecture. The same architecture in Tauri/WebView2 would be equally slow: WebView2 is Chromium, and the Windows benchmark above shows Tauri with **higher** working set and **slower** cold start for the same React app. Conversely, a disciplined Electron app with a worker-side index, virtualized editor and no plugin free-for-all can open a 1,000-file vault in ~2 s and type smoothly — which is what Obsidian does when plugins are controlled.

**Verdict:** Electron's slowness reputation is about **specific apps' data architecture** (full-vault scans, plugin indexing, graph layout) far more than about Chromium's shell. The shell's real costs are disk (~250–370 MB), idle memory (~90–350 MB) and a ~300–750 ms cold start. Those are real, but they are a different complaint from "it takes 10 seconds to open my notes".

---

## 9. Worry 2: webview fragmentation — what would actually bite a solo dev

### 9.1 The three engines you are really shipping

| Platform | Engine | Who controls the version | What that means |
|---|---|---|---|
| **Linux** | WebKitGTK 4.1 (Tauri 2, GTK3) or 6.0 (Wails 3, GTK4) | The distro's packages, not you | Version spread across distros; old engines on LTS; IME/a11y/spellcheck gaps; GPU driver bugs |
| **Windows** | WebView2 (Chromium) | Microsoft, Evergreen | Preinstalled on Win11 and Win10 1803+; bootstrapper for the rest; updates can change behavior under you; offline/fixed installers cost 127–180 MB |
| **macOS** | WKWebView (WebKit) | Apple, with OS updates | Old macOS = old WebKit; no WebGPU in WKWebView per one benchmark; first-frame stalls when the window is occluded |

### 9.2 Linux: the most likely place to lose a user

- **Version spread is structural.** Tauri's own table maps Ubuntu 22.04 to WebKitGTK 2.36 / Safari 16.0-equivalent; Debian 11 to 2.36; older distros to 2.32/2.28. The table is "very incomplete" by Tauri's own admission, and last updated 17 May 2026. [Tauri webview versions](https://v2.tauri.app/reference/webview-versions/) Tauri still targets GTK3/WebKitGTK 4.1; the GTK4/WebKitGTK 6.0 migration is an open wry PR (+8,426/−2,587) as of Oct 2026. [wry#1767](https://github.com/tauri-apps/wry/pull/1767) Wails v3 already defaults to GTK4 + WebKitGTK 6.0, but that raises the minimum distro bar and keeps a GTK3 legacy tag only through v3.0.x. [Wails v3](https://wails.io/blog/wails-v3-released/)
- **IME is the killer.** The candidate window can appear outside the input, so inline composition is impossible ([tauri#11412](https://github.com/tauri-apps/tauri/issues/11412)); Chinese input failed on Ubuntu 22.04 ([#11128](https://github.com/tauri-apps/tauri/issues/11128)); NoteGen's fcitx5 issue recommends X11 over Wayland ([note-gen#651](https://github.com/codexu/note-gen/issues/651)). For a text app used by anyone typing CJK or Vietnamese, this is a ship blocker, not a polish item.
- **Spellcheck is opt-in at the web-context level.** HTML `spellcheck="true"` is ignored until the app calls `webkit_web_context_set_spell_checking_languages`; the Wails PR adding options is still open ([#5087](https://github.com/wailsapp/wails/pull/5087)), and a real app documents the fix ([frostmail#208](https://github.com/frostyard/frostmail/pull/208)).
- **Rendering and GPU.** `backdrop-filter` missing on Ubuntu 24.04 ([#14811](https://github.com/tauri-apps/tauri/issues/14811)); `border-radius` wrong in WSL Ubuntu ([#14756](https://github.com/tauri-apps/tauri/issues/14756)); `box-shadow` only on moving targets ([#15176](https://github.com/tauri-apps/tauri/issues/15176)); transparent windows crash/ghost on NVIDIA ([#14924](https://github.com/tauri-apps/tauri/issues/14924)); text blurs after Wayland resize ([wry#1727](https://github.com/tauri-apps/wry/issues/1727)). Tauri's own Linux graphics page lists blank windows, flicker, resize crashes and `AcceleratedSurfaceDMABuf` errors, with env-var workarounds (`WEBKIT_DISABLE_DMABUF_RENDERER=1`, etc.). [Tauri Linux graphics](https://v2.tauri.app/develop/debug/linux-graphics/)
- **Accessibility.** WebKitGTK/Orca is weaker than Chromium's a11y; I found no equivalent of Electron's `setAccessibilitySupportEnabled` escape hatch in Tauri. This matters if you care about screen-reader users, and it is hard to test from one machine.

### 9.3 Windows: the least painful, with two traps

- **Bootstrapping.** WebView2 is part of Windows 11 and Windows 10 1803+; Tauri's installer runs the Evergreen bootstrapper if it is missing. That is fine online, but the offline installer adds ~127 MB and the fixed-version option adds ~180 MB (fixed binaries are over 250 MB), so the "3 MB app" becomes a 130–180 MB download in the exact environments (locked-down, offline) where small size matters most. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) Tauri lets you set `minimumWebview2Version` and choose the install mode. [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/)
- **Runtime updates are not yours.** Evergreen WebView2 updates with Edge. That is good for security and bad for reproducibility: a Microsoft update can change rendering or input behavior between your releases. The fixed-version mode buys reproducibility at the cost of size and manual security updates.
- **Accessibility focus.** WebView2 content can become unreadable and keyboard-unfocusable after the host window loses and regains activation ([tauri#15624](https://github.com/tauri-apps/tauri/issues/15624)); NVDA does not read a frameless Tauri window ([#12901](https://github.com/tauri-apps/tauri/issues/12901)); WebView2 itself has a history of being inaccessible to NVDA/JAWS ([WebView2Feedback#2330](https://github.com/MicrosoftEdge/WebView2Feedback/issues/2330)). Chromium's a11y is better than WebKitGTK's, but the host-window focus handoff is a Tauri/Wails-specific bug surface.
- **IME** is generally good on WebView2; the Windows-specific IME bugs I found are in WinUI 3 native controls, not WebView2.

### 9.4 macOS: good text, two sharp edges

- **WKWebView is tied to the OS.** Tauri's docs say the webview is "considered a core component" and "updated with the regular OS updates"; unsupported macOS versions do not get WebKit updates. [Tauri webview versions](https://v2.tauri.app/reference/webview-versions/) If you support macOS 12/13, you are shipping to Safari 15/16-era WebKit. That is usually fine for a text app, but it limits modern CSS/JS and changes the IME/selection behavior you test against.
- **First-frame stalls when the window is occluded.** Wolinski measured 4 of 50 Tauri launches taking >1 s to first frame (7.9 s, 29.1 s, 48.7 s, 80.2 s), and 5 of 5 hidden-window launches drawing no frame within 20 s; Electron drew in all five hidden launches. The page reported `document.visibilityState: "hidden"` even when the window was told to show. [Wolinski](https://wolinski.com/blog/tauri-vs-electron-ipc-memory.html) This is a macOS WKWebView behavior, not a Tauri bug per se, but it is Tauri's problem to explain. If your app waits for `requestAnimationFrame` before it calls itself ready, that wait can be very long.
- **WebGPU is gated in WKWebView**, per one benchmark's note ("Electron's only clear edges: per-call IPC and full WebGPU (WKWebView gates it)"). [Geobench](https://geobench.johncarmack.com/) For a text app this is irrelevant; for a graph view it matters.
- **Text/IME/spellcheck are good.** WKWebView uses the native text stack; spellcheck is the OS spellchecker; VoiceOver generally works. The a11y gaps are host-integration bugs (e.g. tray icon breaking `<select>` VoiceOver, [#15221](https://github.com/tauri-apps/tauri/issues/15221)), not text-engine gaps.

### 9.5 What would actually bite, ranked

1. **Linux IME for CJK/Vietnamese users.** Highest probability, highest severity, hardest to test. You need X11 and Wayland, fcitx and ibus, at least two distros, and a candidate-window test. Tauri has open bugs here; Wails inherits the same WebKitGTK text stack.
2. **Linux GPU/driver rendering.** Blank windows, resize crashes, blurred text on Wayland, NVIDIA DMABUF crashes. You cannot fix these upstream; you can ship env-var workarounds and a software-rendering fallback, which is a support burden.
3. **Windows offline/locked-down deployment.** The 3 MB app becomes 130–180 MB when WebView2 is not present. If your users are on managed Windows fleets, this is the difference between "approved" and "denied".
4. **macOS old-OS WebKit.** If you support macOS 12/13, you are testing against a 2021–2022 engine; modern CSS and some JS APIs will not be there. The first-frame occlusion stalls are a separate, stranger bug.
5. **Accessibility focus handoff on Windows.** A screen-reader user can tab away and come back to an unfocusable webview. Electron has its own a11y issues, but it has a documented API and a larger body of fixes.
6. **The three-engine test matrix.** Every UI change needs Chromium (Windows), WebKit (macOS) and WebKitGTK (Linux) checks. That is 3× the manual QA of Electron, and some bugs are upstream and unfixable by you.

### 9.6 What does *not* bite as much as feared

- **Basic HTML/CSS/text editing** works on all three engines. A simple outline editor with system fonts, no backdrop filters, no custom scrollbars and no WebGL should look and type acceptably on WebKitGTK.
- **WKWebView and WebView2 IME** are good. The IME horror stories are concentrated on Linux.
- **Spellcheck** is a known, fixable gap on WebKitGTK (call the API), not a fundamental limitation.
- **Startup** is not dramatically worse than Electron in practice; on macOS it is often better, on Windows often worse. The difference is smaller than the size difference.

---

## 10. Limits of this research

- **No single benchmark covers all seven options on all three OSes.** The Windows harness (adarSonmez, Dawloom) is the most comparable; the macOS numbers are hello-world or counter apps. Native, Avalonia and local-server startup/idle numbers are missing because I found no published measurement with a clear method.
- **Vendor claims are not measurements.** Tauri's "tiny and fast", Flutter's "native-compiled performance", Avalonia's build counts, and Wails' app-size claims are marketing or vendor figures, not harness results. Where I quote one, it is identified as a claim.
- **Some numbers are one run.** Dawloom's Electron memory is N=1; Hopp's six-window comparison is N=1; the Obsidian 104k-file figures are one practitioner's vault. They are directionally useful, not precise.
- **Several 2026 benchmark write-ups are independent blogs, not peer-reviewed.** I used them because they publish their method and raw numbers; where a number is a single run or the harness is unclear, I say so.
- **The Linux IME/a11y evidence is issue-tracker evidence.** Open issues prove the bugs exist; they do not prove every user hits them. The NoteGen report shows a real app choosing X11 as the workaround.
- **No paywalled sources were used.** If a source was paywalled, it is omitted rather than guessed.

---

## What actually differentiates these options

Three properties decide this choice; the rest is second-order.

**1. Who owns the text engine.** A text-heavy notes app lives or dies on its editor. The web stacks let you rent a mature one — CodeMirror 6, ProseMirror, Lexical — with virtualized rendering and published large-document behavior. macOS native gives you `NSTextView`, which Apple says provides input, selection, accessibility, undo/redo, dictation and inline predictions for free. Windows native gives you `RichEditBox`, which is fine until ~1 MB. Flutter and free Avalonia give you no mature rich-text editor: you build one, use an unverified third-party one, or pay for Avalonia Pro. This is months of schedule and the quality ceiling, and it dwarfs the difference between a 300 ms and a 500 ms cold start.

**2. One rendering engine or three.** Electron bundles Chromium: one engine, one bug surface, 250–370 MB on disk, ~90–350 MB idle. Tauri and Wails rent three system engines: 3–11 MB on disk, but WebKitGTK on Linux, WebView2 on Windows and WKWebView on macOS, each with its own IME, spellcheck, accessibility and CSS bugs. Flutter and Avalonia bundle one non-browser engine: consistent pixels, but you inherit a new text stack and a new set of platform integrations. The real trade is **one engine and a big download** versus **three engines and a small download** — not "fast" versus "slow". The startup and memory gaps at the app level are 1.0–1.4×, not 10×; the disk gap is 60–120×.

**3. One codebase or two.** Native gives the best text editing and OS integration per platform, and doubles the work: two editors, two signing pipelines, two feature sets, two sets of bugs. The local-server pattern gives the lowest distribution burden and the widest reach — a binary and a browser — but adds a server lifecycle, loses native menus/drag-and-drop, and makes startup depend on a browser tab and an index build. For a solo developer, this is the constraint that most often decides the architecture, because it is the one that cannot be outsourced to a framework.

The corollary: **"instant startup" and "tiny footprint" are not the deciding properties for this app.** No webview stack is instant; native is, but costs a second codebase. Tauri is tiny, but the runtime memory is close to Electron's and the Linux text risk is real. The app's text editing quality and the number of engines you are willing to support will decide whether the product feels like a notes app or like a browser wrapper.
