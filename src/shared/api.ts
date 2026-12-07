import { isNumberOrNull, isRecord, isStringOrNull } from './guards'

export interface LaunchState {
  notice: string | null
}

/**
 * The identity of the bytes on disk at the moment a Document was read or
 * written. `mtimeMs` is the cheap comparison; `hash` is the one that decides,
 * because a sync client can touch a file without changing a byte.
 */
export interface DocumentStamp {
  exists: boolean
  mtimeMs: number | null
  /** SHA-256 of the file's text, or null when the file does not exist. */
  hash: string | null
}

/** A Document as it was read from disk. */
export interface DocumentSnapshot extends DocumentStamp {
  documentPath: string
  text: string
}

/** A successful write: the stamp the next write must expect. */
export interface DocumentSaved extends DocumentStamp {
  kind: 'saved'
  documentPath: string
  text: string
}

/** A refused write: the disk moved under the buffer. */
export interface DocumentConflict {
  kind: 'conflict'
  documentPath: string
  disk: DocumentSnapshot
}

export type DocumentWriteResult = DocumentSaved | DocumentConflict

export interface BootstrapState {
  documentPath: string
  text: string
  exists: boolean
  stamp: DocumentStamp
}

export interface OrgxApi {
  launch(): Promise<LaunchState>
  bootstrap(): Promise<BootstrapState>
  /**
   * Write one Document. The caller says which bytes it last saw, so a write
   * that would clobber an external edit is refused instead of performed.
   */
  write(documentPath: string, text: string, expected: DocumentStamp): Promise<DocumentWriteResult>
  /** Read a Document and the stamp that identifies its current bytes. */
  readDocument(documentPath: string): Promise<DocumentSnapshot>
  /** Write a conflict copy beside the Document, never over it. */
  saveCopy(documentPath: string, text: string): Promise<DocumentSaved>
  /** The same write, synchronously, for the window-close path. */
  flushWrite(documentPath: string, text: string, expected: DocumentStamp): DocumentWriteResult
  editable(): void
  /** The last undo snapshot for a Document, if there is one. */
  loadUndo(documentPath: string): Promise<unknown>
  /** Store a Document's undo snapshot without waiting for the write. */
  saveUndo(documentPath: string, snapshot: unknown): void
  /** Store a Document's undo snapshot before the window goes away. */
  flushUndo(documentPath: string, snapshot: unknown): void
}

/** Read a stamp out of an untrusted value, naming the field that drifted. */
export function parseDocumentStamp(input: unknown): DocumentStamp {
  if (!isRecord(input)) throw new Error('stamp: expected an object')

  const { exists, mtimeMs, hash } = input
  if (typeof exists !== 'boolean') throw new Error('stamp: exists must be a boolean')
  if (!isNumberOrNull(mtimeMs)) throw new Error('stamp: mtimeMs must be a finite number or null')
  if (!isStringOrNull(hash)) throw new Error('stamp: hash must be a string or null')

  return { exists, mtimeMs, hash }
}

/**
 * Bytes are the identity. Two reads with the same hash are the same Document
 * even when a sync client updated the mtime behind the scenes.
 */
export function stampsMatch(expected: DocumentStamp, actual: DocumentStamp): boolean {
  if (expected.exists !== actual.exists) return false
  if (!expected.exists) return true
  return expected.hash !== null && expected.hash === actual.hash
}

/** A type guard for the stamp main receives back from the renderer. */
export function isDocumentStamp(input: unknown): input is DocumentStamp {
  return (
    isRecord(input) &&
    typeof input.exists === 'boolean' &&
    isNumberOrNull(input.mtimeMs) &&
    isStringOrNull(input.hash)
  )
}

function stampFields(input: Record<string, unknown>): DocumentStamp {
  return parseDocumentStamp({
    exists: input.exists,
    mtimeMs: input.mtimeMs,
    hash: input.hash
  })
}

export function parseDocumentSnapshot(input: unknown): DocumentSnapshot {
  if (!isRecord(input)) throw new Error('document: expected an object')

  const { documentPath, text } = input
  if (typeof documentPath !== 'string') throw new Error('document: documentPath must be a string')
  if (typeof text !== 'string') throw new Error('document: text must be a string')

  return { documentPath, text, ...stampFields(input) }
}

export function parseDocumentSaved(input: unknown): DocumentSaved {
  if (!isRecord(input)) throw new Error('save: expected an object')
  if (input.kind !== 'saved') throw new Error('save: kind must be "saved"')

  const { documentPath, text } = input
  if (typeof documentPath !== 'string') throw new Error('save: documentPath must be a string')
  if (typeof text !== 'string') throw new Error('save: text must be a string')

  return { kind: 'saved', documentPath, text, ...stampFields(input) }
}

export function parseDocumentWriteResult(input: unknown): DocumentWriteResult {
  if (!isRecord(input)) throw new Error('write: expected an object')

  if (input.kind === 'conflict') {
    const { documentPath } = input
    if (typeof documentPath !== 'string') throw new Error('write: documentPath must be a string')
    return {
      kind: 'conflict',
      documentPath,
      disk: parseDocumentSnapshot(input.disk)
    }
  }

  return parseDocumentSaved(input)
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

  return { documentPath, text, exists, stamp: parseDocumentStamp(input.stamp) }
}

/** One place for the channel names, so main and preload cannot drift. */
export const IPC = {
  launch: 'app:launch',
  bootstrap: 'app:bootstrap',
  read: 'doc:read',
  write: 'doc:write',
  saveCopy: 'doc:save-copy',
  flushWrite: 'doc:flush-write',
  editable: 'renderer:editable',
  undoLoad: 'undo:load',
  undoSave: 'undo:save'
} as const
