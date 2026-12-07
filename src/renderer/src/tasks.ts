/**
 * Pure State and deadline edits over the Markdown buffer.
 *
 * Both commands stay inside the heading line and the property lines directly
 * beneath it, so the body, the children and every line the command did not have
 * to touch survive byte for byte.
 */

import { outlineHeadings, type OutlineHeading } from '../../shared/markdown'
import { parseDeadlineDate } from './dates'
import { nodeIndexAt, type StructuralEdit } from './structure'

export type TaskResult =
  | { kind: 'edit'; changes: readonly StructuralEdit[] }
  | { kind: 'noop'; message: string }
  | null

/** A single new line under a heading, and where the caret belongs in it. */
export interface BodyEntry {
  changes: readonly StructuralEdit[]
  /** The caret's offset in the edited buffer, at the head of the new line. */
  selection: number
}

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

interface PropertyBlock {
  properties: readonly PropertyLine[]
  /** Offset where the property lines start, just after the heading's newline. */
  start: number
  /** Offset after the last property line's terminator. */
  end: number
}

const PROPERTY = /^( {0,3})([^:\s]+)::([ \t]*)(.*)$/

function edit(changes: readonly StructuralEdit[]): TaskResult {
  return { kind: 'edit', changes }
}

function endingAt(source: string, index: number): string {
  if (source.startsWith('\r\n', index)) return '\r\n'
  if (source.startsWith('\n', index)) return '\n'
  if (source.startsWith('\r', index)) return '\r'
  return ''
}

function defaultEnding(source: string): string {
  if (source.includes('\r\n')) return '\r\n'
  if (source.includes('\r')) return '\r'
  return '\n'
}

/** The heading line's own terminator, or the empty string at end of file. */
function headingEnding(source: string, heading: OutlineHeading): string {
  return endingAt(source, heading.lineEnd)
}

/**
 * The `key:: value` lines directly under a heading. The run stops at the first
 * line that is not a property, so body text is never mistaken for metadata.
 */
function readPropertyBlock(source: string, heading: OutlineHeading): PropertyBlock {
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

/** The deadline line belonging to a heading, if it has one. */
export function readNodeDeadline(source: string, heading: OutlineHeading): PropertyLine | null {
  return readPropertyBlock(source, heading).properties.find((line) => line.key === 'deadline') ?? null
}

function headingAt(source: string, position: number): OutlineHeading | null {
  const headings = outlineHeadings(source)
  const index = nodeIndexAt(headings, position)
  return index === -1 ? null : (headings[index] ?? null)
}

function todoInsertion(heading: OutlineHeading): StructuralEdit {
  const needsLeadingSpace = heading.titleFrom === heading.hashEnd
  const needsTrailingSpace = heading.titleFrom < heading.lineEnd || !needsLeadingSpace
  const insert = `${needsLeadingSpace ? ' ' : ''}TODO${needsTrailingSpace ? ' ' : ''}`
  return { from: heading.titleFrom, to: heading.titleFrom, insert }
}

/**
 * `none → TODO → DONE → none`. Only the keyword on the heading line changes,
 * so a DONE Task keeps its deadline and every other property.
 */
export function cycleState(source: string, position: number): TaskResult {
  const heading = headingAt(source, position)
  if (heading === null) return null

  if (heading.state === null) {
    return edit([todoInsertion(heading)])
  }

  if (heading.stateFrom === null || heading.stateTo === null) return null

  if (heading.state === 'TODO') {
    return edit([{ from: heading.stateFrom, to: heading.stateTo, insert: 'DONE' }])
  }

  // DONE → none also removes the separator around the keyword so the heading
  // does not keep a stray gap or trailing space.
  const removeFrom =
    heading.titleFrom === heading.lineEnd ? heading.hashEnd : heading.stateFrom
  return edit([{ from: removeFrom, to: heading.titleFrom, insert: '' }])
}

/**
 * Mouse-click toggle on a State badge: `TODO ↔ DONE` (and `none → TODO`), so
 * clicking `DONE` unchecks a Task back to `TODO` instead of removing the badge.
 * Keyboard `⌘↵` keeps the full three-state cycle (`cycleState`).
 */
export function toggleState(source: string, position: number): TaskResult {
  const heading = headingAt(source, position)
  if (heading === null) return null

  if (heading.state === null) {
    return edit([todoInsertion(heading)])
  }

  if (heading.stateFrom === null || heading.stateTo === null) return null

  const next = heading.state === 'TODO' ? 'DONE' : 'TODO'
  return edit([{ from: heading.stateFrom, to: heading.stateTo, insert: next }])
}

function insertion(
  source: string,
  heading: OutlineHeading,
  block: PropertyBlock,
  text: string
): StructuralEdit {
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
 * Set, update or clear `deadline:: YYYY-MM-DD` on the Node holding `position`.
 * A new property joins the end of the existing property block (or sits directly
 * under the heading when there is none); an existing one is updated in place.
 * Passing null removes the line.
 */
export function setDeadline(source: string, position: number, isoDate: string | null): TaskResult {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const block = readPropertyBlock(source, heading)
  const existing = block.properties.find((line) => line.key === 'deadline')

  if (existing !== undefined) {
    if (isoDate === null) {
      return edit([{ from: existing.from, to: existing.lineEnd, insert: '' }])
    }

    if (source.slice(existing.valueFrom, existing.textEnd) === isoDate) {
      return { kind: 'noop', message: '' }
    }

    return edit([{ from: existing.valueFrom, to: existing.textEnd, insert: isoDate }])
  }

  if (isoDate === null) return { kind: 'noop', message: 'There is no deadline to clear.' }

  const changes: StructuralEdit[] = []
  // Adding a deadline to a plain heading turns it into a TODO Task in the same
  // undo step; updating an existing deadline or a DONE Task leaves its State alone.
  if (heading.state === null) changes.push(todoInsertion(heading))
  changes.push(insertion(source, heading, block, `deadline:: ${isoDate}`))
  return edit(changes)
}

/**
 * Enter at the end of a heading that owns property lines: start the body on a
 * fresh line *below* the whole property block, so `deadline::`, `id::` and the
 * rest stay attached to the heading instead of being pushed into the body.
 *
 * Returns null when the caret is not exactly at the end of a heading line, or
 * when the heading has no properties, so the caller can fall through to the
 * ordinary Enter.
 */
export function enterPastProperties(source: string, position: number): BodyEntry | null {
  const heading = headingAt(source, position)
  if (heading === null || position !== heading.lineEnd) return null

  const block = readPropertyBlock(source, heading)
  const last = block.properties[block.properties.length - 1]
  if (last === undefined) return null

  // Mirror the block's own terminator; only a file that ends without one needs
  // the document's default ending.
  const newline = last.ending === '' ? defaultEnding(source) : last.ending
  // With a terminator already in place the insertion point is itself the start
  // of the new line. Without one, the caret has to move past the break just
  // inserted to leave the property line.
  const atLineStart = last.ending !== ''

  return {
    changes: [{ from: block.end, to: block.end, insert: newline }],
    selection: atLineStart ? block.end : block.end + newline.length
  }
}

/**
 * Backspace at column 0 of the line directly after a hidden parseable
 * `deadline::` line: remove an empty body line (or stop before merging text
 * into `deadline::`) and place the caret cleanly at the end of the heading.
 */
export function backspacePastProperties(source: string, position: number): BodyEntry | null {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const block = readPropertyBlock(source, heading)
  const last = block.properties[block.properties.length - 1]
  if (last === undefined || position !== block.end || last.ending === '') return null
  if (last.key !== 'deadline') return null
  if (parseDeadlineDate(source.slice(last.valueFrom, last.textEnd).trim()) === null) return null

  let textEnd = position
  while (textEnd < source.length && source[textEnd] !== '\n' && source[textEnd] !== '\r') {
    textEnd += 1
  }
  const ending = endingAt(source, textEnd)

  if (textEnd === position) {
    // Empty line at EOF: drop the trailing newline after `deadline::`.
    if (ending === '') {
      return {
        changes: [{ from: last.textEnd, to: block.end, insert: '' }],
        selection: heading.lineEnd
      }
    }
    // Empty line followed by more content: drop just this empty line.
    return {
      changes: [{ from: position, to: position + ending.length, insert: '' }],
      selection: heading.lineEnd
    }
  }

  // Non-empty body line: never merge body text onto `deadline:: YYYY-MM-DD`.
  return { changes: [], selection: heading.lineEnd }
}
