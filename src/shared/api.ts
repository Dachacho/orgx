import { isRecord } from './guards'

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
  /** The last undo snapshot for a Document, if there is one. */
  loadUndo(documentPath: string): Promise<unknown>
  /** Store a Document's undo snapshot without waiting for the write. */
  saveUndo(documentPath: string, snapshot: unknown): void
  /** Store a Document's undo snapshot before the window goes away. */
  flushUndo(documentPath: string, snapshot: unknown): void
}

/**
 * IPC replies cross a process boundary, so `ipcRenderer.invoke` hands back
 * `any`. These parse that value into the type the renderer is promised, and
 * throw rather than let a drifted field arrive as `undefined`.
 */
export function parseLaunchState(input: unknown): LaunchState {
  if (!isRecord(input)) throw new Error('launch: expected an object')

  const notice = input.notice
  if (notice !== null && typeof notice !== 'string') {
    throw new Error('launch: notice must be a string or null')
  }

  return { notice }
}

export function parseBootstrapState(input: unknown): BootstrapState {
  if (!isRecord(input)) throw new Error('bootstrap: expected an object')

  const { documentPath, text, exists } = input
  if (typeof documentPath !== 'string') throw new Error('bootstrap: documentPath must be a string')
  if (typeof text !== 'string') throw new Error('bootstrap: text must be a string')
  if (typeof exists !== 'boolean') throw new Error('bootstrap: exists must be a boolean')

  return { documentPath, text, exists }
}

/** One place for the channel names, so main and preload cannot drift. */
export const IPC = {
  launch: 'app:launch',
  bootstrap: 'app:bootstrap',
  write: 'doc:write',
  editable: 'renderer:editable',
  undoLoad: 'undo:load',
  undoSave: 'undo:save'
} as const
