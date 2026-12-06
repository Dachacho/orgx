import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createConfigStore, resolveDailyDocument } from './workspace'

const processStart = performance.now()

if (process.env.ORGX_USER_DATA) app.setPath('userData', process.env.ORGX_USER_DATA)

const configStore = createConfigStore(join(app.getPath('userData'), 'config.json'))

interface Session {
  workspace: string
  documentPath: string
  exists: boolean
  notice: string | null
}

let session: Session | null = null
let settleSession: (value: Session | null) => void = () => {}
const sessionReady = new Promise<Session | null>((resolve) => {
  settleSession = resolve
})

let mainWindow: BrowserWindow | null = null
let windowVisibleAt: number | null = null

function logStartup(entry: Record<string, number>): void {
  const file = process.env.ORGX_STARTUP_LOG
  if (!file) return
  appendFileSync(file, `${JSON.stringify(entry)}\n`)
}

async function pickWorkspace(): Promise<string | null> {
  const pickLog = process.env.ORGX_PICK_LOG
  if (pickLog) appendFileSync(pickLog, `${Date.now()}\n`)

  const stubbed = process.env.ORGX_WORKSPACE_DIR
  if (stubbed) return existsSync(stubbed) ? stubbed : null

  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Choose a folder for your writing',
    buttonLabel: 'Use this folder',
    properties: ['openDirectory', 'createDirectory']
  })
  if (canceled) return null
  return filePaths[0] ?? null
}

async function resolveSession(): Promise<Session | null> {
  let notice: string | null = null
  let workspace = configStore.read()

  if (workspace !== null && !existsSync(workspace)) {
    notice = "We can't find your workspace folder. It may have been moved or deleted. Choose it again."
    workspace = null
    configStore.clear()
  }

  if (workspace === null) {
    const picked = await pickWorkspace()
    if (picked === null) return null
    workspace = picked
    configStore.write(workspace)
  }

  const documentPath = resolveDailyDocument(workspace, new Date())
  return { workspace, documentPath, exists: existsSync(documentPath), notice }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 760,
    height: 900,
    show: false,
    backgroundColor: '#fbfaf7',
    title: 'orgx',
    // Tests run unfocusable so a window launched by the suite cannot steal the
    // keyboard from whoever is using the machine.
    focusable: process.env.ORGX_TEST_UNFOCUSED !== '1',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // Show immediately: the paper-coloured background is already there, so the
  // writer sees a page rather than a flash of nothing, and "visible" is honest.
  // Headless is for the test suite: it must be able to drive the app without
  // seizing the screen of whoever is using the machine.
  if (process.env.ORGX_HEADLESS === '1') {
    windowVisibleAt = performance.now()
  } else {
    mainWindow.show()
    windowVisibleAt = performance.now()
  }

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

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', async () => {
    if (session === null) session = await sessionReady
    if (session === null) throw new Error('no workspace session')
    return {
      documentPath: session.documentPath,
      text: session.exists ? readFileSync(session.documentPath, 'utf8') : '',
      exists: session.exists,
      notice: session.notice
    }
  })

  ipcMain.handle('doc:write', (_event, text: unknown) => {
    if (session === null || typeof text !== 'string') return
    mkdirSync(dirname(session.documentPath), { recursive: true })
    // Naive write on purpose: ticket 05 replaces this with the atomic saver.
    writeFileSync(session.documentPath, text, 'utf8')
    session.exists = true
  })

  ipcMain.on('renderer:editable', () => {
    const now = performance.now()
    logStartup({
      processStart: Math.round(processStart),
      windowVisible: Math.round(windowVisibleAt ?? now),
      editable: Math.round(now)
    })
  })
}

void app.whenReady().then(async () => {
  registerIpc()

  // Warm: a remembered workspace lets the window paint while the session is
  // resolved. Cold: the picker comes first, because first launch is the picker
  // and nothing else.
  const warm = configStore.read() !== null
  if (warm) createWindow()

  session = await resolveSession()
  settleSession(session)

  if (session === null) {
    app.quit()
    return
  }

  if (mainWindow === null) createWindow()

  app.on('activate', () => {
    if (session !== null && BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
