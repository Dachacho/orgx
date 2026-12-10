import { outlineHeadings, type OutlineHeading } from '../../shared/markdown'
import { applyTextEdits, type TextEdit } from '../../shared/properties'

/** One replacement of a range in the old buffer. Positions are in the old buffer. */
export type StructuralEdit = TextEdit

export type StructuralResult =
  | {
      kind: 'edit'
      changes: readonly StructuralEdit[]
      /** Where the caret lands in the edited buffer. */
      selection: number
      /** New Node index for each old Node index. */
      nodeOrder: readonly number[]
    }
  | { kind: 'noop'; message: string }
  | null

interface Outline {
  source: string
  headings: readonly OutlineHeading[]
  /** Offset where each heading starts, then the end of the document. */
  starts: readonly number[]
  /** Index one past the last heading in each Node's subtree. */
  subtreeEnd: readonly number[]
}

interface Segments {
  /** Offset where a Node's segment starts. */
  start(index: number): number
  /** A Node's own bytes: its heading line, properties and body, not its children. */
  text(index: number): string
  /** Consecutive Node segments, for moving a run of them as one block. */
  join(from: number, to: number): string
}

function readOutline(source: string): Outline {
  const headings = outlineHeadings(source)
  const starts = [...headings.map((heading) => heading.from), source.length]

  const subtreeEnd = headings.map((heading, index) => {
    let end = index + 1
    while (end < headings.length && headings[end]!.level > heading.level) end += 1
    return end
  })

  return { source, headings, starts, subtreeEnd }
}

/**
 * The index of the Node whose heading line contains the caret, or -1 for text
 * before the first heading. Nodes are the outline's headings in source order.
 */
export function nodeIndexAt(headings: readonly OutlineHeading[], position: number): number {
  let found = -1
  for (let index = 0; index < headings.length; index += 1) {
    if (headings[index]!.from > position) break
    found = index
  }
  return found
}

/** The line terminator of a heading's line, or the buffer's default. */
function lineEndingOf(outline: Outline, index: number): string {
  const heading = outline.headings[index]!
  const rest = outline.source.slice(heading.lineEnd)
  if (rest.startsWith('\r\n')) return '\r\n'
  if (rest.startsWith('\r')) return '\r'
  if (rest.startsWith('\n')) return '\n'

  if (outline.source.includes('\r\n')) return '\r\n'
  if (outline.source.includes('\r')) return '\r'
  return '\n'
}

/** The previous Node of the same level under the same parent, or -1. */
function previousSibling(outline: Outline, index: number): number {
  const level = outline.headings[index]!.level

  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const candidate = outline.headings[cursor]!.level
    if (candidate < level) return -1
    if (candidate === level) return cursor
  }

  return -1
}

/** The next Node of the same level under the same parent, or -1. */
function nextSibling(outline: Outline, index: number): number {
  const level = outline.headings[index]!.level
  const next = outline.subtreeEnd[index]!

  if (next >= outline.headings.length) return -1
  return outline.headings[next]!.level === level ? next : -1
}

/** The nearest ancestor, or -1 for a top-level Node. */
function parentOf(outline: Outline, index: number): number {
  const level = outline.headings[index]!.level

  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (outline.headings[cursor]!.level < level) return cursor
  }

  return -1
}

function deepestLevel(outline: Outline, index: number): number {
  let deepest = 0
  for (let cursor = index; cursor < outline.subtreeEnd[index]!; cursor += 1) {
    deepest = Math.max(deepest, outline.headings[cursor]!.level)
  }
  return deepest
}

function mapThroughInserts(position: number, inserts: readonly StructuralEdit[]): number {
  let mapped = position
  for (const insert of inserts) {
    if (insert.from <= position) mapped += insert.insert.length
  }
  return mapped
}

function identityOrder(count: number): number[] {
  return Array.from({ length: count }, (_value, index) => index)
}

/** Invert "new order of old indices" into "new index for each old index". */
function invertOrder(order: readonly number[]): number[] {
  const inverted: number[] = []
  order.forEach((oldIndex, newIndex) => {
    inverted[oldIndex] = newIndex
  })
  return inverted
}

/**
 * The Node order after swapping two adjacent heading blocks. `first` is the
 * block that starts earlier in the buffer, so its new position is after the
 * second block's.
 */
function swappedOrder(
  count: number,
  first: { from: number; to: number },
  second: { from: number; to: number }
): number[] {
  const order: number[] = []
  for (let cursor = 0; cursor < first.from; cursor += 1) order.push(cursor)
  for (let cursor = second.from; cursor < second.to; cursor += 1) order.push(cursor)
  for (let cursor = first.from; cursor < first.to; cursor += 1) order.push(cursor)
  for (let cursor = second.to; cursor < count; cursor += 1) order.push(cursor)
  return order
}

function startsFor(
  order: readonly number[],
  textOf: (index: number) => string,
  preamble: number
): number[] {
  const starts: number[] = []
  let cursor = preamble
  for (const oldIndex of order) {
    starts[oldIndex] = cursor
    cursor += textOf(oldIndex).length
  }
  return starts
}

function endsWithLineBreak(text: string): boolean {
  return text.endsWith('\n') || text.endsWith('\r')
}

function readSegments(outline: Outline): Segments {
  const start = (index: number): number => outline.starts[index]!
  const text = (index: number): string => outline.source.slice(start(index), start(index + 1))

  return {
    start,
    text,
    join(from, to) {
      let result = ''
      for (let cursor = from; cursor < to; cursor += 1) result += text(cursor)
      return result
    }
  }
}

/** Apply the edits to a buffer. The edits must not overlap. */
export function applyEdits(source: string, edits: readonly StructuralEdit[]): string {
  return applyTextEdits(source, edits)
}

/**
 * Alt+Enter: a same-level sibling beneath the whole Node. The body is left
 * intact, so this is a structural move even when the caret is mid-sentence.
 */
export function newSibling(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) return null

  const heading = outline.headings[index]!
  const insertAt = outline.starts[outline.subtreeEnd[index]!]!
  const indent = source.slice(heading.from, heading.hashEnd - heading.level)
  const headingText = `${indent}${'#'.repeat(heading.level)} `
  const ending = lineEndingOf(outline, index)
  const needsLeadingBreak = insertAt === source.length && !endsWithLineBreak(source)
  const insert = needsLeadingBreak
    ? ending + headingText
    : headingText + (insertAt < source.length ? ending : '')

  const changes = [{ from: insertAt, to: insertAt, insert }]
  const selection = insertAt + (needsLeadingBreak ? ending.length : 0) + headingText.length

  const nodeOrder = outline.headings.map((_heading, oldIndex) =>
    oldIndex >= outline.subtreeEnd[index]! ? oldIndex + 1 : oldIndex
  )

  return { kind: 'edit', changes, selection, nodeOrder }
}

/**
 * Tab: the Node becomes the last child of its previous sibling. Every heading
 * in the subtree gains a level, so the hierarchy below it is preserved.
 */
export function demoteNode(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) return null

  if (previousSibling(outline, index) === -1) {
    return { kind: 'noop', message: 'Already first among its siblings — nothing to nest under.' }
  }

  if (deepestLevel(outline, index) >= 6) {
    return { kind: 'noop', message: 'A Node cannot nest deeper than six levels.' }
  }

  const changes: StructuralEdit[] = []
  for (let cursor = index; cursor < outline.subtreeEnd[index]!; cursor += 1) {
    const hashEnd = outline.headings[cursor]!.hashEnd
    changes.push({ from: hashEnd, to: hashEnd, insert: '#' })
  }

  return {
    kind: 'edit',
    changes,
    selection: mapThroughInserts(position, changes),
    nodeOrder: identityOrder(outline.headings.length)
  }
}

/**
 * Alt+↑: swap the Node's whole subtree with its previous sibling's subtree.
 * The move stays inside the current parent scope, so heading levels never
 * change. A last line without a terminator gets one first, so two headings can
 * never end up glued onto the same line.
 */
export function moveNodeUp(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) {
    return { kind: 'noop', message: 'Put the caret under a heading to move a Node.' }
  }

  const previous = previousSibling(outline, index)
  if (previous === -1) {
    return { kind: 'noop', message: 'Already first among its siblings — nothing to move it above.' }
  }

  const segments = readSegments(outline)
  const end = outline.subtreeEnd[index]!
  const previousText = segments.join(previous, index)
  const currentText = segments.join(index, end)
  const insert =
    currentText +
    (endsWithLineBreak(currentText) ? '' : lineEndingOf(outline, index)) +
    previousText

  const changes = [{ from: segments.start(previous), to: segments.start(end), insert }]
  const order = swappedOrder(
    outline.headings.length,
    { from: previous, to: index },
    { from: index, to: end }
  )

  return {
    kind: 'edit',
    changes,
    selection: segments.start(previous) + (position - segments.start(index)),
    nodeOrder: invertOrder(order)
  }
}

/**
 * Alt+↓: swap the Node's whole subtree with its next sibling's subtree. The
 * caret keeps its offset inside the Node, and a trailing node without a final
 * newline is joined cleanly rather than glued to the next heading.
 */
export function moveNodeDown(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) {
    return { kind: 'noop', message: 'Put the caret under a heading to move a Node.' }
  }

  const next = nextSibling(outline, index)
  if (next === -1) {
    return { kind: 'noop', message: 'Already last among its siblings — nothing to move it below.' }
  }

  const segments = readSegments(outline)
  const end = outline.subtreeEnd[index]!
  const nextEnd = outline.subtreeEnd[next]!
  const currentText = segments.join(index, end)
  const nextText = segments.join(next, nextEnd)
  const gap = endsWithLineBreak(nextText) ? '' : lineEndingOf(outline, next)
  const insert = nextText + gap + currentText
  const newStart = segments.start(index) + nextText.length + gap.length

  const changes = [{ from: segments.start(index), to: segments.start(nextEnd), insert }]
  const order = swappedOrder(
    outline.headings.length,
    { from: index, to: end },
    { from: next, to: nextEnd }
  )

  return {
    kind: 'edit',
    changes,
    selection: newStart + (position - segments.start(index)),
    nodeOrder: invertOrder(order)
  }
}

/**
 * Shift+Tab: the Node becomes a sibling of its parent, after the parent's
 * whole subtree so the siblings it used to sit among stay with the parent.
 * Every heading in the subtree loses a level.
 */
export function promoteNode(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) return null

  const parent = parentOf(outline, index)
  if (parent === -1) {
    return { kind: 'noop', message: 'Already at the top level — nothing to promote out of.' }
  }

  const headings = outline.headings
  const segments = readSegments(outline)
  const parentLevel = headings[parent]!.level
  const removedHashes = headings[index]!.level - parentLevel
  const withoutHashes = (text: string, localHashEnd: number): string =>
    text.slice(0, localHashEnd - removedHashes) + text.slice(localHashEnd)

  const end = outline.subtreeEnd[index]!
  const parentEnd = outline.subtreeEnd[parent]!
  const transformed = new Map<number, string>()
  for (let cursor = index; cursor < end; cursor += 1) {
    transformed.set(
      cursor,
      withoutHashes(segments.text(cursor), headings[cursor]!.hashEnd - segments.start(cursor))
    )
  }

  const order: number[] = []
  for (let cursor = 0; cursor < index; cursor += 1) order.push(cursor)
  for (let cursor = end; cursor < parentEnd; cursor += 1) order.push(cursor)
  for (let cursor = index; cursor < end; cursor += 1) order.push(cursor)
  for (let cursor = parentEnd; cursor < headings.length; cursor += 1) order.push(cursor)

  const changes: StructuralEdit[] = []
  if (end < parentEnd) {
    let replacement = segments.join(end, parentEnd)
    for (let cursor = index; cursor < end; cursor += 1) replacement += transformed.get(cursor)!

    changes.push({ from: segments.start(index), to: segments.start(parentEnd), insert: replacement })
  } else {
    for (let cursor = index; cursor < end; cursor += 1) {
      const hashEnd = headings[cursor]!.hashEnd
      changes.push({ from: hashEnd - removedHashes, to: hashEnd, insert: '' })
    }
  }

  const newStarts = startsFor(
    order,
    (oldIndex) => transformed.get(oldIndex) ?? segments.text(oldIndex),
    segments.start(0)
  )

  let offset = position - segments.start(index)
  const localHashEnd = headings[index]!.hashEnd - segments.start(index)
  const removedFrom = localHashEnd - removedHashes
  if (offset >= localHashEnd) offset -= removedHashes
  else if (offset > removedFrom) offset = removedFrom

  return {
    kind: 'edit',
    changes,
    selection: newStarts[index]! + offset,
    nodeOrder: invertOrder(order)
  }
}

