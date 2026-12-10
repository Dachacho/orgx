import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  parseBacklinkRecords,
  parseBootstrapState,
  parseCapturePanelInfo,
  parseCreateDocumentResult,
  parseDocumentSaved,
  parseDocumentSnapshot,
  parseDocumentSummaries,
  parseDocumentWriteResult,
  parseGlobalCaptureStatus,
  parseLaunchState,
  parseLinkTargetRecords,
  parseRefileNodeResult,
  parseRenameDocumentResult,
  parseSearchRecords,
  parseSwitcherRecords,
  parseTrashDocumentResult,
  parseUiPrefs,
  type BacklinkRecord,
  type BootstrapState,
  type CapturePanelInfo,
  type CreateDocumentResult,
  type DocumentSaved,
  type DocumentSnapshot,
  type DocumentStamp,
  type DocumentSummary,
  type DocumentWriteResult,
  type GlobalCaptureStatus,
  type LaunchState,
  type LinkTargetRecord,
  type OrgxApi,
  type OrgxCaptureApi,
  type RefileNodeRequest,
  type RefileNodeResult,
  type RenameDocumentResult,
  type SearchRecord,
  type SwitcherRecord,
  type TrashDocumentResult,
  type UiPrefs
} from '../shared/api'
import {
  SAVE_DEBOUNCE_MS,
  SAVE_MAX_WAIT_MS,
  UNDO_SAVE_DELAY,
  type SaveTimings
} from '../shared/save-timings'

/**
 * Main appends these flags only in an unpackaged build, so a shipped app can
 * never read a test override. An absent or malformed flag is the default.
 */
function timingArg(prefix: string, fallback: number): number {
  const flag = process.argv.find((argument) => argument.startsWith(prefix))
  if (flag === undefined) return fallback
  const parsed = Number(flag.slice(prefix.length))
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const timings: SaveTimings = {
  saveDebounceMs: timingArg('--orgx-save-debounce-ms=', SAVE_DEBOUNCE_MS),
  saveMaxWaitMs: SAVE_MAX_WAIT_MS,
  undoSaveDelayMs: timingArg('--orgx-undo-save-delay-ms=', UNDO_SAVE_DELAY)
}

const api: OrgxApi = {
  timings,
  testHooks: process.argv.includes('--orgx-test-hooks=1'),
  launch: async (): Promise<LaunchState> => parseLaunchState(await ipcRenderer.invoke(IPC.launch)),
  bootstrap: async (): Promise<BootstrapState> =>
    parseBootstrapState(await ipcRenderer.invoke(IPC.bootstrap)),
  write: async (
    documentPath: string,
    text: string,
    expected: DocumentStamp
  ): Promise<DocumentWriteResult> =>
    parseDocumentWriteResult(await ipcRenderer.invoke(IPC.write, documentPath, text, expected)),
  readDocument: async (documentPath: string): Promise<DocumentSnapshot> =>
    parseDocumentSnapshot(await ipcRenderer.invoke(IPC.read, documentPath)),
  saveCopy: async (documentPath: string, text: string): Promise<DocumentSaved> =>
    parseDocumentSaved(await ipcRenderer.invoke(IPC.saveCopy, documentPath, text)),
  flushWrite: (
    documentPath: string,
    text: string,
    expected: DocumentStamp
  ): DocumentWriteResult =>
    parseDocumentWriteResult(
      ipcRenderer.sendSync(IPC.flushWrite, documentPath, text, expected)
    ),
  editable: (): void => {
    ipcRenderer.send(IPC.editable)
  },
  loadUndo: (documentPath: string): Promise<unknown> =>
    ipcRenderer.invoke(IPC.undoLoad, documentPath),
  saveUndo: (documentPath: string, snapshot: unknown): void => {
    ipcRenderer.send(IPC.undoSave, documentPath, snapshot)
  },
  flushUndo: (documentPath: string, snapshot: unknown): void => {
    ipcRenderer.sendSync(IPC.undoSave, documentPath, snapshot)
  },
  listDocuments: async (): Promise<DocumentSummary[]> =>
    parseDocumentSummaries(await ipcRenderer.invoke(IPC.listDocuments)),
  switcherItems: async (): Promise<SwitcherRecord[]> =>
    parseSwitcherRecords(await ipcRenderer.invoke(IPC.switcher)),
  search: async (query: string): Promise<SearchRecord[]> =>
    parseSearchRecords(await ipcRenderer.invoke(IPC.search, query)),
  linkTargets: async (): Promise<LinkTargetRecord[]> =>
    parseLinkTargetRecords(await ipcRenderer.invoke(IPC.linkTargets)),
  backlinks: async (documentPath: string): Promise<BacklinkRecord[]> =>
    parseBacklinkRecords(await ipcRenderer.invoke(IPC.backlinks, documentPath)),
  createDocument: async (title: string, text: string): Promise<CreateDocumentResult> =>
    parseCreateDocumentResult(await ipcRenderer.invoke(IPC.create, title, text)),
  renameDocument: async (
    documentPath: string,
    title: string
  ): Promise<RenameDocumentResult> =>
    parseRenameDocumentResult(await ipcRenderer.invoke(IPC.rename, documentPath, title)),
  trashDocument: async (documentPath: string): Promise<TrashDocumentResult> =>
    parseTrashDocumentResult(await ipcRenderer.invoke(IPC.trash, documentPath)),
  refileNode: async (request: RefileNodeRequest): Promise<RefileNodeResult> =>
    parseRefileNodeResult(await ipcRenderer.invoke(IPC.refile, request)),
  readPrefs: async (): Promise<UiPrefs> => parseUiPrefs(await ipcRenderer.invoke(IPC.prefsRead)),
  writePrefs: async (prefs: UiPrefs): Promise<UiPrefs> =>
    parseUiPrefs(await ipcRenderer.invoke(IPC.prefsWrite, prefs)),
  openExternalUrl: async (url: string): Promise<boolean> =>
    Boolean(await ipcRenderer.invoke(IPC.openExternalUrl, url)),
  globalCaptureStatus: async (): Promise<GlobalCaptureStatus> =>
    parseGlobalCaptureStatus(await ipcRenderer.invoke(IPC.captureStatus)),
  onCaptureRequest: (handler: (line: string) => Promise<boolean>): void => {
    ipcRenderer.on(IPC.captureRequest, (_event, requestId: unknown, line: unknown) => {
      if (typeof requestId !== 'string' || typeof line !== 'string') return
      Promise.resolve()
        .then(() => handler(line))
        .catch(() => false)
        .then((written) => {
          ipcRenderer.send(IPC.captureResponse, requestId, written === true)
        })
    })
  },
  testToggleGlobalCapture: async (): Promise<boolean> =>
    Boolean(await ipcRenderer.invoke(IPC.captureTestToggle)),
  testGlobalCapturePanel: async (): Promise<CapturePanelInfo | null> =>
    parseCapturePanelInfo(await ipcRenderer.invoke(IPC.captureTestPanel))
}

/**
 * The floating capture window gets its own small bridge: it may submit a line,
 * dismiss itself, and be reset for the next summon. It has no access to the
 * Workspace, the editor or the rest of the app's API.
 */
const captureApi: OrgxCaptureApi = {
  submit: async (line: string): Promise<boolean> =>
    Boolean(await ipcRenderer.invoke(IPC.captureSubmit, line)),
  dismiss: (): void => {
    ipcRenderer.send(IPC.captureDismiss)
  },
  onReset: (handler: () => void): void => {
    ipcRenderer.on(IPC.captureReset, () => handler())
  }
}

contextBridge.exposeInMainWorld('orgx', api)
contextBridge.exposeInMainWorld('orgxCapture', captureApi)
