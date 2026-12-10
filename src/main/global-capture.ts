/**
 * The OS-level Quick Capture coordinator (issue #28).
 *
 * One module owns the global shortcut, the reusable floating panel and the
 * summon/dismiss lifecycle. The panel itself is a tiny renderer that reuses the
 * in-app `⌘N` overlay shell, so capture parsing, badges and the append path are
 * never duplicated. Writes are delegated back to the coordinator's caller,
 * which routes them through the main window (or the atomic save path when no
 * editor window exists).
 */

import type { BrowserWindowConstructorOptions } from 'electron'
import { IPC, type CapturePanelInfo, type GlobalCaptureStatus } from '../shared/api'

export const GLOBAL_CAPTURE_ACCELERATOR = 'CommandOrControl+Shift+Space'
export const GLOBAL_CAPTURE_TITLE = 'orgx Quick Capture'
export const GLOBAL_CAPTURE_NOTICE =
  'Global capture shortcut unavailable — ⌘⇧Space is already in use.'

/** The bar is 560px wide plus the panel's 8px breathing room on each side. */
const PANEL_WIDTH = 576
const PANEL_HEIGHT = 64
/** Anchored near the top of the active display, matching the overlay shell. */
const PANEL_TOP_RATIO = 0.14

export interface CapturePoint {
  x: number
  y: number
}

export interface CaptureRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CaptureDisplay {
  /** The usable area, already excused from the menu bar and Dock. */
  workArea: CaptureRect
  bounds: CaptureRect
}

export interface CaptureScreen {
  getCursorScreenPoint(): CapturePoint
  getDisplayNearestPoint(point: CapturePoint): CaptureDisplay
}

export interface GlobalShortcutLike {
  register(accelerator: string, callback: () => void): boolean
  unregister(accelerator: string): void
}

/** The subset of `BrowserWindow` the coordinator needs, so a test can fake it. */
export interface CaptureWindowLike {
  webContents: {
    send(channel: string, ...args: unknown[]): void
  }
  on(event: string, listener: (...args: unknown[]) => void): unknown
  show(): void
  showInactive(): void
  hide(): void
  focus(): void
  isVisible(): boolean
  isDestroyed(): boolean
  setPosition(x: number, y: number): void
  setAlwaysOnTop(flag: boolean, level?: string): void
  setVisibleOnAllWorkspaces(visible: boolean, options?: { visibleOnFullScreen?: boolean }): void
  destroy?(): void
}

export interface GlobalCaptureOptions {
  platform: NodeJS.Platform
  globalShortcut: GlobalShortcutLike
  screen: CaptureScreen
  preloadPath: string
  createWindow: (options: BrowserWindowConstructorOptions) => CaptureWindowLike
  loadWindow: (window: CaptureWindowLike) => Promise<void>
  /** False until a Workspace is active; capture must then write nothing. */
  canCapture: () => boolean
  /** Write one capture line through the single existing append path. */
  writeCapture: (line: string) => Promise<boolean>
  onShortcutUnavailable?: (notice: string) => void
  /** True when a real main window is visible, so focus belongs there. */
  hasVisibleMainWindow?: () => boolean
  /** macOS: leave the app only when no main window is on screen. */
  hideApp?: () => void
  /** Playwright runs the panel without stealing the machine's focus. */
  showInactive?: boolean
  focusable?: boolean
  now?: () => number
}

export interface GlobalCapture {
  /** Register the OS shortcut; false (with a notice) when it is taken. */
  register(): boolean
  unregister(): void
  status(): GlobalCaptureStatus
  summon(): Promise<boolean>
  dismiss(): void
  toggle(): Promise<boolean>
  submit(line: string): Promise<boolean>
  isVisible(): boolean
  panelInfo(): CapturePanelInfo | null
  dispose(): void
}

/** Centre the panel on the cursor's display and anchor it at 14% of its height. */
export function capturePanelBounds(display: CaptureDisplay): CaptureRect {
  const area = display.workArea ?? display.bounds
  const width = Math.max(240, Math.min(PANEL_WIDTH, area.width - 48))
  const x = Math.round(area.x + (area.width - width) / 2)
  const y = Math.round(area.y + area.height * PANEL_TOP_RATIO)
  return { x, y, width, height: PANEL_HEIGHT }
}

/**
 * A native non-tiling panel on macOS (NSPanel), a frameless floating window
 * elsewhere. The distinct title lets a tiling window manager match it apart
 * from the main `orgx` window.
 */
export function captureWindowOptions(
  platform: NodeJS.Platform,
  bounds: CaptureRect,
  preloadPath: string,
  focusable = true
): BrowserWindowConstructorOptions {
  const options: BrowserWindowConstructorOptions = {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: GLOBAL_CAPTURE_TITLE,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    focusable,
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  }

  if (platform === 'darwin') options.type = 'panel'
  return options
}

export function createGlobalCapture(options: GlobalCaptureOptions): GlobalCapture {
  let registered = false
  let notice: string | null = null
  let panel: CaptureWindowLike | null = null
  let panelOptions: BrowserWindowConstructorOptions | null = null
  let panelBounds: CaptureRect | null = null
  let panelWorkArea: CaptureRect | null = null
  let ready: Promise<void> | null = null
  let panelReady = false
  let summonedBefore = false
  let alwaysOnTopLevel: string | null = null
  let visibleOnAllWorkspaces = false

  function displayForCursor(): CaptureDisplay {
    return options.screen.getDisplayNearestPoint(options.screen.getCursorScreenPoint())
  }

  function createPanel(): CaptureWindowLike {
    const display = displayForCursor()
    const bounds = capturePanelBounds(display)
    const windowOptions = captureWindowOptions(
      options.platform,
      bounds,
      options.preloadPath,
      options.focusable ?? true
    )
    const created = options.createWindow(windowOptions)

    panel = created
    panelOptions = windowOptions
    panelBounds = bounds
    panelWorkArea = display.workArea ?? display.bounds
    panelReady = false
    summonedBefore = false

    if (options.platform === 'darwin') {
      visibleOnAllWorkspaces = true
      alwaysOnTopLevel = 'floating'
      try {
        created.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
        created.setAlwaysOnTop(true, 'floating')
      } catch {
        // Some virtualised displays refuse the Space/level calls; the panel
        // still works as a normal floating window.
      }
    }

    created.on('blur', () => {
      if (panel !== created) return
      // A click outside dismisses without writing. A programmatic hide cannot
      // re-enter here because `isVisible()` is already false.
      if (created.isVisible()) dismiss()
    })

    created.on('closed', () => {
      if (panel !== created) return
      panel = null
      panelOptions = null
      panelBounds = null
      panelWorkArea = null
      panelReady = false
      ready = null
      summonedBefore = false
    })

    // Loading starts now, but nothing is shown until the first summon. That
    // keeps a cold start inside its budget: no second renderer is created at
    // launch, and repeat summons reuse this warm window.
    ready = options
      .loadWindow(created)
      .catch(() => {
        // A failed load leaves the panel hidden; the next summon retries.
      })
      .then(() => {
        if (panel === created) panelReady = true
      })

    return created
  }

  function ensurePanel(): CaptureWindowLike {
    if (panel !== null && !panel.isDestroyed()) return panel
    return createPanel()
  }

  function reposition(win: CaptureWindowLike): void {
    const display = displayForCursor()
    const bounds = capturePanelBounds(display)
    try {
      win.setPosition(bounds.x, bounds.y)
    } catch {
      // A display that vanished between calls keeps the old position; the
      // panel is still usable.
    }
    panelBounds = bounds
    panelWorkArea = display.workArea ?? display.bounds
  }

  function dismiss(): void {
    const win = panel
    if (win === null || win.isDestroyed()) return

    win.hide()
    // Only leave the app when no main window is on screen; otherwise the main
    // window must stay exactly as the person left it.
    if (
      options.platform === 'darwin' &&
      options.hideApp !== undefined &&
      options.hasVisibleMainWindow?.() !== true
    ) {
      options.hideApp()
    }
  }

  async function summon(): Promise<boolean> {
    if (!options.canCapture()) return false

    const win = ensurePanel()
    if (!panelReady && ready !== null) await ready
    if (panel !== win || win.isDestroyed()) return false

    reposition(win)
    if (summonedBefore) win.webContents.send(IPC.captureReset)
    summonedBefore = true

    if (options.showInactive === true) win.showInactive()
    else win.show()
    win.focus()
    return true
  }

  async function toggle(): Promise<boolean> {
    if (panel !== null && panel.isVisible()) {
      dismiss()
      return false
    }
    return summon()
  }

  async function submit(line: string): Promise<boolean> {
    if (line.trim() === '' || !options.canCapture()) return false

    let written = false
    try {
      written = await options.writeCapture(line)
    } catch {
      written = false
    }

    if (written) dismiss()
    return written
  }

  function register(): boolean {
    if (registered) return true

    let ok = false
    try {
      ok = options.globalShortcut.register(GLOBAL_CAPTURE_ACCELERATOR, () => {
        void toggle()
      })
    } catch {
      ok = false
    }

    registered = ok
    if (!ok) {
      notice = GLOBAL_CAPTURE_NOTICE
      options.onShortcutUnavailable?.(notice)
    }
    return ok
  }

  function unregister(): void {
    if (!registered) return
    registered = false
    try {
      options.globalShortcut.unregister(GLOBAL_CAPTURE_ACCELERATOR)
    } catch {
      // Shutdown must continue even if the platform refuses the unregister.
    }
  }

  function panelInfo(): CapturePanelInfo | null {
    if (panelOptions === null) return null
    return {
      title: String(panelOptions.title ?? GLOBAL_CAPTURE_TITLE),
      type: typeof panelOptions.type === 'string' ? panelOptions.type : null,
      frame: panelOptions.frame === true,
      resizable: panelOptions.resizable === true,
      minimizable: panelOptions.minimizable === true,
      maximizable: panelOptions.maximizable === true,
      fullscreenable: panelOptions.fullscreenable === true,
      skipTaskbar: panelOptions.skipTaskbar === true,
      alwaysOnTop: panelOptions.alwaysOnTop === true,
      alwaysOnTopLevel,
      visibleOnAllWorkspaces,
      bounds: panelBounds,
      workArea: panelWorkArea,
      visible: panel !== null && !panel.isDestroyed() && panel.isVisible()
    }
  }

  return {
    register,
    unregister,
    status: () => ({ registered, notice }),
    summon,
    dismiss,
    toggle,
    submit,
    isVisible: () => panel !== null && !panel.isDestroyed() && panel.isVisible(),
    panelInfo,
    dispose: () => {
      unregister()
      const win = panel
      panel = null
      panelOptions = null
      panelBounds = null
      panelWorkArea = null
      panelReady = false
      ready = null
      if (win !== null && !win.isDestroyed()) {
        try {
          win.hide()
          win.destroy?.()
        } catch {
          // A platform that already tore the window down needs no help.
        }
      }
    }
  }
}
