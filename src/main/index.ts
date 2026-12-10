import { app, BrowserWindow, globalShortcut, ipcMain, nativeTheme, screen, shell } from 'electron'
import { appendFileSync, mkdirSync, renameSync } from 'node:fs'
import { basename, join } from 'node:path'
import { IPC, isDocumentStamp, parseRefileNodeRequest, parseUiPrefs } from '../shared/api'
import { appendCaptureNode } from '../renderer/src/capture'
import {
  assertInsideWorkspace,
  flushDocument,
  readDocumentSnapshot,
  saveConflictCopy,
  saveDocument,
  stampOfSnapshot
} from './atomic-save'
import { createDocument, renameDocument } from './documents'
import { refileToDocument } from './refile'
import { openExternalUrl } from './external-url'
import { createGlobalCapture, type GlobalCapture } from './global-capture'
import { createPrefsStore } from './prefs'
import {
  inspectStoredWorkspace,
  openWorkspace,
  pickWorkspace,
  type OpenedWorkspace
} from './session'
import { writeStartupLog } from './startup'
import { trashDocument, type TrashItem } from './trash'
import { createUndoStore } from './undo-store'
import { ensureWelcomeDocument } from './welcome'
import { createConfigStore, resolveDailyDocument } from './workspace'
import { createWorkspaceIndex, type WorkspaceIndex } from './workspace-index'
import { resolveSaveTimings } from '../shared/save-timings'

const processStart = performance.now()

/** Test hooks must not be reachable from a shipped build. */
const testHooks = !app.isPackaged
const saveTimings = resolveSaveTimings(testHooks, process.env)
/** E2E asks for real dispatch without launching the system browser. */
const externalUrlLog = testHooks ? (process.env.ORGX_EXTERNAL_URL_LOG ?? '') || null : null
/** E2E redirects the move into a temp folder instead of the machine's Trash. */
const trashDir = testHooks ? (process.env.ORGX_TRASH_DIR ?? '') : ''

/**
 * The real OS Trash in a shipped build. Tests that name a folder use it as a
 * deterministic, reversible stand-in; a headless machine whose OS Trash is
 * unavailable falls back to a per-process temp folder instead of unlink.
 */
const trashItem: TrashItem = async (documentPath) => {
  if (trashDir !== '') {
    mkdirSync(trashDir, { recursive: true })
    renameSync(documentPath, join(trashDir, basename(documentPath)))
    return
  }

  try {
    await shell.trashItem(documentPath)
  } catch (error) {
    if (!testHooks) throw error
    const fallback = join(app.getPath('temp'), `orgx-trash-${process.pid}`)
    mkdirSync(fallback, { recursive: true })
    renameSync(documentPath, join(fallback, basename(documentPath)))
  }
}

if (testHooks && process.env.ORGX_USER_DATA) app.setPath('userData', process.env.ORGX_USER_DATA)

const configStore = createConfigStore(join(app.getPath('userData'), 'config.json'))
const undoStore = createUndoStore(join(app.getPath('userData'), 'undo'))
const prefsStore = createPrefsStore(join(app.getPath('userData'), 'navigation.json'))

let workspaceIndex: WorkspaceIndex | null = null

function index(): WorkspaceIndex {
  if (opened === null) throw new Error('no workspace was opened')
  if (workspaceIndex === null) {
    workspaceIndex = createWorkspaceIndex({
      workspace: opened.workspace,
      cacheFile: join(app.getPath('userData'), 'index.json')
    })
  }
  return workspaceIndex
}

let opened: OpenedWorkspace | null = null
let settleOpened: (value: OpenedWorkspace | null) => void = () => {}
const openedReady = new Promise<OpenedWorkspace | null>((resolve) => {
  settleOpened = resolve
})

let launchNotice: string | null = null
let mainWindow: BrowserWindow | null = null
let windowVisibleAt: number | null = null
let capture: GlobalCapture | null = null

/** Main-window capture requests awaiting the renderer's `captureToToday`. */
const pendingCaptureRequests = new Map<string, (written: boolean) => void>()
let captureRequestCounter = 0

function mainWindowCanCapture(): boolean {
  return (
    mainWindow !== null &&
    !mainWindow.isDestroyed() &&
    !mainWindow.webContents.isDestroyed() &&
    !mainWindow.webContents.isLoading()
  )
}

/**
 * Ask the open editor to append the line through its own `captureToToday`.
 * That path keeps a dirty Today in the live buffer, reloads a clean one, and
 * refreshes the Focus rail without any external-edit banner.
 */
function requestMainWindowCapture(line: string): Promise<boolean> {
  const window = mainWindow
  if (window === null) return Promise.resolve(false)

  captureRequestCounter += 1
  const requestId = `capture-${captureRequestCounter}`

  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      pendingCaptureRequests.delete(requestId)
      resolve(false)
    }, 5000)

    pendingCaptureRequests.set(requestId, (written) => {
      clearTimeout(timer)
      resolve(written)
    })

    try {
      window.webContents.send(IPC.captureRequest, requestId, line)
    } catch {
      clearTimeout(timer)
      pendingCaptureRequests.delete(requestId)
      resolve(false)
    }
  })
}

/**
 * No editor window is open (macOS keeps the app alive for global capture):
 * append on disk through the same atomic save and Index refresh pipeline.
 */
async function writeCaptureDirect(line: string): Promise<boolean> {
  if (opened === null) return false

  const documentPath = resolveDailyDocument(opened.workspace, new Date())

  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const snapshot = readDocumentSnapshot(documentPath)
      const nextText = appendCaptureNode(snapshot.text, line)
      if (nextText === null) return false

      const result = saveDocument(documentPath, nextText, stampOfSnapshot(snapshot))
      if (result.kind === 'conflict') continue

      workspaceIndex?.refresh()
      return true
    }
  } catch {
    return false
  }

  return false
}

/** Route one floating capture through the one write authority that exists. */
async function writeCapture(line: string): Promise<boolean> {
  if (opened === null) return false
  if (mainWindowCanCapture()) return requestMainWindowCapture(line)
  return writeCaptureDirect(line)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 900,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141413' : '#fcfbf8',
    title: 'orgx',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 12 },
    // Tests run unfocusable and headless so a window launched by the suite
    // cannot steal the screen or the keyboard from whoever is at the machine.
    focusable: !(testHooks && process.env.ORGX_TEST_UNFOCUSED === '1'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // The overrides are passed only when testHooks is true, so a packaged
      // build's renderer never sees a shortened save clock.
      additionalArguments: testHooks
        ? [
            '--orgx-test-hooks=1',
            `--orgx-save-debounce-ms=${saveTimings.saveDebounceMs}`,
            `--orgx-undo-save-delay-ms=${saveTimings.undoSaveDelayMs}`
          ]
        : []
    }
  })

  const headless = testHooks && process.env.ORGX_HEADLESS === '1'
  if (!headless) mainWindow.show()
  windowVisibleAt = performance.now()

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function resolveWorkspaceDocument(documentPath: string): string {
  if (opened === null) throw new Error('no workspace was opened')
  return assertInsideWorkspace(opened.workspace, documentPath)
}

function registerIpc(): void {
  ipcMain.handle(IPC.launch, () => ({ notice: launchNotice }))

  // The floating panel's commit and lifecycle. `capture` is created once a
  // Workspace is active, so these are safe no-ops before then.
  ipcMain.handle(IPC.captureStatus, () => capture?.status() ?? { registered: false, notice: null })
  ipcMain.handle(IPC.captureSubmit, async (_event, line: unknown) => {
    if (typeof line !== 'string') return false
    return capture?.submit(line) ?? false
  })
  ipcMain.on(IPC.captureDismiss, () => {
    capture?.dismiss()
  })

  ipcMain.on(IPC.captureResponse, (_event, requestId: unknown, written: unknown) => {
    if (typeof requestId !== 'string') return
    const settle = pendingCaptureRequests.get(requestId)
    if (settle === undefined) return
    pendingCaptureRequests.delete(requestId)
    settle(written === true)
  })

  if (testHooks) {
    ipcMain.handle(IPC.captureTestToggle, async () => {
      if (capture === null) return false
      return capture.toggle()
    })
    ipcMain.handle(IPC.captureTestPanel, () => capture?.panelInfo() ?? null)
  }

  ipcMain.handle(IPC.bootstrap, async () => {
    if (opened === null) opened = await openedReady
    if (opened === null) throw new Error('no workspace was opened')
    const snapshot = readDocumentSnapshot(opened.documentPath)
    return {
      documentPath: opened.documentPath,
      text: snapshot.text,
      exists: snapshot.exists,
      stamp: stampOfSnapshot(snapshot)
    }
  })

  ipcMain.handle(IPC.read, (_event, documentPath: unknown) => {
    if (typeof documentPath !== 'string') throw new Error('doc:read expects a path')
    return readDocumentSnapshot(resolveWorkspaceDocument(documentPath))
  })

  ipcMain.handle(
    IPC.write,
    (_event, documentPath: unknown, text: unknown, expected: unknown) => {
      if (
        typeof documentPath !== 'string' ||
        typeof text !== 'string' ||
        !isDocumentStamp(expected)
      ) {
        throw new Error('doc:write expects a path, text and stamp')
      }

      return saveDocument(resolveWorkspaceDocument(documentPath), text, expected)
    }
  )

  ipcMain.handle(IPC.saveCopy, (_event, documentPath: unknown, text: unknown) => {
    if (typeof documentPath !== 'string' || typeof text !== 'string') {
      throw new Error('doc:save-copy expects a path and text')
    }
    return saveConflictCopy(resolveWorkspaceDocument(documentPath), text)
  })

  ipcMain.on(IPC.flushWrite, (event, documentPath: unknown, text: unknown, expected: unknown) => {
    if (
      typeof documentPath !== 'string' ||
      typeof text !== 'string' ||
      !isDocumentStamp(expected)
    ) {
      event.returnValue = null
      return
    }
    try {
      event.returnValue = flushDocument(resolveWorkspaceDocument(documentPath), text, expected)
    } catch {
      event.returnValue = null
    }
  })

  ipcMain.on(IPC.editable, () => {
    const now = performance.now()
    writeStartupLog({
      processStart: Math.round(processStart),
      windowVisible: Math.round(windowVisibleAt ?? now),
      editable: Math.round(now)
    })
  })

  ipcMain.handle(IPC.undoLoad, (_event, documentPath: unknown) => {
    if (typeof documentPath !== 'string') return null
    try {
      return undoStore.load(resolveWorkspaceDocument(documentPath))
    } catch {
      return null
    }
  })

  ipcMain.on(IPC.undoSave, (event, documentPath: unknown, state: unknown) => {
    if (typeof documentPath === 'string') {
      try {
        undoStore.save(resolveWorkspaceDocument(documentPath), state)
      } catch {
        // A path outside the Workspace never reaches userData.
      }
    }
    // A sendSync caller waits for this; a plain send ignores it.
    event.returnValue = null
  })

  async function requireOpened(): Promise<OpenedWorkspace> {
    if (opened === null) opened = await openedReady
    if (opened === null) throw new Error('no workspace was opened')
    return opened
  }

  ipcMain.handle(IPC.listDocuments, async () => {
    await requireOpened()
    return index()
      .documents()
      .map((document) => ({
        documentPath: document.documentPath,
        title: document.title,
        isDaily: document.isDaily,
        mtimeMs: document.mtimeMs
      }))
  })

  ipcMain.handle(IPC.switcher, async () => {
    await requireOpened()
    return index().switcherItems()
  })

  ipcMain.handle(IPC.search, async (_event, query: unknown) => {
    if (typeof query !== 'string') throw new Error('nav:search expects a query string')
    await requireOpened()
    return index().search(query)
  })

  ipcMain.handle(IPC.linkTargets, async () => {
    await requireOpened()
    return index().linkTargets()
  })

  ipcMain.handle(IPC.backlinks, async (_event, documentPath: unknown) => {
    if (typeof documentPath !== 'string') throw new Error('nav:backlinks expects a path')
    await requireOpened()
    return index().backlinks(resolveWorkspaceDocument(documentPath))
  })

  ipcMain.handle(IPC.create, async (_event, title: unknown, text: unknown) => {
    if (typeof title !== 'string' || typeof text !== 'string') {
      throw new Error('doc:create expects a title and text')
    }
    const workspace = await requireOpened()
    return createDocument(workspace.workspace, title, text)
  })

  ipcMain.handle(IPC.rename, async (_event, documentPath: unknown, title: unknown) => {
    if (typeof documentPath !== 'string' || typeof title !== 'string') {
      throw new Error('doc:rename expects a path and title')
    }
    const workspace = await requireOpened()
    return renameDocument(workspace.workspace, documentPath, title)
  })

  ipcMain.handle(IPC.trash, async (_event, documentPath: unknown) => {
    if (typeof documentPath !== 'string') throw new Error('doc:trash expects a path')
    const workspace = await requireOpened()

    return trashDocument({
      workspace: workspace.workspace,
      documentPath,
      trashItem,
      index: index(),
      undoStore
    })
  })

  ipcMain.handle(IPC.refile, async (_event, request: unknown) => {
    const parsed = parseRefileNodeRequest(request)
    const workspace = await requireOpened()

    const result = refileToDocument({
      workspace: workspace.workspace,
      ...parsed
    })

    // The destination and the Index both move before the renderer removes the
    // source Node, so the Focus rail and Agenda can never point at the old file.
    index().refresh()
    return result
  })

  ipcMain.handle(IPC.prefsRead, async () => {
    await requireOpened()
    return prefsStore.read()
  })

  ipcMain.handle(IPC.openExternalUrl, (_event, raw: unknown) => {
    if (typeof raw !== 'string') return false

    return openExternalUrl(raw, (url) => {
      if (externalUrlLog !== null) {
        appendFileSync(externalUrlLog, `${url}\n`, 'utf8')
        return
      }
      void shell.openExternal(url).catch(() => {
        // A failed browser launch changes no buffer; the renderer stays calm.
      })
    })
  })

  ipcMain.handle(IPC.prefsWrite, async (_event, input: unknown) => {
    const prefs = parseUiPrefs(input)
    const workspace = await requireOpened()

    // A stale recent path from another Workspace is dropped, never trusted.
    const recentDocuments = prefs.recentDocuments.filter((documentPath) => {
      try {
        assertInsideWorkspace(workspace.workspace, documentPath)
        return true
      } catch {
        return false
      }
    })

    return prefsStore.write({
      sidebarCollapsed: prefs.sidebarCollapsed,
      focusRailCollapsed: prefs.focusRailCollapsed,
      recentDocuments
    })
  })
}

function loadCaptureWindow(window: BrowserWindow): Promise<void> {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    const base = devUrl.endsWith('/') ? devUrl : `${devUrl}/`
    return window.loadURL(new URL('capture.html', base).toString())
  }
  return window.loadFile(join(__dirname, '../renderer/capture.html'))
}

void app.whenReady().then(async () => {
  registerIpc()
  undoStore.prune()

  const stored = inspectStoredWorkspace(configStore)
  launchNotice = stored.kind === 'missing' ? stored.notice : null

  // Warm, or a workspace that has moved: paint first, then act. Cold: the
  // picker comes first, because first launch is the picker and nothing else.
  if (stored.kind !== 'cold') createWindow()

  let workspace: string | null = stored.kind === 'warm' ? stored.path : null
  if (workspace === null) {
    const picked = await pickWorkspace()
    if (picked === null) {
      app.quit()
      return
    }
    workspace = picked
    configStore.write(workspace)
  }

  // A cold launch is the only first run: an existing Workspace reopening after
  // an upgrade is a returning user and keeps exactly the files it had.
  ensureWelcomeDocument(configStore, workspace, { firstLaunch: stored.kind === 'cold' })

  opened = openWorkspace(workspace)
  settleOpened(opened)

  if (mainWindow === null) createWindow()

  // Only now that a Workspace is open can the OS shortcut land anywhere. The
  // floating window itself is created on first summon, never at launch.
  const unfocusedTestRun = testHooks && process.env.ORGX_TEST_UNFOCUSED === '1'
  capture = createGlobalCapture({
    platform: process.platform,
    globalShortcut,
    screen,
    preloadPath: join(__dirname, '../preload/index.js'),
    createWindow: (options) => new BrowserWindow(options),
    loadWindow: (window) => loadCaptureWindow(window as BrowserWindow),
    canCapture: () => opened !== null,
    writeCapture,
    focusable: !unfocusedTestRun,
    showInactive: unfocusedTestRun,
    hasVisibleMainWindow: () =>
      mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.isVisible(),
    hideApp: unfocusedTestRun ? undefined : () => app.hide()
  })
  capture.register()

  app.on('activate', () => {
    if (opened !== null && mainWindow === null) createWindow()
  })
})

app.on('will-quit', () => {
  capture?.dispose()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
