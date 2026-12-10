import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC, isDocumentStamp, parseUiPrefs } from '../shared/api'
import {
  assertInsideWorkspace,
  flushDocument,
  readDocumentSnapshot,
  saveConflictCopy,
  saveDocument,
  stampOfSnapshot
} from './atomic-save'
import { createDocument, renameDocument } from './documents'
import { openExternalUrl } from './external-url'
import { createPrefsStore } from './prefs'
import {
  inspectStoredWorkspace,
  openWorkspace,
  pickWorkspace,
  type OpenedWorkspace
} from './session'
import { writeStartupLog } from './startup'
import { createUndoStore } from './undo-store'
import { ensureWelcomeDocument } from './welcome'
import { createConfigStore } from './workspace'
import { createWorkspaceIndex, type WorkspaceIndex } from './workspace-index'
import { resolveSaveTimings } from '../shared/save-timings'

const processStart = performance.now()

/** Test hooks must not be reachable from a shipped build. */
const testHooks = !app.isPackaged
const saveTimings = resolveSaveTimings(testHooks, process.env)
/** E2E asks for real dispatch without launching the system browser. */
const externalUrlLog = testHooks ? (process.env.ORGX_EXTERNAL_URL_LOG ?? '') || null : null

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

  app.on('activate', () => {
    if (opened !== null && BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
