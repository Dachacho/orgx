import type { BrowserWindowConstructorOptions } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import {
  capturePanelBounds,
  captureWindowOptions,
  createGlobalCapture,
  GLOBAL_CAPTURE_ACCELERATOR,
  GLOBAL_CAPTURE_NOTICE,
  GLOBAL_CAPTURE_TITLE,
  type CaptureDisplay,
  type CaptureWindowLike,
  type GlobalCaptureOptions,
  type GlobalShortcutLike
} from '../../src/main/global-capture'

class FakeShortcut implements GlobalShortcutLike {
  registerResult = true
  registrations: { accelerator: string; callback: () => void }[] = []
  unregistered: string[] = []

  register(accelerator: string, callback: () => void): boolean {
    this.registrations.push({ accelerator, callback })
    return this.registerResult
  }

  unregister(accelerator: string): void {
    this.unregistered.push(accelerator)
  }
}

class FakeWindow implements CaptureWindowLike {
  readonly webContents = {
    send: (channel: string, ...args: unknown[]): void => {
      this.sent.push({ channel, args })
    }
  }

  readonly sent: { channel: string; args: unknown[] }[] = []
  readonly positions: { x: number; y: number }[] = []
  readonly alwaysOnTopCalls: { flag: boolean; level?: string }[] = []
  readonly allWorkspacesCalls: { visible: boolean; options?: { visibleOnFullScreen?: boolean } }[] =
    []

  visible = false
  destroyed = false
  focused = false
  shownWith: 'show' | 'showInactive' | null = null
  private readonly listeners = new Map<string, ((...args: unknown[]) => void)[]>()

  on(event: string, listener: (...args: unknown[]) => void): this {
    const listeners = this.listeners.get(event) ?? []
    listeners.push(listener)
    this.listeners.set(event, listeners)
    return this
  }

  emit(event: string): void {
    for (const listener of this.listeners.get(event) ?? []) listener()
  }

  show(): void {
    this.visible = true
    this.shownWith = 'show'
  }

  showInactive(): void {
    this.visible = true
    this.shownWith = 'showInactive'
  }

  hide(): void {
    this.visible = false
  }

  focus(): void {
    this.focused = true
  }

  isVisible(): boolean {
    return this.visible
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  setPosition(x: number, y: number): void {
    this.positions.push({ x, y })
  }

  setAlwaysOnTop(flag: boolean, level?: string): void {
    this.alwaysOnTopCalls.push({ flag, level })
  }

  setVisibleOnAllWorkspaces(
    visible: boolean,
    options?: { visibleOnFullScreen?: boolean }
  ): void {
    this.allWorkspacesCalls.push({ visible, options })
  }

  destroy(): void {
    this.destroyed = true
    this.visible = false
  }
}

const display: CaptureDisplay = {
  workArea: { x: 100, y: 50, width: 1200, height: 900 },
  bounds: { x: 0, y: 0, width: 1280, height: 1000 }
}

interface Harness {
  capture: ReturnType<typeof createGlobalCapture>
  shortcuts: FakeShortcut
  windows: FakeWindow[]
  options: BrowserWindowConstructorOptions[]
  writeCapture: ReturnType<typeof vi.fn>
  notices: string[]
  setCanCapture: (value: boolean) => void
}

function harness(overrides: Partial<GlobalCaptureOptions> = {}): Harness {
  const shortcuts = new FakeShortcut()
  const windows: FakeWindow[] = []
  const options: BrowserWindowConstructorOptions[] = []
  const notices: string[] = []
  const writeCapture = vi.fn(async () => true)
  let canCapture = true

  const capture = createGlobalCapture({
    platform: 'darwin',
    globalShortcut: shortcuts,
    screen: {
      getCursorScreenPoint: () => ({ x: 10, y: 10 }),
      getDisplayNearestPoint: () => display
    },
    preloadPath: '/tmp/preload.js',
    createWindow: (windowOptions) => {
      options.push(windowOptions)
      const window = new FakeWindow()
      windows.push(window)
      return window
    },
    loadWindow: async () => {},
    canCapture: () => canCapture,
    writeCapture,
    onShortcutUnavailable: (notice) => notices.push(notice),
    ...overrides
  })

  return {
    capture,
    shortcuts,
    windows,
    options,
    writeCapture,
    notices,
    setCanCapture: (value) => {
      canCapture = value
    }
  }
}

describe('capturePanelBounds', () => {
  it('centres the bar and anchors it at 14% of the cursor display', () => {
    expect(capturePanelBounds(display)).toEqual({ x: 412, y: 176, width: 576, height: 64 })
  })

  it('never grows past a narrow display minus its breathing room', () => {
    const narrow: CaptureDisplay = {
      workArea: { x: 0, y: 0, width: 500, height: 800 },
      bounds: { x: 0, y: 0, width: 500, height: 800 }
    }

    const bounds = capturePanelBounds(narrow)
    expect(bounds.width).toBe(452)
    expect(bounds.x).toBe(24)
  })
})

describe('captureWindowOptions', () => {
  it('is a native macOS panel with a distinct title and non-tiling chrome', () => {
    const options = captureWindowOptions('darwin', capturePanelBounds(display), '/preload.js')

    expect(options).toMatchObject({
      type: 'panel',
      title: GLOBAL_CAPTURE_TITLE,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      focusable: true
    })
  })

  it('is a plain frameless floating window away from macOS', () => {
    const options = captureWindowOptions('win32', capturePanelBounds(display), '/preload.js')

    expect(options.type).toBeUndefined()
    expect(options.frame).toBe(false)
    expect(options.alwaysOnTop).toBe(true)
  })
})

describe('createGlobalCapture', () => {
  it('registers CommandOrControl+Shift+Space and toggles the panel', async () => {
    const { capture, shortcuts, windows } = harness()

    expect(capture.register()).toBe(true)
    expect(shortcuts.registrations.map((entry) => entry.accelerator)).toEqual([
      GLOBAL_CAPTURE_ACCELERATOR
    ])

    shortcuts.registrations[0]!.callback()
    await vi.waitFor(() => expect(windows[0]?.isVisible()).toBe(true))
  })

  it('reports a taken shortcut once and never crashes', () => {
    const { capture, shortcuts, notices } = harness()
    shortcuts.registerResult = false

    expect(capture.register()).toBe(false)
    expect(capture.status()).toEqual({ registered: false, notice: GLOBAL_CAPTURE_NOTICE })
    expect(notices).toEqual([GLOBAL_CAPTURE_NOTICE])
  })

  it('unregisters the OS shortcut on shutdown', () => {
    const { capture, shortcuts } = harness()
    capture.register()

    capture.unregister()
    capture.unregister()

    expect(shortcuts.unregistered).toEqual([GLOBAL_CAPTURE_ACCELERATOR])
    expect(capture.status().registered).toBe(false)
  })

  it('creates the panel only on the first summon and reuses it afterwards', async () => {
    const { capture, windows } = harness()

    expect(windows).toHaveLength(0)
    await capture.summon()
    expect(windows).toHaveLength(1)
    expect(windows[0]!.sent).toHaveLength(0)

    capture.dismiss()
    await capture.summon()

    expect(windows).toHaveLength(1)
    expect(windows[0]!.sent.map((message) => message.channel)).toEqual(['capture:reset'])
  })

  it('builds the macOS panel and positions it on the cursor display', async () => {
    const { capture, windows, options } = harness()

    await capture.summon()

    expect(options[0]).toMatchObject({
      x: 412,
      y: 176,
      width: 576,
      height: 64,
      type: 'panel',
      title: GLOBAL_CAPTURE_TITLE,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true
    })
    expect(windows[0]!.allWorkspacesCalls).toEqual([
      { visible: true, options: { visibleOnFullScreen: true } }
    ])
    expect(windows[0]!.alwaysOnTopCalls).toEqual([{ flag: true, level: 'floating' }])
  })

  it('exposes the panel options only for the test build', async () => {
    const { capture } = harness()
    expect(capture.panelInfo()).toBeNull()

    await capture.summon()

    expect(capture.panelInfo()).toMatchObject({
      title: GLOBAL_CAPTURE_TITLE,
      type: 'panel',
      resizable: false,
      alwaysOnTop: true,
      alwaysOnTopLevel: 'floating',
      visibleOnAllWorkspaces: true,
      bounds: { x: 412, y: 176, width: 576, height: 64 },
      workArea: { x: 100, y: 50, width: 1200, height: 900 },
      visible: true
    })
  })

  it('shows the panel inactive without stealing focus in a test build', async () => {
    const { capture, windows } = harness({ showInactive: true, focusable: false })

    await capture.summon()

    expect(windows[0]!.shownWith).toBe('showInactive')
    expect(windows[0]!.focused).toBe(true)
  })

  it('hides on blur without writing anything', async () => {
    const { capture, windows, writeCapture } = harness()
    await capture.summon()

    windows[0]!.emit('blur')

    expect(windows[0]!.isVisible()).toBe(false)
    expect(writeCapture).not.toHaveBeenCalled()
  })

  it('writes a capture then hides, and writes nothing for a blank line', async () => {
    const { capture, windows, writeCapture } = harness()
    await capture.summon()

    await expect(capture.submit('   ')).resolves.toBe(false)
    expect(writeCapture).not.toHaveBeenCalled()

    await expect(capture.submit('pay rent tomorrow')).resolves.toBe(true)
    expect(writeCapture).toHaveBeenCalledWith('pay rent tomorrow')
    expect(windows[0]!.isVisible()).toBe(false)
  })

  it('writes nothing before a Workspace is chosen', async () => {
    const { capture, windows, writeCapture, setCanCapture } = harness()
    setCanCapture(false)

    await expect(capture.toggle()).resolves.toBe(false)
    await expect(capture.submit('buy milk')).resolves.toBe(false)

    expect(windows).toHaveLength(0)
    expect(writeCapture).not.toHaveBeenCalled()
  })

  it('yields app focus only when no main window is on screen', async () => {
    const hideApp = vi.fn()
    let mainVisible = false
    const { capture } = harness({
      hideApp,
      hasVisibleMainWindow: () => mainVisible
    })

    await capture.summon()
    capture.dismiss()
    expect(hideApp).toHaveBeenCalledTimes(1)

    mainVisible = true
    await capture.summon()
    capture.dismiss()
    expect(hideApp).toHaveBeenCalledTimes(1)
  })
})
