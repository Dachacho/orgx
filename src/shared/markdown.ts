/**
 * The Markdown document model: a file becomes a tree of Nodes, and back.
 *
 * The model never normalises anything it did not have to understand. Every
 * byte the parser consumed is kept on the Node it belongs to, so a file the
 * app has not edited round-trips byte for byte. Bodies are opaque Markdown;
 * only headings and the property lines directly beneath them are interpreted.
 */

/**
 * The heading levels the parser recognises. `HeadingLevel` and the heading
 * pattern both derive from this list, so a level cannot exist in one and not
 * the other.
 */
const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const

export type HeadingLevel = (typeof HEADING_LEVELS)[number]

/**
 * The state keywords. `NodeState` and the state pattern both derive from this
 * list, so adding a state is one edit that the compiler then checks everywhere.
 */
const NODE_STATES = ['TODO', 'DONE'] as const

export type NodeState = (typeof NODE_STATES)[number]

/** Exactly the terminators `splitLines` can produce, or none at end of file. */
export type LineEnding = '\n' | '\r\n' | '\r' | ''

/** A `key:: value` line directly beneath a heading. */
export interface Property {
  /** Up to three spaces of indentation before the key. */
  indent: string
  /** Text before `::`. */
  key: string
  /** Whitespace between `::` and `value`, byte-exact. */
  separator: string
  /** Everything after the separator, byte-exact. Trim before comparing. */
  value: string
  /** The line's terminator. */
  ending: LineEnding
}

/**
 * The parts of a heading line that are formatting rather than meaning.
 * Keeping them lets `serialise` reproduce the line exactly.
 */
export interface HeadingFormat {
  /** Up to three spaces of indentation before the hashes. */
  indent: string
  /** Whitespace between the hashes and the rest of the line. */
  separator: string
  /** Whitespace between the state and the title. */
  stateSeparator: string
  /** Whitespace after the title when there is no closing sequence. */
  trailing: string
  /** An optional ATX closing sequence, including the whitespace before it. */
  closing: string
  /** The line's terminator. */
  ending: LineEnding
}

/** A heading and its body, up to the next heading of the same or higher level. */
export interface Node {
  level: HeadingLevel
  state: NodeState | null
  /** The heading text after the state, without an ATX closing sequence. */
  title: string
  properties: Property[]
  /** Opaque Markdown body, byte-exact, including line endings. */
  body: string
  children: Node[]
  format: HeadingFormat
}

export interface MarkdownDocument {
  /** Front matter and any text before the first heading, byte-exact. */
  preamble: string
  nodes: Node[]
}

export interface DocumentSource {
  /** The path used only to identify this document in a report. */
  path: string
  document: MarkdownDocument
}

export interface IdOccurrence {
  path: string
  level: HeadingLevel
  title: string
}

export interface DuplicateId {
  id: string
  occurrences: IdOccurrence[]
}

interface Line {
  /** Offset of the first character of this line in the source. */
  start: number
  text: string
  ending: LineEnding
}

interface ParsedHeading {
  level: HeadingLevel
  state: NodeState | null
  title: string
  /** Offset within the line where the state keyword starts, or null. */
  stateFrom: number | null
  /** Offset within the line just after the state keyword, or null. */
  stateTo: number | null
  /** Offset within the line where the title starts. */
  titleFrom: number
  format: HeadingFormat
}

interface HeadingAt {
  index: number
  heading: ParsedHeading
}

/** A construct that runs across lines and hides headings until it closes. */
type OpenBlock =
  | { kind: 'fence'; character: string; length: number }
  | { kind: 'html'; ends: (text: string) => boolean }

const HEADING = new RegExp(`^( {0,3})(#{1,${HEADING_LEVELS.length}})(?:([ \t]+)(.*))?$`)
const PROPERTY = /^( {0,3})([^:\s]+)::([ \t]*)(.*)$/
const CLOSING = /([ \t]+)(#+)[ \t]*$/
const STATE = new RegExp(`^(${NODE_STATES.join('|')})(?=[ \t]|$)`)
/** Whether a matched token is one of the declared states. */
const isNodeState = (token: string): token is NodeState =>
  NODE_STATES.some((state) => state === token)
const TRAILING = /([ \t]+)$/
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const FRONT_MATTER_START = /^---[ \t]*$/
const FRONT_MATTER_END = /^(?:---|\.\.\.)[ \t]*$/

// CommonMark's block-level HTML tag names. A line opening one of these starts
// an HTML block, which runs until a blank line.
const HTML_BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'base',
  'basefont',
  'blockquote',
  'body',
  'caption',
  'center',
  'col',
  'colgroup',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'frame',
  'frameset',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'head',
  'header',
  'hr',
  'html',
  'iframe',
  'legend',
  'li',
  'link',
  'main',
  'menu',
  'menuitem',
  'nav',
  'noframes',
  'ol',
  'optgroup',
  'option',
  'p',
  'param',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'title',
  'tr',
  'track',
  'ul'
])

/** Split into lines without losing which terminator each line used. */
function splitLines(source: string): Line[] {
  const lines: Line[] = []
  let start = 0

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '\n') {
      lines.push({ start, text: source.slice(start, index), ending: '\n' })
      start = index + 1
    } else if (character === '\r') {
      const crlf = source[index + 1] === '\n'
      lines.push({ start, text: source.slice(start, index), ending: crlf ? '\r\n' : '\r' })
      if (crlf) index += 1
      start = index + 1
    }
  }

  if (start < source.length) lines.push({ start, text: source.slice(start), ending: '' })
  return lines
}

function sourceOf(lines: readonly Line[]): string {
  let result = ''
  for (const line of lines) result += line.text + line.ending
  return result
}

/** Offset just after a line's text, before its terminator. */
function textEnd(line: Line): number {
  return line.start + line.text.length
}

/** The number of lines in the leading front matter block, if it is closed. */
function frontMatterEnd(lines: readonly Line[]): number {
  if (lines.length === 0 || !FRONT_MATTER_START.test(lines[0]!.text)) return 0

  for (let index = 1; index < lines.length; index += 1) {
    if (FRONT_MATTER_END.test(lines[index]!.text)) return index + 1
  }

  // An unterminated block is not front matter; treat it as ordinary text.
  return 0
}

function openingFence(text: string): OpenBlock | null {
  const match = FENCE_OPEN.exec(text)
  if (!match) return null

  const marker = match[1]!
  const info = match[2]!
  // A backtick fence's info string may not contain a backtick.
  if (marker[0] === '`' && info.includes('`')) return null

  return { kind: 'fence', character: marker[0]!, length: marker.length }
}

function openingHtmlBlock(text: string): OpenBlock | null {
  if (/^ {0,3}<(?:script|pre|style|textarea)(?:[ \t>]|$)/i.test(text)) {
    return {
      kind: 'html',
      ends: (line) => /<\/(?:script|pre|style|textarea)>/i.test(line)
    }
  }

  if (/^ {0,3}<!--/.test(text)) {
    return { kind: 'html', ends: (line) => line.includes('-->') }
  }

  if (/^ {0,3}<\?/.test(text)) {
    return { kind: 'html', ends: (line) => line.includes('?>') }
  }

  if (/^ {0,3}<!\[CDATA\[/.test(text)) {
    return { kind: 'html', ends: (line) => line.includes(']]>') }
  }

  if (/^ {0,3}<![A-Z]/.test(text)) {
    return { kind: 'html', ends: (line) => line.includes('>') }
  }

  const tag = /^ {0,3}<\/?([A-Za-z][A-Za-z0-9-]*)(?:[ \t]|\/?>|$)/.exec(text)
  if (tag && HTML_BLOCK_TAGS.has(tag[1]!.toLowerCase())) {
    return { kind: 'html', ends: (line) => line.trim() === '' }
  }

  // Any complete tag alone on a line opens a block too.
  if (/^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*)?\/?>\s*$/.test(text)) {
    return { kind: 'html', ends: (line) => line.trim() === '' }
  }

  return null
}

/**
 * Headings that are real structure: outside front matter, fenced code and
 * HTML blocks. Each heading line is matched once, and its parse travels with it.
 */
function structuralHeadings(lines: readonly Line[], from: number): HeadingAt[] {
  const headings: HeadingAt[] = []
  let block: OpenBlock | null = null

  for (let index = from; index < lines.length; index += 1) {
    const line = lines[index]!
    const text = line.text

    switch (block?.kind) {
      case 'fence': {
        const close = FENCE_CLOSE.exec(text)
        if (close && close[1]![0] === block.character && close[1]!.length >= block.length) {
          block = null
        }
        continue
      }

      case 'html': {
        if (block.ends(text)) block = null
        continue
      }

      case undefined:
        // No block open: the line below may open one, or be a heading.
        break

      default: {
        // A block kind this loop does not understand stays opaque, so headings
        // inside it are never mistaken for structure.
        const _exhaustive: never = block
        void _exhaustive
        continue
      }
    }

    const opening = openingFence(text) ?? openingHtmlBlock(text)
    if (opening) {
      // A one-line HTML block never persists; a fence always runs to its close.
      const oneLine = opening.kind === 'html' && opening.ends(text)
      if (!oneLine) block = opening
      continue
    }

    const heading = parseHeadingLine(line)
    if (heading) headings.push({ index, heading })
  }

  return headings
}

function parseHeadingLine(line: Line): ParsedHeading | null {
  const match = HEADING.exec(line.text)
  if (!match) return null

  const level = HEADING_LEVELS[match[2]!.length - 1]
  if (level === undefined) return null

  const separator = match[3] ?? ''
  let rest = match[4] ?? ''

  let closing = ''
  const closingMatch = CLOSING.exec(rest)
  if (closingMatch) {
    closing = closingMatch[0]
    rest = rest.slice(0, closingMatch.index)
  }

  let state: NodeState | null = null
  let stateSeparator = ''
  let stateFrom: number | null = null
  let stateTo: number | null = null
  let titleFrom = match[1]!.length + level + separator.length
  const stateMatch = STATE.exec(rest)
  if (stateMatch) {
    const stateToken = stateMatch[1]!
    if (isNodeState(stateToken)) {
      state = stateToken
      stateFrom = titleFrom
      stateTo = stateFrom + stateToken.length
      rest = rest.slice(stateMatch[0].length)
      const whitespace = /^[ \t]+/.exec(rest)
      if (whitespace) {
        stateSeparator = whitespace[0]
        rest = rest.slice(stateSeparator.length)
      }
      titleFrom = stateTo + stateSeparator.length
    }
  }

  let trailing = ''
  if (closing === '') {
    const trailingMatch = TRAILING.exec(rest)
    if (trailingMatch) {
      trailing = trailingMatch[0]
      rest = rest.slice(0, trailingMatch.index)
    }
  }

  return {
    level,
    state,
    title: rest,
    stateFrom,
    stateTo,
    titleFrom,
    format: {
      indent: match[1]!,
      separator,
      stateSeparator,
      trailing,
      closing,
      ending: line.ending
    }
  }
}

function parseProperty(line: Line): Property | null {
  const match = PROPERTY.exec(line.text)
  if (!match) return null

  return {
    indent: match[1]!,
    key: match[2]!,
    separator: match[3]!,
    value: match[4]!,
    ending: line.ending
  }
}

function parseNode(
  lines: readonly Line[],
  start: number,
  end: number,
  heading: ParsedHeading
): Node {
  const properties: Property[] = []
  let cursor = start + 1

  while (cursor < end) {
    const property = parseProperty(lines[cursor]!)
    if (!property) break
    properties.push(property)
    cursor += 1
  }

  return {
    level: heading.level,
    state: heading.state,
    title: heading.title,
    properties,
    body: sourceOf(lines.slice(cursor, end)),
    children: [],
    format: heading.format
  }
}

/**
 * Parse a Markdown file into a tree of Nodes. The result is lossless: every
 * byte is either in `preamble`, a Node's fields, or a Node's body.
 */
export function parse(source: string): MarkdownDocument {
  const lines = splitLines(source)
  const contentStart = frontMatterEnd(lines)
  const headings = structuralHeadings(lines, contentStart)
  const preambleEnd = headings[0]?.index ?? lines.length
  const preamble = sourceOf(lines.slice(0, preambleEnd))

  const roots: Node[] = []
  const stack: Node[] = []

  headings.forEach((entry, position) => {
    const end = headings[position + 1]?.index ?? lines.length
    const node = parseNode(lines, entry.index, end, entry.heading)

    while (stack.length > 0 && stack[stack.length - 1]!.level >= node.level) {
      stack.pop()
    }

    const parent = stack[stack.length - 1]
    if (parent) parent.children.push(node)
    else roots.push(node)

    stack.push(node)
  })

  return { preamble, nodes: roots }
}

/** A Node's heading with the source offsets the outline editor needs. */
export interface OutlineHeading {
  level: HeadingLevel
  state: NodeState | null
  title: string
  /** Offset of the first character of the heading line. */
  from: number
  /** Offset just after the heading text, before its terminator. */
  lineEnd: number
  /** Offset just after the leading hashes. */
  hashEnd: number
  /** Where the state keyword starts, or null when the heading has none. */
  stateFrom: number | null
  /** Offset just after the state keyword, or null when the heading has none. */
  stateTo: number | null
  /** Where the heading title starts, after any state keyword and its space. */
  titleFrom: number
  /** Where folding this Node starts, or null when it has nothing beneath it. */
  foldFrom: number | null
  /**
   * Where folding this Node ends: the end of the last line in its subtree,
   * excluding that line's terminator. The terminator stays outside the fold so
   * the next heading keeps its own line; blank lines before it fold away.
   */
  foldTo: number
}

/** A span of source that is not Markdown structure. */
export interface SourceRange {
  from: number
  /** Offset just after the range's last character. */
  to: number
}

/**
 * Every fenced code block, including its opening and closing lines. Inside a
 * fence `[[...]]` is code, not a Link, so the Link parser needs the same fence
 * rules the outline does.
 */
export function fencedCodeRanges(source: string): SourceRange[] {
  const lines = splitLines(source)
  const ranges: SourceRange[] = []
  let open: { character: string; length: number; from: number } | null = null

  for (const line of lines) {
    if (open === null) {
      const opening = openingFence(line.text)
      if (opening === null || opening.kind !== 'fence') continue
      open = { character: opening.character, length: opening.length, from: line.start }
      continue
    }

    const close = FENCE_CLOSE.exec(line.text)
    if (close && close[1]![0] === open.character && close[1]!.length >= open.length) {
      ranges.push({ from: open.from, to: textEnd(line) })
      open = null
    }
  }

  // An unclosed fence runs to the end of the file, exactly as it does for
  // headings: everything after it is code.
  if (open !== null) ranges.push({ from: open.from, to: source.length })

  return ranges
}

/**
 * The structural headings in source order, with the offsets an editor needs
 * to decorate and fold them. It shares the parser with `parse`, so a line that
 * is body text there is body text here too.
 */
export function outlineHeadings(source: string): OutlineHeading[] {
  const lines = splitLines(source)
  const headings = structuralHeadings(lines, frontMatterEnd(lines))

  const outline = headings.map((entry) => {
    const line = lines[entry.index]!
    return {
      level: entry.heading.level,
      state: entry.heading.state,
      title: entry.heading.title,
      from: line.start,
      lineEnd: textEnd(line),
      hashEnd: line.start + entry.heading.format.indent.length + entry.heading.level,
      stateFrom: entry.heading.stateFrom === null ? null : line.start + entry.heading.stateFrom,
      stateTo: entry.heading.stateTo === null ? null : line.start + entry.heading.stateTo,
      titleFrom: line.start + entry.heading.titleFrom,
      foldFrom: null as number | null,
      foldTo: textEnd(line)
    }
  })
  // The text end of the line immediately before `lineIndex`, so the break that
  // starts the next heading is not part of the fold. The caller only passes a
  // closing heading's index, which is never 0.
  const textEndBefore = (lineIndex: number): number => textEnd(lines[lineIndex - 1]!)

  // The nearest same-or-higher heading after this one closes its subtree.
  const open: number[] = []
  outline.forEach((heading, index) => {
    while (open.length > 0 && outline[open[open.length - 1]!]!.level >= heading.level) {
      outline[open.pop()!]!.foldTo = textEndBefore(headings[index]!.index)
    }
    open.push(index)
  })

  // Headings still open when the document ends run to the last line of text.
  for (const index of open) outline[index]!.foldTo = textEndBefore(lines.length)

  outline.forEach((heading, index) => {
    // An empty newline is not a subtree: fold only when something is hidden.
    if (heading.foldTo > heading.lineEnd) heading.foldFrom = heading.lineEnd
  })

  return outline
}

/** One buffer line's owning outline depth, for the editor's visual indent. */
export interface OutlineLine {
  /** Offset of the line's first character. */
  from: number
  /** 0 for preamble (or front matter), otherwise the owning Node's level. */
  depth: number
}

/**
 * The outline depth that owns every line, in line order. A heading line owns
 * itself at its own level; the lines beneath it — body, Properties, fenced code
 * and blank lines — belong to that same Node until the next heading takes over.
 * Lines before the first heading are depth 0, so preamble text keeps the base
 * left margin. This is presentation data only: the source is never rewritten.
 *
 * Pass the outline already parsed for this source so an editor does not parse
 * the document twice for one edit.
 */
export function outlineLineDepths(
  source: string,
  headings: readonly OutlineHeading[] = outlineHeadings(source)
): OutlineLine[] {
  const depthByFrom = new Map(headings.map((heading) => [heading.from, heading.level]))

  let depth = 0
  return splitLines(source).map((line) => {
    depth = depthByFrom.get(line.start) ?? depth
    return { from: line.start, depth }
  })
}

/** The heading whose line contains `offset`, or null when `offset` is elsewhere. */
export function headingAtOffset(
  headings: readonly OutlineHeading[],
  offset: number
): OutlineHeading | null {
  return (
    headings.find((heading) => offset >= heading.from && offset <= heading.lineEnd) ?? null
  )
}

function serialiseNode(node: Node): string {
  const hashes = '#'.repeat(node.level)
  const state = node.state === null ? '' : node.state + node.format.stateSeparator
  const heading =
    node.format.indent +
    hashes +
    node.format.separator +
    state +
    node.title +
    node.format.trailing +
    node.format.closing +
    node.format.ending
  const properties = node.properties
    .map(
      (property) =>
        `${property.indent}${property.key}::${property.separator}${property.value}${property.ending}`
    )
    .join('')
  const children = node.children.map(serialiseNode).join('')

  return heading + properties + node.body + children
}

/** Turn a tree of Nodes back into the file it came from. */
export function serialise(document: MarkdownDocument): string {
  return document.preamble + document.nodes.map(serialiseNode).join('')
}

function collectIds(nodes: readonly Node[], path: string, into: Map<string, IdOccurrence[]>): void {
  for (const node of nodes) {
    for (const property of node.properties) {
      if (property.key !== 'id') continue
      const id = property.value.trim()
      if (id === '') continue

      const occurrences = into.get(id) ?? []
      occurrences.push({ path, level: node.level, title: node.title })
      into.set(id, occurrences)
    }

    collectIds(node.children, path, into)
  }
}

/**
 * Report every `id` that appears on more than one Node across a workspace.
 * Duplicate ids are never merged or silently accepted.
 */
export function findDuplicateIds(documents: readonly DocumentSource[]): DuplicateId[] {
  const byId = new Map<string, IdOccurrence[]>()

  for (const { path, document } of documents) {
    collectIds(document.nodes, path, byId)
  }

  return [...byId.entries()]
    .filter(([, occurrences]) => occurrences.length > 1)
    .map(([id, occurrences]) => ({ id, occurrences }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
}
