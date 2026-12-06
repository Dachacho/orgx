export interface BootstrapState {
  documentPath: string
  text: string
  exists: boolean
  notice: string | null
}

export interface OrgxApi {
  bootstrap(): Promise<BootstrapState>
  write(text: string): Promise<void>
  editable(): void
}

declare global {
  interface Window {
    orgx: OrgxApi
  }
}

export {}
