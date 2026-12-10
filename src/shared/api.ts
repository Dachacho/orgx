import { isNumberOrNull, isRecord, isStringOrNull } from './guards'
import type { BacklinkRecord, LinkTargetRecord } from './links'
import type { SaveTimings } from './save-timings'

export type { BacklinkRecord, LinkTargetRecord } from './links'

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

/** A Document as the sidebar and switcher list it. */
export interface DocumentSummary {
  documentPath: string
  title: string
  isDaily: boolean
  mtimeMs: number
}

export type SwitcherKind = 'document' | 'node'
export type NodeStateValue = 'TODO' | 'DONE'

/** One row the `⌘K` switcher can open: a Document or a Node heading. */
export interface SwitcherRecord {
  kind: SwitcherKind
  documentPath: string
  title: string
  headingPath: string
  level: number | null
  state: NodeStateValue | null
  deadline: string | null
  /** The raw `closed::` value when the Task was explicitly closed, or null. */
  closed: string | null
  line: number
  offset: number
  isDaily: boolean
}

/** One full-text search result, already reduced to what the overlay shows. */
export interface SearchRecord {
  documentPath: string
  title: string
  headingPath: string
  line: number
  offset: number
  snippet: string
  matchStart: number
  matchLength: number
}

export interface CreateDocumentResult {
  kind: 'created' | 'existing'
  documentPath: string
  title: string
  stamp: DocumentStamp
}

/** One Node moving into a Document, already reduced to pure text. */
export interface RefileNodeRequest {
  /** The destination Document, or null when a new one is being created. */
  destinationPath: string | null
  /** The Title to create when the destination does not exist yet. */
  createTitle: string | null
  /** `''` for the Document root, otherwise the target heading's full path. */
  parentHeadingPath: string
  /** The exact subtree bytes, extracted from the source buffer. */
  nodeText: string
}

/** A destination written and indexed before the source is touched. */
export interface RefileNodeResult {
  kind: 'moved'
  destinationDocumentPath: string
  title: string
  text: string
  stamp: DocumentStamp
}


export type RenameRefusalReason = 'collision' | 'daily' | 'invalid' | 'missing'

export type RenameDocumentResult =
  | { kind: 'renamed'; documentPath: string; title: string; stamp: DocumentStamp }
  | { kind: 'refused'; reason: RenameRefusalReason }

export type TrashRefusalReason = 'daily' | 'invalid' | 'missing'

/** Moving a topic Document to the OS Trash, which is always reversible. */
export type TrashDocumentResult =
  | { kind: 'trashed'; documentPath: string; title: string }
  | { kind: 'refused'; reason: TrashRefusalReason }

/** The light UI state that belongs to the app, never to the Workspace. */
export interface UiPrefs {
  sidebarCollapsed: boolean
  /** The right-hand Focus rail starts open; the choice is remembered. */
  focusRailCollapsed: boolean
  /** Absolute Document paths, newest first. */
  recentDocuments: string[]
}

/** Whether the OS global capture shortcut is awake, and why it is not. */
export interface GlobalCaptureStatus {
  registered: boolean
  /** A one-line Reveal notice when registration failed, or null. */
  notice: string | null
}

export interface CapturePanelRect {
  x: number
  y: number
  width: number
  height: number
}

/** The floating panel's window options, exposed only to the test build. */
export interface CapturePanelInfo {
  title: string
  type: string | null
  frame: boolean
  resizable: boolean
  minimizable: boolean
  maximizable: boolean
  fullscreenable: boolean
  skipTaskbar: boolean
  alwaysOnTop: boolean
  alwaysOnTopLevel: string | null
  visibleOnAllWorkspaces: boolean
  bounds: CapturePanelRect | null
  /** The display work area the panel was centred in. */
  workArea: CapturePanelRect | null
  visible: boolean
}

/** The tiny bridge the floating capture renderer is allowed to use. */
export interface OrgxCaptureApi {
  /** Write one line to today; resolves false when nothing was written. */
  submit(line: string): Promise<boolean>
  /** Hide the panel without writing. */
  dismiss(): void
  /** Clear and refocus the bar after the main process reuses the window. */
  onReset(handler: () => void): void
}

export interface OrgxApi {
  /**
   * The save and undo clocks this build runs with. Main hands a test build a
   * faster set behind `!app.isPackaged`; a packaged build always gets the
   * production defaults.
   */
  timings: SaveTimings
  /** True only in an unpackaged E2E build; enables the controllable clock. */
  testHooks: boolean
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
  /** Every Document at the Workspace root, naturally sorted. */
  listDocuments(): Promise<DocumentSummary[]>
  /** Every Document and Node heading the `⌘K` switcher can reach. */
  switcherItems(): Promise<SwitcherRecord[]>
  /** Full-text search over the disposable Workspace Index. */
  search(query: string): Promise<SearchRecord[]>
  /** Every Document and Node heading `[[...]]` autocomplete can offer. */
  linkTargets(): Promise<LinkTargetRecord[]>
  /** Every incoming Link to a Document or one of its Nodes. */
  backlinks(documentPath: string): Promise<BacklinkRecord[]>
  /** Create `<title>.md`, never overwriting an existing Document. */
  createDocument(title: string, text: string): Promise<CreateDocumentResult>
  /** Rename a Document with one filesystem rename. */
  renameDocument(documentPath: string, title: string): Promise<RenameDocumentResult>
  /**
   * Move a topic Document to the OS Trash. Daily Documents, paths outside the
   * Workspace and a missing file are refused cleanly; nothing is ever
   * permanently unlinked.
   */
  trashDocument(documentPath: string): Promise<TrashDocumentResult>
  /**
   * Write a moved Node into its destination first. Main creates the Document
   * when asked, applies the pure insertion and refreshes the Index before the
   * renderer removes the Node from the source buffer.
   */
  refileNode(request: RefileNodeRequest): Promise<RefileNodeResult>
  readPrefs(): Promise<UiPrefs>
  writePrefs(prefs: UiPrefs): Promise<UiPrefs>
  /**
   * Open an external `http:` or `https:` URL in the system browser. Main
   * re-checks the protocol, so any other scheme is refused.
   */
  openExternalUrl(url: string): Promise<boolean>
  /** Whether the global capture shortcut registered at launch. */
  globalCaptureStatus(): Promise<GlobalCaptureStatus>
  /**
   * Main asks this window to append a line captured from the floating panel.
   * The renderer answers with the same `captureToToday` path as `⌘N`.
   */
  onCaptureRequest(handler: (line: string) => Promise<boolean>): void
  /** Test-only: summon or dismiss the floating capture panel. */
  testToggleGlobalCapture(): Promise<boolean>
  /** Test-only: the floating panel's window options, or null before creation. */
  testGlobalCapturePanel(): Promise<CapturePanelInfo | null>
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

function parseArray(input: unknown, label: string): unknown[] {
  if (!Array.isArray(input)) throw new Error(`${label}: expected an array`)
  return input
}

function requireString(input: Record<string, unknown>, field: string, label: string): string {
  const value = input[field]
  if (typeof value !== 'string') throw new Error(`${label}: ${field} must be a string`)
  return value
}

function requireFinite(input: Record<string, unknown>, field: string, label: string): number {
  const value = input[field]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label}: ${field} must be a finite number`)
  }
  return value
}

function optionalNodeState(input: unknown, label: string): NodeStateValue | null {
  if (input === null) return null
  if (input === 'TODO' || input === 'DONE') return input
  throw new Error(`${label}: state must be TODO, DONE or null`)
}

export function parseDocumentSummaries(input: unknown): DocumentSummary[] {
  return parseArray(input, 'documents').map((entry) => {
    if (!isRecord(entry)) throw new Error('documents: each entry must be an object')
    const isDaily = entry.isDaily
    if (typeof isDaily !== 'boolean') throw new Error('documents: isDaily must be a boolean')
    return {
      documentPath: requireString(entry, 'documentPath', 'documents'),
      title: requireString(entry, 'title', 'documents'),
      isDaily,
      mtimeMs: requireFinite(entry, 'mtimeMs', 'documents')
    }
  })
}

export function parseSwitcherRecords(input: unknown): SwitcherRecord[] {
  return parseArray(input, 'switcher').map((entry) => {
    if (!isRecord(entry)) throw new Error('switcher: each entry must be an object')
    const kind = entry.kind
    if (kind !== 'document' && kind !== 'node') {
      throw new Error('switcher: kind must be "document" or "node"')
    }
    const level = entry.level
    if (level !== null && (typeof level !== 'number' || !Number.isFinite(level))) {
      throw new Error('switcher: level must be a number or null')
    }
    const deadline = entry.deadline
    if (deadline !== null && typeof deadline !== 'string') {
      throw new Error('switcher: deadline must be a string or null')
    }
    const closed = entry.closed
    if (closed !== undefined && closed !== null && typeof closed !== 'string') {
      throw new Error('switcher: closed must be a string or null')
    }
    const isDaily = entry.isDaily
    if (typeof isDaily !== 'boolean') throw new Error('switcher: isDaily must be a boolean')

    return {
      kind,
      documentPath: requireString(entry, 'documentPath', 'switcher'),
      title: requireString(entry, 'title', 'switcher'),
      headingPath: requireString(entry, 'headingPath', 'switcher'),
      level,
      state: optionalNodeState(entry.state, 'switcher'),
      deadline,
      closed: closed ?? null,
      line: requireFinite(entry, 'line', 'switcher'),
      offset: requireFinite(entry, 'offset', 'switcher'),
      isDaily
    }
  })
}

export function parseSearchRecords(input: unknown): SearchRecord[] {
  return parseArray(input, 'search').map((entry) => {
    if (!isRecord(entry)) throw new Error('search: each entry must be an object')
    return {
      documentPath: requireString(entry, 'documentPath', 'search'),
      title: requireString(entry, 'title', 'search'),
      headingPath: requireString(entry, 'headingPath', 'search'),
      line: requireFinite(entry, 'line', 'search'),
      offset: requireFinite(entry, 'offset', 'search'),
      snippet: requireString(entry, 'snippet', 'search'),
      matchStart: requireFinite(entry, 'matchStart', 'search'),
      matchLength: requireFinite(entry, 'matchLength', 'search')
    }
  })
}

export function parseLinkTargetRecords(input: unknown): LinkTargetRecord[] {
  return parseArray(input, 'links').map((entry) => {
    if (!isRecord(entry)) throw new Error('links: each entry must be an object')

    const kind = entry.kind
    if (kind !== 'document' && kind !== 'node') {
      throw new Error('links: kind must be "document" or "node"')
    }

    const level = entry.level
    if (level !== null && (typeof level !== 'number' || !Number.isFinite(level))) {
      throw new Error('links: level must be a number or null')
    }

    const id = entry.id
    if (id !== null && typeof id !== 'string') {
      throw new Error('links: id must be a string or null')
    }

    return {
      kind,
      documentPath: requireString(entry, 'documentPath', 'links'),
      documentTitle: requireString(entry, 'documentTitle', 'links'),
      title: requireString(entry, 'title', 'links'),
      headingPath: requireString(entry, 'headingPath', 'links'),
      level,
      id,
      offset: requireFinite(entry, 'offset', 'links'),
      line: requireFinite(entry, 'line', 'links')
    }
  })
}

export function parseBacklinkRecords(input: unknown): BacklinkRecord[] {
  return parseArray(input, 'backlinks').map((entry) => {
    if (!isRecord(entry)) throw new Error('backlinks: each entry must be an object')

    const heading = entry.heading
    if (heading !== null && typeof heading !== 'string') {
      throw new Error('backlinks: heading must be a string or null')
    }

    return {
      documentPath: requireString(entry, 'documentPath', 'backlinks'),
      documentTitle: requireString(entry, 'documentTitle', 'backlinks'),
      heading,
      headingPath: requireString(entry, 'headingPath', 'backlinks'),
      target: requireString(entry, 'target', 'backlinks'),
      snippet: requireString(entry, 'snippet', 'backlinks'),
      line: requireFinite(entry, 'line', 'backlinks'),
      offset: requireFinite(entry, 'offset', 'backlinks')
    }
  })
}

export function parseCreateDocumentResult(input: unknown): CreateDocumentResult {
  if (!isRecord(input)) throw new Error('create: expected an object')
  const kind = input.kind
  if (kind !== 'created' && kind !== 'existing') {
    throw new Error('create: kind must be "created" or "existing"')
  }
  return {
    kind,
    documentPath: requireString(input, 'documentPath', 'create'),
    title: requireString(input, 'title', 'create'),
    stamp: parseDocumentStamp(input.stamp)
  }
}

export function parseRefileNodeRequest(input: unknown): RefileNodeRequest {
  if (!isRecord(input)) throw new Error('refile: expected an object')

  const destinationPath = input.destinationPath
  if (destinationPath !== null && typeof destinationPath !== 'string') {
    throw new Error('refile: destinationPath must be a string or null')
  }
  const createTitle = input.createTitle
  if (createTitle !== null && typeof createTitle !== 'string') {
    throw new Error('refile: createTitle must be a string or null')
  }

  return {
    destinationPath,
    createTitle,
    parentHeadingPath: requireString(input, 'parentHeadingPath', 'refile'),
    nodeText: requireString(input, 'nodeText', 'refile')
  }
}

export function parseRefileNodeResult(input: unknown): RefileNodeResult {
  if (!isRecord(input)) throw new Error('refile: expected an object')
  if (input.kind !== 'moved') throw new Error('refile: kind must be "moved"')

  return {
    kind: 'moved',
    destinationDocumentPath: requireString(input, 'destinationDocumentPath', 'refile'),
    title: requireString(input, 'title', 'refile'),
    text: requireString(input, 'text', 'refile'),
    stamp: parseDocumentStamp(input.stamp)
  }
}

const REFUSAL_REASONS: readonly RenameRefusalReason[] = [
  'collision',
  'daily',
  'invalid',
  'missing'
]

export function parseRenameDocumentResult(input: unknown): RenameDocumentResult {
  if (!isRecord(input)) throw new Error('rename: expected an object')

  if (input.kind === 'refused') {
    const reason = input.reason
    if (!REFUSAL_REASONS.some((candidate) => candidate === reason)) {
      throw new Error('rename: unknown refusal reason')
    }
    return { kind: 'refused', reason: reason as RenameRefusalReason }
  }

  if (input.kind !== 'renamed') throw new Error('rename: kind must be "renamed" or "refused"')

  return {
    kind: 'renamed',
    documentPath: requireString(input, 'documentPath', 'rename'),
    title: requireString(input, 'title', 'rename'),
    stamp: parseDocumentStamp(input.stamp)
  }
}

const TRASH_REFUSAL_REASONS: readonly TrashRefusalReason[] = ['daily', 'invalid', 'missing']

export function parseTrashDocumentResult(input: unknown): TrashDocumentResult {
  if (!isRecord(input)) throw new Error('trash: expected an object')

  if (input.kind === 'refused') {
    const reason = input.reason
    if (!TRASH_REFUSAL_REASONS.some((candidate) => candidate === reason)) {
      throw new Error('trash: unknown refusal reason')
    }
    return { kind: 'refused', reason: reason as TrashRefusalReason }
  }

  if (input.kind !== 'trashed') throw new Error('trash: kind must be "trashed" or "refused"')

  return {
    kind: 'trashed',
    documentPath: requireString(input, 'documentPath', 'trash'),
    title: requireString(input, 'title', 'trash')
  }
}

export function parseUiPrefs(input: unknown): UiPrefs {
  if (!isRecord(input)) throw new Error('prefs: expected an object')
  if (typeof input.sidebarCollapsed !== 'boolean') {
    throw new Error('prefs: sidebarCollapsed must be a boolean')
  }
  // A prefs file written before the Focus rail existed simply starts open.
  const focusRailCollapsed = input.focusRailCollapsed ?? false
  if (typeof focusRailCollapsed !== 'boolean') {
    throw new Error('prefs: focusRailCollapsed must be a boolean')
  }
  const recentDocuments = parseArray(input.recentDocuments, 'prefs').map((entry) => {
    if (typeof entry !== 'string') throw new Error('prefs: recentDocuments must be strings')
    return entry
  })

  return { sidebarCollapsed: input.sidebarCollapsed, focusRailCollapsed, recentDocuments }
}

export function parseGlobalCaptureStatus(input: unknown): GlobalCaptureStatus {
  if (!isRecord(input)) throw new Error('capture: status expects an object')
  if (typeof input.registered !== 'boolean') {
    throw new Error('capture: registered must be a boolean')
  }
  if (input.notice !== null && typeof input.notice !== 'string') {
    throw new Error('capture: notice must be a string or null')
  }
  return { registered: input.registered, notice: input.notice }
}

function parseCaptureRect(input: unknown, label: string): CapturePanelRect | null {
  if (input === null) return null
  if (!isRecord(input)) throw new Error(`${label}: rect must be an object or null`)
  return {
    x: requireFinite(input, 'x', label),
    y: requireFinite(input, 'y', label),
    width: requireFinite(input, 'width', label),
    height: requireFinite(input, 'height', label)
  }
}

export function parseCapturePanelInfo(input: unknown): CapturePanelInfo | null {
  if (input === null) return null
  if (!isRecord(input)) throw new Error('capture: panel must be an object or null')

  const type = input.type
  if (type !== null && typeof type !== 'string') {
    throw new Error('capture: panel type must be a string or null')
  }
  const alwaysOnTopLevel = input.alwaysOnTopLevel
  if (alwaysOnTopLevel !== null && typeof alwaysOnTopLevel !== 'string') {
    throw new Error('capture: alwaysOnTopLevel must be a string or null')
  }

  const booleans = [
    'frame',
    'resizable',
    'minimizable',
    'maximizable',
    'fullscreenable',
    'skipTaskbar',
    'alwaysOnTop',
    'visibleOnAllWorkspaces',
    'visible'
  ] as const
  for (const key of booleans) {
    if (typeof input[key] !== 'boolean') {
      throw new Error(`capture: panel ${key} must be a boolean`)
    }
  }

  return {
    title: requireString(input, 'title', 'capture: panel'),
    type,
    frame: input.frame as boolean,
    resizable: input.resizable as boolean,
    minimizable: input.minimizable as boolean,
    maximizable: input.maximizable as boolean,
    fullscreenable: input.fullscreenable as boolean,
    skipTaskbar: input.skipTaskbar as boolean,
    alwaysOnTop: input.alwaysOnTop as boolean,
    alwaysOnTopLevel,
    visibleOnAllWorkspaces: input.visibleOnAllWorkspaces as boolean,
    bounds: parseCaptureRect(input.bounds, 'capture: panel bounds'),
    workArea: parseCaptureRect(input.workArea, 'capture: panel workArea'),
    visible: input.visible as boolean
  }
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
  undoSave: 'undo:save',
  listDocuments: 'doc:list',
  switcher: 'nav:switcher',
  search: 'nav:search',
  linkTargets: 'nav:link-targets',
  backlinks: 'nav:backlinks',
  create: 'doc:create',
  rename: 'doc:rename',
  trash: 'doc:trash',
  refile: 'doc:refile',
  prefsRead: 'prefs:read',
  prefsWrite: 'prefs:write',
  openExternalUrl: 'app:open-external-url',
  captureStatus: 'capture:status',
  captureSubmit: 'capture:submit',
  captureDismiss: 'capture:dismiss',
  captureReset: 'capture:reset',
  captureRequest: 'capture:request',
  captureResponse: 'capture:response',
  captureTestToggle: 'capture:test-toggle',
  captureTestPanel: 'capture:test-panel'
} as const
