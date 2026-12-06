# The UI is a web app, shipped in an Electron shell

orgx is a single-user, text-heavy, keyboard-first notes app, so the editor is the product. The UI is a TypeScript web application rendered by Electron, with CodeMirror 6 as the editor engine: that rents a mature, virtualised text engine and ships one rendering engine everywhere, instead of owning a native text stack on two platforms.

## Considered Options

- **Tauri 2.** 60–120× smaller on disk, but only ~1.0–1.4× lighter at runtime, and it rents three system web engines. WebKitGTK's IME bugs on Linux are a ship blocker for anyone typing CJK or Vietnamese.
- **Local server + browser.** Lowest distribution burden, but no app window, no native menus, no global shortcut, and startup depends on a browser tab.
- **Native SwiftUI/AppKit.** The best text editing and OS integration on macOS, at the cost of a second codebase for Windows.
- **Terminal UI.** Cheapest to start, but the five hardest terminal problems are text editing and accessibility, which is the entire product.
- **Flutter, Avalonia, Wails.** No mature rich-text editor to rent, or the same three-engine problem with a smaller ecosystem.

## Consequences

- The app carries a ~60–90 MB floor on macOS and 200–350 MB on Windows. Accepted for a local personal tool.
- The shell is the swappable layer: the same web UI runs under Tauri or a local server later. The UI framework choice is the harder commitment, not the shell.
- Electron's reputation for slowness comes from app-level work, not Chromium, so the performance budget is ours to keep: no workspace-wide scans on the UI thread, ever.
