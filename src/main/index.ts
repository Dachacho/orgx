import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { IPC, isDocumentStamp } from '../shared/api'
import {
  assertInsideWorkspace,
  flushDocument,
  readDocumentSnapshot,
  saveConflictCopy,
  saveDocument,
  stampOfSnapshot
} from './atomic-save'
import {
  inspectStoredWorkspace,
  openWorkspace,
  pickWorkspace,
  type OpenedWorkspace
} from './session'
import { writeStartupLog } from './startup'
import { createUndoStore } from './undo-store'
import { createConfigStore } from './workspace'

const processStart = performance.now()

/** Test hooks must not be reachable from a shipped build. */
const testHooks = !app.isPackaged

if (testHooks && process.env.ORGX_USER_DATA) app.setPath('userData', process.env.ORGX_USER_DATA)

const configStore = createConfigStore(join(app.getPath('userData'), 'config.json'))
const undoStore = createUndoStore(join(app.getPath('userData'), 'undo'))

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
    width: 760,
    height: 900,
    show: false,
    backgroundColor: '#fbfaf7',
    title: 'orgx',
    // Tests run unfocusable and headless so a window launched by the suite
    // cannot steal the screen or the keyboard from whoever is at the machine.
    focusable: !(testHooks && process.env.ORGX_TEST_UNFOCUSED === '1'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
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
    return undoStore.load(documentPath)
  })

  ipcMain.on(IPC.undoSave, (event, documentPath: unknown, state: unknown) => {
    if (typeof documentPath === 'string') undoStore.save(documentPath, state)
    // A sendSync caller waits for this; a plain send ignores it.
    event.returnValue = null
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
