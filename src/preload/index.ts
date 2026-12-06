import { contextBridge, ipcRenderer } from 'electron'

export interface BootstrapState {
  documentPath: string
  text: string
  exists: boolean
  notice: string | null
}

contextBridge.exposeInMainWorld('orgx', {
  bootstrap: (): Promise<BootstrapState> => ipcRenderer.invoke('app:bootstrap'),
  write: (text: string): Promise<void> => ipcRenderer.invoke('doc:write', text),
  editable: (): void => {
    ipcRenderer.send('renderer:editable')
  }
})
