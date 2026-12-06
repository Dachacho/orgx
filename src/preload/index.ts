import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type BootstrapState, type LaunchState, type OrgxApi } from '../shared/api'

const api: OrgxApi = {
  launch: (): Promise<LaunchState> => ipcRenderer.invoke(IPC.launch),
  bootstrap: (): Promise<BootstrapState> => ipcRenderer.invoke(IPC.bootstrap),
  write: (text: string): Promise<void> => ipcRenderer.invoke(IPC.write, text),
  editable: (): void => {
    ipcRenderer.send(IPC.editable)
  }
}

contextBridge.exposeInMainWorld('orgx', api)
