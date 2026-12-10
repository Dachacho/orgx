/**
 * The Workspace Index: a disposable, incremental lookup over the Markdown
 * files at the Workspace root.
 *
 * It exists so search and the switcher can be fast without ever becoming a
 * second source of truth. Everything in it is derived from the files and is
 * rebuilt from them when the cache is missing or corrupt. The cache lives in
 * userData, never inside the Workspace (ADR 0001).
 */

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
  type Dirent
} from 'node:fs'
import { dirname, join } from 'node:path'
import { isDailyFilename, splitDocumentTitle, titleFromFilename } from '../shared/filename'
import {
  createLinkWorkspace,
  linkTargets as linkTargetsOf,
  type BacklinkRecord,
  type LinkDocumentSource,
  type LinkTargetRecord
} from '../shared/links'
import { outlineHeadings, parse, type Node as MarkdownNode, type NodeState } from '../shared/markdown'

const CACHE_VERSION = 3
const SEARCH_LIMIT = 200
const SNIPPET_LIMIT = 120

export interface IndexedNode {
  /** The heading text after any State keyword. */
  title: string
  /** Ancestor headings, outermost first, joined with ` › `. */
  headingPath: string
  level: number
  state: NodeState | null
  /** The raw `deadline::` value, still unparsed, or null. */
  deadline: string | null
  /** The raw `closed::` value when present, or null. */
  closed: string | null
  /** The `id::` value when present, so Links can reuse the Index. */
  id: string | null
  /** Every property directly under the heading, values trimmed. */
  properties: Record<string, string>
  /** Zero-based line of the heading line. */
  line: number
  /** Character offset of the heading line's first character. */
  offset: number
  /** The Node's body, byte-exact. */
  body: string
}

export interface IndexedDocument {
  documentPath: string
  /** The filename without `.md`: the Document's Title. */
  title: string
  isDaily: boolean
  mtimeMs: number
  size: number
  nodes: IndexedNode[]
  /** The whole file, used for full-text snippets and line matching. */
  text: string
  /** True when the file could not be read; it stays searchable by Title. */
  unreadable: boolean
}

export interface SwitcherItem {
  kind: 'document' | 'node'
  documentPath: string
  /** The Document Title, or the Node heading. */
  title: string
  /** For a Node, its ancestor path; empty for Documents and root Nodes. */
  headingPath: string
  level: number | null
  state: NodeState | null
  deadline: string | null
  closed: string | null
  line: number
  offset: number
  isDaily: boolean
}

export interface SearchHit {
  documentPath: string
  title: string
  /** The full heading path including the matched Node, or '' for preamble. */
  headingPath: string
  line: number
  offset: number
  snippet: string
  matchStart: number
  matchLength: number
}

export interface WorkspaceIndexOptions {
  workspace: string
  /** The disposable cache file, always in userData. */
  cacheFile: string
  /** Test seam: lets a test make one file unreadable. */
  readText?: (filePath: string) => string
  /** Test seam: observes which files were reparsed. */
  onParse?: (documentPath: string) => void
}

export interface WorkspaceIndex {
  /** Rescan the directory, reparsing only files whose mtime or size moved. */
  refresh(): void
  documents(): IndexedDocument[]
  switcherItems(): SwitcherItem[]
  search(query: string): SearchHit[]
  lookup(documentPath: string): IndexedDocument | null
  /** Drop one Document from the cache after it moves out of the Workspace. */
  remove(documentPath: string): void
  documentCount(): number
  /** Every Document and Node heading the Link editor can offer. */
  linkTargets(): LinkTargetRecord[]
  /** Every incoming Link to a Document or one of its Nodes. */
  backlinks(documentPath: string): BacklinkRecord[]
}

interface CachePayload {
  version: number
  workspace: string
  documents: IndexedDocument[]
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Node states a cache Node may carry. Keyed by `NodeState` so a new state breaks here. */
const NODE_STATES: Record<NodeState, true> = { TODO: true, DONE: true }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNodeStateValue(value: unknown): value is NodeState {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(NODE_STATES, value)
}

/**
 * A cached Node must carry every field `IndexedNode` promises. One damaged
 * entry would break the switcher and Agenda for as long as its file's
 * (mtimeMs, size) stayed put, so a single bad Node invalidates the payload.
 */
function isIndexedNode(value: unknown): value is IndexedNode {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    typeof value.headingPath === 'string' &&
    typeof value.level === 'number' &&
    (value.state === null || isNodeStateValue(value.state)) &&
    (value.deadline === null || typeof value.deadline === 'string') &&
    (value.closed === null || typeof value.closed === 'string') &&
    (value.id === null || typeof value.id === 'string') &&
    isRecord(value.properties) &&
    Object.values(value.properties).every((property) => typeof property === 'string') &&
    typeof value.line === 'number' &&
    typeof value.offset === 'number' &&
    typeof value.body === 'string'
  )
}

function isCachePayload(value: unknown): value is CachePayload {
  if (!isRecord(value)) return false
  if (value.version !== CACHE_VERSION) return false
  if (typeof value.workspace !== 'string') return false
  if (!Array.isArray(value.documents)) return false

  return value.documents.every(
    (document) =>
      isRecord(document) &&
      typeof document.documentPath === 'string' &&
      typeof document.title === 'string' &&
      typeof document.isDaily === 'boolean' &&
      typeof document.mtimeMs === 'number' &&
      typeof document.size === 'number' &&
      typeof document.text === 'string' &&
      typeof document.unreadable === 'boolean' &&
      Array.isArray(document.nodes) &&
      document.nodes.every(isIndexedNode)
  )
}

interface SourceLine {
  text: string
  offset: number
}

/** Lines and their source offsets, with every terminator form understood. */
function sourceLines(text: string): SourceLine[] {
  const lines: SourceLine[] = []
  const terminator = /\r\n|\r|\n/g
  let start = 0
  let match: RegExpExecArray | null

  while ((match = terminator.exec(text)) !== null) {
    lines.push({ text: text.slice(start, match.index), offset: start })
    start = match.index + match[0].length
  }

  lines.push({ text: text.slice(start), offset: start })
  return lines
}

function lineAt(text: string, offset: number): number {
  const before = text.slice(0, Math.max(0, offset))
  return before.split(/\r\n|\r|\n/).length - 1
}

function headingPathOf(parentPath: string, title: string): string {
  return parentPath === '' ? title : `${parentPath} › ${title}`
}

interface TreeNode {
  node: MarkdownNode
  parentPath: string
}

function collectNodes(
  nodes: readonly MarkdownNode[],
  parentPath: string,
  into: TreeNode[]
): void {
  for (const node of nodes) {
    into.push({ node, parentPath })
    collectNodes(node.children, headingPathOf(parentPath, node.title), into)
  }
}

function propertiesOf(node: MarkdownNode): Record<string, string> {
  const properties: Record<string, string> = {}
  for (const property of node.properties) {
    if (properties[property.key] === undefined) properties[property.key] = property.value.trim()
  }
  return properties
}

/** Parse one file into the Document record the Index keeps. */
export function indexDocument(
  documentPath: string,
  title: string,
  isDaily: boolean,
  mtimeMs: number,
  size: number,
  text: string,
  unreadable: boolean
): IndexedDocument {
  const nodes: IndexedNode[] = []
  const split = unreadable ? { title: null, body: '' } : splitDocumentTitle(text)
  const effectiveTitle = split.title ?? title
  const bodyText = split.body

  if (!unreadable) {
    try {
      const headings = outlineHeadings(bodyText)
      const entries: TreeNode[] = []
      collectNodes(parse(bodyText).nodes, '', entries)

      entries.forEach(({ node, parentPath }, index) => {
        const heading = headings[index]
        if (heading === undefined) return

        const properties = propertiesOf(node)
        nodes.push({
          title: node.title,
          headingPath: parentPath,
          level: node.level,
          state: node.state,
          deadline: properties.deadline ?? null,
          closed: properties.closed ?? null,
          id: properties.id ?? null,
          properties,
          line: lineAt(bodyText, heading.from),
          offset: heading.from,
          body: node.body
        })
      })
    } catch {
      // A file the parser cannot read is still a Document: its Title is
      // searchable, it simply has no Nodes to jump to.
      nodes.length = 0
    }
  }

  return {
    documentPath,
    title: effectiveTitle,
    isDaily,
    mtimeMs,
    size,
    nodes,
    text: bodyText,
    unreadable
  }
}

/** Reduce an indexed Document to what Link resolution needs. */
function linkSource(document: IndexedDocument): LinkDocumentSource {
  return {
    documentPath: document.documentPath,
    title: document.title,
    text: document.text,
    nodes: document.nodes.map((node) => ({
      title: node.title,
      headingPath: node.headingPath,
      level: node.level,
      id: node.id,
      offset: node.offset,
      line: node.line
    }))
  }
}

function emptyDocument(
  documentPath: string,
  title: string,
  isDaily: boolean,
  mtimeMs: number,
  size: number
): IndexedDocument {
  return indexDocument(documentPath, title, isDaily, mtimeMs, size, '', true)
}

/** A short window around the match, with ellipses when it was clipped. */
function snippetFor(
  line: string,
  at: number,
  matchLength: number
): { snippet: string; matchStart: number; matchLength: number } {
  const trimmedStart = line.length - line.trimStart().length
  const body = line.trim()
  const matchAt = Math.max(0, at - trimmedStart)

  if (body.length <= SNIPPET_LIMIT) {
    return { snippet: body, matchStart: Math.min(matchAt, body.length), matchLength }
  }

  const start = Math.max(0, matchAt - 40)
  const end = Math.min(body.length, matchAt + matchLength + 40)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < body.length ? '…' : ''

  return {
    snippet: `${prefix}${body.slice(start, end)}${suffix}`,
    matchStart: prefix.length + (matchAt - start),
    matchLength
  }
}

/** Escape a literal for `new RegExp`, so a query is never read as a pattern. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function createWorkspaceIndex(options: WorkspaceIndexOptions): WorkspaceIndex {
  const readText = options.readText ?? ((filePath: string) => readFileSync(filePath, 'utf8'))

  /** Document path -> record, kept across refreshes for incremental reuse. */
  let cached: Map<string, IndexedDocument> | null = null
  let loaded = false

  function loadCache(): Map<string, IndexedDocument> {
    const documents = new Map<string, IndexedDocument>()
    if (options.cacheFile === '') return documents

    try {
      const payload: unknown = JSON.parse(readFileSync(options.cacheFile, 'utf8'))
      if (!isCachePayload(payload) || payload.workspace !== options.workspace) return documents

      for (const document of payload.documents) documents.set(document.documentPath, document)
    } catch {
      // Missing or corrupt: rebuild from the files. That is the whole point.
    }

    return documents
  }

  function ensureLoaded(): Map<string, IndexedDocument> {
    if (!loaded) {
      cached = loadCache()
      loaded = true
    }
    return cached ?? new Map<string, IndexedDocument>()
  }

  function saveCache(documents: readonly IndexedDocument[]): void {
    if (options.cacheFile === '') return

    try {
      mkdirSync(dirname(options.cacheFile), { recursive: true })
      const payload: CachePayload = {
        version: CACHE_VERSION,
        workspace: options.workspace,
        documents: [...documents].sort((left, right) =>
          left.documentPath < right.documentPath ? -1 : left.documentPath > right.documentPath ? 1 : 0
        )
      }
      const temporary = `${options.cacheFile}.tmp`
      writeFileSync(temporary, JSON.stringify(payload), 'utf8')
      renameSync(temporary, options.cacheFile)
    } catch {
      // The Index is disposable; a read-only userData must not block reading.
    }
  }

  function scan(): IndexedDocument[] {
    const previous = ensureLoaded()
    const documents: IndexedDocument[] = []
    let changed = false

    let entries: Dirent[]
    try {
      entries = readdirSync(options.workspace, { withFileTypes: true })
    } catch {
      // A workspace that vanished behaves like an empty one for this scan.
      if (previous.size > 0) saveCache([])
      cached = new Map()
      return []
    }

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue

      const documentPath = join(options.workspace, entry.name)
      let stats
      try {
        stats = statSync(documentPath)
      } catch {
        changed = true
        continue
      }

      const known = previous.get(documentPath)
      if (known !== undefined && known.mtimeMs === stats.mtimeMs && known.size === stats.size) {
        documents.push(known)
        continue
      }

      options.onParse?.(documentPath)
      changed = true

      const title = titleFromFilename(entry.name)
      const isDaily = isDailyFilename(entry.name)

      let text: string
      try {
        text = readText(documentPath)
      } catch {
        documents.push(emptyDocument(documentPath, title, isDaily, stats.mtimeMs, stats.size))
        continue
      }

      documents.push(indexDocument(documentPath, title, isDaily, stats.mtimeMs, stats.size, text, false))
    }

    // A deleted file is a change even though no surviving entry was reparsed.
    if (documents.length !== previous.size) changed = true

    cached = new Map(documents.map((document) => [document.documentPath, document]))
    if (changed) saveCache(documents)
    return documents
  }

  function sortedDocuments(documents: readonly IndexedDocument[]): IndexedDocument[] {
    return [...documents].sort((left, right) => natural.compare(left.title, right.title))
  }

  function refresh(): void {
    scan()
  }

  function documents(): IndexedDocument[] {
    return sortedDocuments(scan())
  }

  function switcherItems(): SwitcherItem[] {
    const items: SwitcherItem[] = []

    for (const document of sortedDocuments(scan())) {
      items.push({
        kind: 'document',
        documentPath: document.documentPath,
        title: document.title,
        headingPath: '',
        level: null,
        state: null,
        deadline: null,
        closed: null,
        line: 0,
        offset: 0,
        isDaily: document.isDaily
      })

      for (const node of document.nodes) {
        items.push({
          kind: 'node',
          documentPath: document.documentPath,
          title: node.title,
          headingPath: node.headingPath,
          level: node.level,
          state: node.state,
          deadline: node.deadline,
          closed: node.closed,
          line: node.line,
          offset: node.offset,
          isDaily: document.isDaily
        })
      }
    }

    return items
  }

  function search(query: string): SearchHit[] {
    const needle = query.trim().normalize('NFC')
    if (needle === '') return []

    // Compare composed text so a decomposed (NFD) filename or line meets an
    // NFC query. The match's offsets and length then land in that same
    // composed text the snippet is built from; lowercasing first could change
    // its length and misplace the highlight.
    const pattern = new RegExp(escapeRegExp(needle), 'iu')

    const titleHits: SearchHit[] = []
    const lineHits: SearchHit[] = []

    for (const document of sortedDocuments(scan())) {
      const title = document.title.normalize('NFC')
      const titleMatch = pattern.exec(title)
      if (titleMatch !== null) {
        titleHits.push({
          documentPath: document.documentPath,
          title: document.title,
          headingPath: '',
          line: 0,
          offset: 0,
          snippet: title,
          matchStart: titleMatch.index,
          matchLength: titleMatch[0].length
        })
      }

      if (document.text === '') continue

      const lines = sourceLines(document.text)
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!
        const text = line.text.normalize('NFC')
        const match = pattern.exec(text)
        if (match === null) continue

        // The Node whose heading is the nearest one at or above this line.
        let owningNode: IndexedNode | null = null
        for (const node of document.nodes) {
          if (node.line > index) break
          owningNode = node
        }

        const path =
          owningNode === null
            ? ''
            : headingPathOf(owningNode.headingPath, owningNode.title)

        const snippet = snippetFor(text, match.index, match[0].length)
        lineHits.push({
          documentPath: document.documentPath,
          title: document.title,
          headingPath: path,
          line: index,
          offset: line.offset,
          ...snippet
        })
      }
    }

    return [...titleHits, ...lineHits].slice(0, SEARCH_LIMIT)
  }

  function lookup(documentPath: string): IndexedDocument | null {
    ensureLoaded()
    const documents = scan()
    return documents.find((document) => document.documentPath === documentPath) ?? null
  }

  /**
   * A Document left the Workspace (moved to the Trash). Rescan first so any
   * other on-disk change is folded in, then write the cache without it.
   */
  function remove(documentPath: string): void {
    scan()
    if (cached === null) return
    if (cached.delete(documentPath)) saveCache([...cached.values()])
  }

  function documentCount(): number {
    return scan().length
  }

  function linkTargets(): LinkTargetRecord[] {
    return linkTargetsOf(sortedDocuments(scan()).map(linkSource))
  }

  function backlinks(documentPath: string): BacklinkRecord[] {
    const workspace = createLinkWorkspace(sortedDocuments(scan()).map(linkSource))
    return workspace.backlinks(documentPath)
  }

  return {
    refresh,
    documents,
    switcherItems,
    search,
    lookup,
    remove,
    documentCount,
    linkTargets,
    backlinks
  }
}
