/**
 * The `key:: value` lines directly under a heading.
 *
 * Reading and editing a property block is shared by every writer — deadlines in
 * the editor, closing a Task from the Agenda — so the byte-preserving rules
 * (the run stops at the first non-property line, terminators survive, an
 * insertion joins the block) live in one place.
 */

import type { OutlineHeading } from './markdown'

/** One parsed property line and the source offsets around it. */
export interface PropertyLine {
  key: string
  /** Offset of the line's first character. */
  from: number
  /** Offset where the value starts, after `key::` and its spacing. */
  valueFrom: number
  /** Offset just before the line's terminator. */
  textEnd: number
  /** Offset just after the line's terminator. */
  lineEnd: number
  ending: string
}

export interface PropertyBlock {
  properties: readonly PropertyLine[]
  /** Offset where the property lines start, just after the heading's newline. */
  start: number
  /** Offset after the last property line's terminator. */
  end: number
}

/** One replacement of a range in the old buffer. Positions are in the old buffer. */
export interface TextEdit {
  from: number
  to: number
  insert: string
}

const PROPERTY = /^( {0,3})([^:\s]+)::([ \t]*)(.*)$/

/** The terminator starting at `index`, or the empty string at end of file. */
export function endingAt(source: string, index: number): string {
  if (source.startsWith('\r\n', index)) return '\r\n'
  if (source.startsWith('\n', index)) return '\n'
  if (source.startsWith('\r', index)) return '\r'
  return ''
}

/** The terminator a new line should use in this buffer. */
export function defaultEnding(source: string): string {
  if (source.includes('\r\n')) return '\r\n'
  if (source.includes('\r')) return '\r'
  return '\n'
}

/** The heading line's own terminator, or the empty string at end of file. */
function headingEnding(source: string, heading: OutlineHeading): string {
  return endingAt(source, heading.lineEnd)
}

/**
 * The property lines directly under a heading. The run stops at the first line
 * that is not a property, so body text is never mistaken for metadata.
 */
export function readPropertyBlock(source: string, heading: OutlineHeading): PropertyBlock {
  const headingNewline = headingEnding(source, heading)
  const start = heading.lineEnd + headingNewline.length
  const properties: PropertyLine[] = []
  let cursor = start

  while (cursor < source.length) {
    let textEnd = cursor
    while (textEnd < source.length && source[textEnd] !== '\n' && source[textEnd] !== '\r') {
      textEnd += 1
    }

    const text = source.slice(cursor, textEnd)
    const match = PROPERTY.exec(text)
    if (!match) break

    const separator = match[3]!
    const ending = endingAt(source, textEnd)
    properties.push({
      key: match[2]!,
      from: cursor,
      valueFrom: cursor + match[1]!.length + match[2]!.length + 2 + separator.length,
      textEnd,
      lineEnd: textEnd + ending.length,
      ending
    })
    cursor = textEnd + ending.length
  }

  return { properties, start, end: cursor }
}

/** The property line on a Node, or null when it does not carry that key. */
export function propertyLine(
  source: string,
  heading: OutlineHeading,
  key: string
): PropertyLine | null {
  return readPropertyBlock(source, heading).properties.find((line) => line.key === key) ?? null
}

/** A new property line at the end of the block (or directly under the heading). */
export function propertyInsertion(
  source: string,
  heading: OutlineHeading,
  block: PropertyBlock,
  text: string
): TextEdit {
  const headingNewline = headingEnding(source, heading)
  const last = block.properties[block.properties.length - 1]
  const ending = last?.ending || headingNewline

  if (block.properties.length === 0 && headingNewline === '') {
    return { from: heading.lineEnd, to: heading.lineEnd, insert: `${defaultEnding(source)}${text}` }
  }

  if (block.end === source.length) {
    const fileEnding = last?.ending ?? headingNewline
    if (fileEnding === '') {
      return { from: block.end, to: block.end, insert: `${defaultEnding(source)}${text}` }
    }
    // Keep a file that ended with a newline ending with one.
    return { from: block.end, to: block.end, insert: `${text}${fileEnding}` }
  }

  return { from: block.end, to: block.end, insert: `${text}${ending || defaultEnding(source)}` }
}

/**
 * Write `key:: value` on a Node: update the existing line's value in place or
 * join a new line to the property block. Returns the edits that do it.
 */
export function setProperty(
  source: string,
  heading: OutlineHeading,
  key: string,
  value: string
): TextEdit[] {
  const block = readPropertyBlock(source, heading)
  const existing = block.properties.find((line) => line.key === key)

  if (existing !== undefined) {
    if (source.slice(existing.valueFrom, existing.textEnd) === value) return []
    return [{ from: existing.valueFrom, to: existing.textEnd, insert: value }]
  }

  return [propertyInsertion(source, heading, block, `${key}:: ${value}`)]
}

/** Remove the first property line with this key, terminator included. */
export function removeProperty(
  source: string,
  heading: OutlineHeading,
  key: string
): TextEdit | null {
  const line = propertyLine(source, heading, key)
  if (line === null) return null
  return { from: line.from, to: line.lineEnd, insert: '' }
}

/** Apply non-overlapping edits to a buffer. */
export function applyTextEdits(source: string, edits: readonly TextEdit[]): string {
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

/** Insert `TODO` on a stateless heading, preserving existing spacing around `#`. */
export function todoInsertion(heading: OutlineHeading): TextEdit {
  const needsLeadingSpace = heading.titleFrom === heading.hashEnd
  const needsTrailingSpace = heading.titleFrom < heading.lineEnd || !needsLeadingSpace
  const insert = `${needsLeadingSpace ? ' ' : ''}TODO${needsTrailingSpace ? ' ' : ''}`
  return { from: heading.titleFrom, to: heading.titleFrom, insert }
}

/**
 * Edits that advance a Node's State (`null → TODO`, `TODO ↔ DONE`) and drop
 * any `closed::` property in the same atomic step.
 */
export function stateToggleEdits(source: string, heading: OutlineHeading): TextEdit[] | null {
  const edits: TextEdit[] = []

  if (heading.state === null) {
    edits.push(todoInsertion(heading))
  } else {
    if (heading.stateFrom === null || heading.stateTo === null) return null
    const next = heading.state === 'TODO' ? 'DONE' : 'TODO'
    edits.push({ from: heading.stateFrom, to: heading.stateTo, insert: next })
  }

  // Reopening a closed Task, or marking a stale closed Task DONE again, drops
  // `closed::` in the same step so it lands cleanly in Open or Done.
  const closed = removeProperty(source, heading, 'closed')
  if (closed !== null) edits.push(closed)

  return edits
}
