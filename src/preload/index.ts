import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  parseBootstrapState,
  parseDocumentSaved,
  parseDocumentSnapshot,
  parseDocumentWriteResult,
  parseLaunchState,
  type BootstrapState,
  type DocumentSaved,
  type DocumentSnapshot,
  type DocumentStamp,
  type DocumentWriteResult,
  type LaunchState,
  type OrgxApi
} from '../shared/api'

const api: OrgxApi = {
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
  }
}

contextBridge.exposeInMainWorld('orgx', api)
