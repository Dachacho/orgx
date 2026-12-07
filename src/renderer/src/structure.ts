import { outlineHeadings, type OutlineHeading } from '../../shared/markdown'

/** One replacement of a range in the old buffer. Positions are in the old buffer. */
export interface StructuralEdit {
  from: number
  to: number
  insert: string
}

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

  for (let cursor = index + 1; cursor < outline.headings.length; cursor += 1) {
    const candidate = outline.headings[cursor]!.level
    if (candidate < level) return -1
    if (candidate === level) return cursor
  }

  return -1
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
  const sorted = [...edits].sort((left, right) => left.from - right.from || left.to - right.to)
  let result = ''
  let cursor = 0

  for (const edit of sorted) {
    if (edit.from < cursor) throw new Error('overlapping edits')
    result += source.slice(cursor, edit.from) + edit.insert
    cursor = edit.to
  }

  return result + source.slice(cursor)
}

/**
 * Enter in the outline: a same-level sibling beneath the whole Node. A caret
 * inside a body that is not at its end is ordinary editor behaviour, so this
 * returns null and the default newline runs.
 */
export function newSibling(source: string, position: number): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) return null

  const heading = outline.headings[index]!
  if (position > heading.lineEnd) {
    const remainder = source.slice(position, outline.starts[index + 1]!)
    if (remainder.trim() !== '') return null
  }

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

export type MoveDirection = 'up' | 'down'

/**
 * Alt+Up / Alt+Down: reorder the Node among its siblings, subtree included,
 * without changing any level.
 */
export function moveNode(
  source: string,
  position: number,
  direction: MoveDirection
): StructuralResult {
  const outline = readOutline(source)
  const index = nodeIndexAt(outline.headings, position)
  if (index === -1) return null

  const headings = outline.headings
  const segments = readSegments(outline)

  const target = direction === 'up' ? previousSibling(outline, index) : nextSibling(outline, index)
  if (target === -1) {
    return {
      kind: 'noop',
      message:
        direction === 'up'
          ? 'Already first among its siblings.'
          : 'Already last among its siblings.'
    }
  }

  const end = outline.subtreeEnd[index]!
  const targetEnd = outline.subtreeEnd[target]!
  const order: number[] = []

  if (direction === 'up') {
    for (let cursor = 0; cursor < target; cursor += 1) order.push(cursor)
    for (let cursor = index; cursor < end; cursor += 1) order.push(cursor)
    for (let cursor = target; cursor < targetEnd; cursor += 1) order.push(cursor)
    for (let cursor = end; cursor < headings.length; cursor += 1) order.push(cursor)
  } else {
    for (let cursor = 0; cursor < index; cursor += 1) order.push(cursor)
    for (let cursor = target; cursor < targetEnd; cursor += 1) order.push(cursor)
    for (let cursor = index; cursor < end; cursor += 1) order.push(cursor)
    for (let cursor = targetEnd; cursor < headings.length; cursor += 1) order.push(cursor)
  }

  const regionStart = direction === 'up' ? segments.start(target) : segments.start(index)
  const regionEnd = direction === 'up' ? segments.start(end) : segments.start(targetEnd)
  const replacement =
    direction === 'up'
      ? segments.join(index, end) + segments.join(target, targetEnd)
      : segments.join(target, targetEnd) + segments.join(index, end)

  const newStarts = startsFor(order, segments.text, segments.start(0))

  return {
    kind: 'edit',
    changes: [{ from: regionStart, to: regionEnd, insert: replacement }],
    selection: newStarts[index]! + (position - segments.start(index)),
    nodeOrder: invertOrder(order)
  }
}
