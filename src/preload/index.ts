import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  parseBacklinkRecords,
  parseBootstrapState,
  parseCreateDocumentResult,
  parseDocumentSaved,
  parseDocumentSnapshot,
  parseDocumentSummaries,
  parseDocumentWriteResult,
  parseLaunchState,
  parseLinkTargetRecords,
  parseRenameDocumentResult,
  parseSearchRecords,
  parseSwitcherRecords,
  parseUiPrefs,
  type BacklinkRecord,
  type BootstrapState,
  type CreateDocumentResult,
  type DocumentSaved,
  type DocumentSnapshot,
  type DocumentStamp,
  type DocumentSummary,
  type DocumentWriteResult,
  type LaunchState,
  type LinkTargetRecord,
  type OrgxApi,
  type RenameDocumentResult,
  type SearchRecord,
  type SwitcherRecord,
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
  readPrefs: async (): Promise<UiPrefs> => parseUiPrefs(await ipcRenderer.invoke(IPC.prefsRead)),
  writePrefs: async (prefs: UiPrefs): Promise<UiPrefs> =>
    parseUiPrefs(await ipcRenderer.invoke(IPC.prefsWrite, prefs)),
  openExternalUrl: async (url: string): Promise<boolean> =>
    Boolean(await ipcRenderer.invoke(IPC.openExternalUrl, url))
}

contextBridge.exposeInMainWorld('orgx', api)
