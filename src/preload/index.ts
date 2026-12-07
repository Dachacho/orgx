import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  parseBootstrapState,
  parseLaunchState,
  type BootstrapState,
  type LaunchState,
  type OrgxApi
} from '../shared/api'

const api: OrgxApi = {
  launch: async (): Promise<LaunchState> => parseLaunchState(await ipcRenderer.invoke(IPC.launch)),
  bootstrap: async (): Promise<BootstrapState> =>
    parseBootstrapState(await ipcRenderer.invoke(IPC.bootstrap)),
  write: (text: string): Promise<void> => ipcRenderer.invoke(IPC.write, text),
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
