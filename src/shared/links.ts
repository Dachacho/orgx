/**
 * Links (`[[...]]`), their targets, and the Backlinks they create.
 *
 * A Link is plain Markdown text: orgx never rewrites or hides it. This module
 * only reads the buffer, resolves what a Link points at against the Workspace
 * Index, and turns the incoming Links for a Document into Backlinks. Nothing
 * here touches the filesystem, so the rules are testable on their own.
 */

import { type SourceRange } from './markdown'

/** What the text between `[[` and `]]` asks for. */
export type LinkTarget =
  | { kind: 'document'; title: string }
  | { kind: 'node'; documentTitle: string; heading: string }
  | { kind: 'id'; id: string }

/** One `[[...]]` occurrence in a Document. */
export interface LinkToken {
  /** Offset of the first `[`. */
  from: number
  /** Offset just after the closing `]]`. */
  to: number
  /** The raw text between the brackets, byte-exact. */
  text: string
  /** The parsed target, or null when the brackets hold no usable target. */
  target: LinkTarget | null
}

/** A Node as Link resolution and Backlinks need it. */
export interface LinkNodeSource {
  title: string
  /** Ancestor headings, outermost first, joined with ` › `. */
  headingPath: string
  level: number
  /** The `id::` value, or null when the Node has none. */
  id: string | null
  /** Character offset of the heading line's first character. */
  offset: number
  /** Zero-based line of the heading line. */
  line: number
}

/** A Document as Link resolution and Backlinks need it. */
export interface LinkDocumentSource {
  documentPath: string
  /** The filename without `.md`. */
  title: string
  text: string
  nodes: readonly LinkNodeSource[]
}

/**
 * One target the Link editor can offer: a Document or a Node heading. The
 * Workspace Index produces these; the renderer never queries the disk itself.
 */
export interface LinkTargetRecord {
  kind: 'document' | 'node'
  documentPath: string
  documentTitle: string
  /** The Document Title for a document, or the Node heading for a node. */
  title: string
  /** Ancestor headings of a Node, or '' for a Document. */
  headingPath: string
  level: number | null
  /** The Node's `id::` value, or null. */
  id: string | null
  offset: number
  line: number
}

/** One incoming Link, as the Backlinks panel shows it. */
export interface BacklinkRecord {
  /** The Document that contains the Link. */
  documentPath: string
  documentTitle: string
  /** The Node containing the Link, or null when it sits before any heading. */
  heading: string | null
  /** The Node's ancestor headings, outermost first, or ''. */
  headingPath: string
  /** The raw text between the brackets. */
  target: string
  /** The source line, trimmed to one line. */
  snippet: string
  /** Zero-based line of the Link. */
  line: number
  /** Offset of the Link's first bracket. */
  offset: number
}

export type LinkResolution =
  | { kind: 'resolved'; target: LinkTargetRecord }
  | { kind: 'missing-document'; title: string; heading: string | null }
  | { kind: 'missing-heading'; documentPath: string; documentTitle: string; heading: string }
  | { kind: 'missing-id'; id: string }

export interface LinkResolver {
  resolve(target: LinkTarget): LinkResolution
}

export interface LinkWorkspace extends LinkResolver {
  /** Every Document and Node heading, in source order. */
  targets: readonly LinkTargetRecord[]
  /** Every incoming Link to a Document or one of its Nodes. */
  backlinks(documentPath: string): BacklinkRecord[]
}

const LINK_PATTERN = /\[\[([^\]\r\n]*?)\]\]/g

function normalized(value: string): string {
  // Titles on disk are normalized to NFC when created or renamed, so a
  // decomposed `e` + combining accent must land on the same key as its
  // composed `é`. Lowercase first: some letters decompose when lowercased.
  return value.trim().toLowerCase().normalize('NFC')
}

/** Parse the text between `[[` and `]]`, or null when it names nothing. */
export function parseLinkText(text: string): LinkTarget | null {
  const trimmed = text.trim()
  if (trimmed === '') return null

  if (trimmed.toLowerCase().startsWith('id:')) {
    const id = trimmed.slice(3).trim()
    return id === '' ? null : { kind: 'id', id }
  }

  const hash = trimmed.indexOf('#')
  if (hash >= 0) {
    const documentTitle = trimmed.slice(0, hash).trim()
    const heading = trimmed.slice(hash + 1).trim()
    if (documentTitle === '' || heading === '') return null
    return { kind: 'node', documentTitle, heading }
  }

  return { kind: 'document', title: trimmed }
}

const FENCE_OPEN_ANY = /^[ \t]*(`{3,}|~{3,})(.*)$/
const FENCE_CLOSE_ANY = /^[ \t]*(`{3,}|~{3,})[ \t]*$/

/**
 * One stretch of code. An inline span's `to` is the offset just past its
 * closing backticks; a fenced block's `to` is the terminator that ends its
 * closing fence line, so a caret sitting at the end of that line still
 * counts as inside. `inclusiveEnd` makes that difference explicit.
 */
interface CodeRange extends SourceRange {
  inclusiveEnd: boolean
}

/**
 * Every fenced code block (including indented fences) plus every inline
 * backtick code span (`...`, ``...``, ```...``` on one line). Nothing inside
 * any of these ranges is parsed as a `[[...]]` Link.
 */
function codeRanges(source: string): CodeRange[] {
  const ranges: CodeRange[] = []
  let open: { character: string; length: number; from: number } | null = null

  let cursor = 0
  while (cursor <= source.length) {
    let end = cursor
    while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1
    const lineText = source.slice(cursor, end)
    const nextCursor =
      end >= source.length
        ? source.length + 1
        : source[end] === '\r' && source[end + 1] === '\n'
          ? end + 2
          : end + 1

    if (open !== null) {
      const close = FENCE_CLOSE_ANY.exec(lineText)
      if (close && close[1]![0] === open.character && close[1]!.length >= open.length) {
        ranges.push({ from: open.from, to: end, inclusiveEnd: true })
        open = null
      }
      cursor = nextCursor
      continue
    }

    const fence = FENCE_OPEN_ANY.exec(lineText)
    if (fence) {
      const marker = fence[1]!
      const info = fence[2]!
      // A backtick fence's info string cannot contain backticks; a single-line
      // ```foo``` is an inline code span and falls through below.
      if (!(marker[0] === '`' && info.includes('`'))) {
        open = { character: marker[0]!, length: marker.length, from: cursor }
        cursor = nextCursor
        continue
      }
    }

    // Inline backtick code spans on this line (`...`, ``...``, ```...```).
    let index = 0
    while (index < lineText.length) {
      if (lineText[index] !== '`') {
        index += 1
        continue
      }
      const runStart = index
      while (index < lineText.length && lineText[index] === '`') index += 1
      const tickCount = index - runStart

      // Look for a matching run of exact length `tickCount` on the same line.
      let search = index
      let closedAt = -1
      while (search < lineText.length) {
        if (lineText[search] !== '`') {
          search += 1
          continue
        }
        const closeStart = search
        while (search < lineText.length && lineText[search] === '`') search += 1
        if (search - closeStart === tickCount) {
          closedAt = search
          break
        }
      }

      if (closedAt !== -1) {
        ranges.push({ from: cursor + runStart, to: cursor + closedAt, inclusiveEnd: false })
        index = closedAt
      }
    }

    cursor = nextCursor
  }

  if (open !== null) ranges.push({ from: open.from, to: source.length, inclusiveEnd: true })

  return ranges
}

/**
 * Every `[[...]]` in the source, in order, excluding fenced code blocks and
 * inline backtick code spans. Offsets are character offsets into `source`.
 */
export function extractLinks(source: string): LinkToken[] {
  const excluded = codeRanges(source)
  const links: LinkToken[] = []
  let rangeIndex = 0

  for (const match of source.matchAll(LINK_PATTERN)) {
    const from = match.index ?? 0
    while (rangeIndex < excluded.length && excluded[rangeIndex]!.to <= from) rangeIndex += 1

    const span = excluded[rangeIndex]
    if (span !== undefined && from >= span.from && from < span.to) continue

    const text = match[1] ?? ''
    links.push({
      from,
      to: from + match[0].length,
      text,
      target: parseLinkText(text)
    })
  }

  return links
}

/**
 * Whether an offset sits inside a fenced code block, an inline backtick code
 * span, or an unclosed inline backtick run on the current line.
 */
export function isInsideFencedCode(source: string, offset: number): boolean {
  const insideCode = codeRanges(source).some((range) =>
    range.inclusiveEnd
      ? offset >= range.from && offset <= range.to
      : offset >= range.from && offset < range.to
  )
  if (insideCode) {
    return true
  }

  // Also suppress autocomplete while the user is mid-inline-code (`[[ or ```[[).
  const lineStart = Math.max(source.lastIndexOf('\n', offset - 1), source.lastIndexOf('\r', offset - 1)) + 1
  const before = source.slice(lineStart, offset)
  let openTicks = 0
  let index = 0
  while (index < before.length) {
    if (before[index] !== '`') {
      index += 1
      continue
    }
    const start = index
    while (index < before.length && before[index] === '`') index += 1
    const count = index - start
    if (openTicks === 0) openTicks = count
    else if (openTicks === count) openTicks = 0
  }
  return openTicks > 0
}

/** The text to insert between `[[` and `]]` for a target. */
export function targetText(target: LinkTarget): string {
  switch (target.kind) {
    case 'document':
      return target.title
    case 'node':
      return `${target.documentTitle}#${target.heading}`
    case 'id':
      return `id:${target.id}`
  }
}

/** Every Document and Node heading the Link editor can offer. */
export function linkTargets(
  documents: readonly LinkDocumentSource[]
): LinkTargetRecord[] {
  const targets: LinkTargetRecord[] = []

  for (const document of documents) {
    targets.push({
      kind: 'document',
      documentPath: document.documentPath,
      documentTitle: document.title,
      title: document.title,
      headingPath: '',
      level: null,
      id: null,
      offset: 0,
      line: 0
    })

    for (const node of document.nodes) {
      targets.push({
        kind: 'node',
        documentPath: document.documentPath,
        documentTitle: document.title,
        title: node.title,
        headingPath: node.headingPath,
        level: node.level,
        id: node.id,
        offset: node.offset,
        line: node.line
      })
    }
  }

  return targets
}

interface TargetMaps {
  documents: Map<string, LinkTargetRecord>
  nodes: Map<string, Map<string, LinkTargetRecord>>
  ids: Map<string, LinkTargetRecord>
}

function targetMaps(targets: readonly LinkTargetRecord[]): TargetMaps {
  const documents = new Map<string, LinkTargetRecord>()
  const nodes = new Map<string, Map<string, LinkTargetRecord>>()
  const ids = new Map<string, LinkTargetRecord>()

  for (const target of targets) {
    if (target.kind === 'document') {
      const key = normalized(target.title)
      if (!documents.has(key)) documents.set(key, target)
      continue
    }

    const documentKey = normalized(target.documentTitle)
    let byHeading = nodes.get(documentKey)
    if (byHeading === undefined) {
      byHeading = new Map()
      nodes.set(documentKey, byHeading)
    }
    const headingKey = normalized(target.title)
    if (!byHeading.has(headingKey)) byHeading.set(headingKey, target)

    if (target.id !== null && target.id.trim() !== '' && !ids.has(target.id)) {
      ids.set(target.id, target)
    }
  }

  return { documents, nodes, ids }
}

/**
 * A resolver over one snapshot of the Workspace Index. Build it once per
 * target refresh: maps keep every Link lookup cheap.
 */
export function createLinkResolver(targets: readonly LinkTargetRecord[]): LinkResolver {
  const maps = targetMaps(targets)

  return {
    resolve(target) {
      switch (target.kind) {
        case 'document': {
          const document = maps.documents.get(normalized(target.title))
          if (document === undefined) {
            return { kind: 'missing-document', title: target.title, heading: null }
          }
          return { kind: 'resolved', target: document }
        }

        case 'node': {
          const document = maps.documents.get(normalized(target.documentTitle))
          if (document === undefined) {
            return {
              kind: 'missing-document',
              title: target.documentTitle,
              heading: target.heading
            }
          }

          const node = maps.nodes.get(normalized(target.documentTitle))?.get(normalized(target.heading))
          if (node === undefined) {
            return {
              kind: 'missing-heading',
              documentPath: document.documentPath,
              documentTitle: document.documentTitle,
              heading: target.heading
            }
          }
          return { kind: 'resolved', target: node }
        }

        case 'id': {
          const node = maps.ids.get(target.id)
          if (node === undefined) return { kind: 'missing-id', id: target.id }
          return { kind: 'resolved', target: node }
        }
      }
    }
  }
}

interface SourceLine {
  index: number
  start: number
  end: number
  text: string
}

function sourceLines(text: string): SourceLine[] {
  const lines: SourceLine[] = []
  const terminator = /\r\n|\r|\n/g
  let start = 0
  let index = 0
  let match: RegExpExecArray | null

  while ((match = terminator.exec(text)) !== null) {
    lines.push({ index, start, end: match.index, text: text.slice(start, match.index) })
    start = match.index + match[0].length
    index += 1
  }

  lines.push({ index, start, end: text.length, text: text.slice(start) })
  return lines
}

function lineAt(lines: readonly SourceLine[], offset: number): SourceLine {
  let low = 0
  let high = lines.length - 1

  while (low <= high) {
    const middle = (low + high) >> 1
    const line = lines[middle]!
    if (offset < line.start) high = middle - 1
    else if (offset > line.end) low = middle + 1
    else return line
  }

  return lines[Math.min(Math.max(low, 0), lines.length - 1)]!
}

function enclosingNode(
  nodes: readonly LinkNodeSource[],
  offset: number
): LinkNodeSource | null {
  let found: LinkNodeSource | null = null
  for (const node of nodes) {
    if (node.offset > offset) break
    found = node
  }
  return found
}

interface Occurrence {
  source: LinkDocumentSource
  token: LinkToken
  node: LinkNodeSource | null
  line: SourceLine
  resolution: LinkResolution | null
}

/**
 * An immutable snapshot of the Workspace's Links. The Index builds one from
 * its parsed Documents; the editor uses the same resolver over Link targets.
 */
export function createLinkWorkspace(
  documents: readonly LinkDocumentSource[]
): LinkWorkspace {
  const targets = linkTargets(documents)
  const resolver = createLinkResolver(targets)
  let cached: Occurrence[] | null = null

  function occurrences(): Occurrence[] {
    if (cached !== null) return cached

    const all: Occurrence[] = []
    for (const source of documents) {
      const lines = sourceLines(source.text)
      for (const token of extractLinks(source.text)) {
        all.push({
          source,
          token,
          node: enclosingNode(source.nodes, token.from),
          line: lineAt(lines, token.from),
          resolution: token.target === null ? null : resolver.resolve(token.target)
        })
      }
    }

    cached = all
    return all
  }

  return {
    targets,
    resolve: (target) => resolver.resolve(target),
    backlinks(documentPath) {
      return occurrences()
        .filter(
          (occurrence) =>
            occurrence.resolution !== null &&
            occurrence.resolution.kind === 'resolved' &&
            occurrence.resolution.target.documentPath === documentPath
        )
        .map((occurrence) => ({
          documentPath: occurrence.source.documentPath,
          documentTitle: occurrence.source.title,
          heading: occurrence.node?.title ?? null,
          headingPath: occurrence.node?.headingPath ?? '',
          target: occurrence.token.text.trim(),
          snippet: occurrence.line.text.trim(),
          line: occurrence.line.index,
          offset: occurrence.token.from
        }))
        .sort((left, right) => {
          if (left.documentTitle !== right.documentTitle) {
            return left.documentTitle.localeCompare(right.documentTitle)
          }
          return left.offset - right.offset
        })
    }
  }
}
