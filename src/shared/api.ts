export interface LaunchState {
  notice: string | null
}

export interface BootstrapState {
  documentPath: string
  text: string
  exists: boolean
}

export interface OrgxApi {
  launch(): Promise<LaunchState>
  bootstrap(): Promise<BootstrapState>
  write(text: string): Promise<void>
  editable(): void
}

/** One place for the channel names, so main and preload cannot drift. */
export const IPC = {
  launch: 'app:launch',
  bootstrap: 'app:bootstrap',
  write: 'doc:write',
  editable: 'renderer:editable'
} as const
