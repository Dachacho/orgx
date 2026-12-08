/**
 * Pure State and deadline edits over the Markdown buffer.
 *
 * Both commands stay inside the heading line and the property lines directly
 * beneath it, so the body, the children and every line the command did not have
 * to touch survive byte for byte.
 */

import { outlineHeadings, type OutlineHeading } from '../../shared/markdown'
import {
  defaultEnding,
  endingAt,
  propertyLine,
  readPropertyBlock,
  removeProperty,
  setProperty,
  stateToggleEdits,
  todoInsertion,
  type PropertyLine
} from '../../shared/properties'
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

function edit(changes: readonly StructuralEdit[]): TaskResult {
  return { kind: 'edit', changes }
}

/** The deadline line belonging to a heading, if it has one. */
export function readNodeDeadline(source: string, heading: OutlineHeading): PropertyLine | null {
  return propertyLine(source, heading, 'deadline')
}

/** The explicit close line belonging to a heading, if it has one. */
export function readNodeClosed(source: string, heading: OutlineHeading): PropertyLine | null {
  return propertyLine(source, heading, 'closed')
}

function headingAt(source: string, position: number): OutlineHeading | null {
  const headings = outlineHeadings(source)
  const index = nodeIndexAt(headings, position)
  return index === -1 ? null : (headings[index] ?? null)
}

/**
 * Toggle the State of the Task under the caret as one step:
 * `none → TODO` on a plain heading, then `TODO ↔ DONE`. A `DONE` Task never
 * drops back to none; removing the keyword remains ordinary text editing.
 * Only the keyword (or its insertion point) changes, so a DONE Task keeps its
 * deadline and every other property.
 */
export function toggleState(source: string, position: number): TaskResult {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const changes = stateToggleEdits(source, heading)
  return changes === null ? null : edit(changes)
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

  if (isoDate === null) {
    const removal = removeProperty(source, heading, 'deadline')
    if (removal === null) return { kind: 'noop', message: 'There is no deadline to clear.' }
    return edit([removal])
  }

  const changes: StructuralEdit[] = []
  // Adding or updating a deadline on a plain heading promotes it to TODO in
  // the same undo step; a DONE Task keeps its State.
  if (heading.state === null) changes.push(todoInsertion(heading))
  changes.push(...setProperty(source, heading, 'deadline', isoDate))

  if (changes.length === 0) return { kind: 'noop', message: '' }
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
 * `deadline::` or `closed::` line: remove an empty body line (or stop before
 * merging text into the property) and place the caret cleanly at the end of
 * the heading.
 */
export function backspacePastProperties(source: string, position: number): BodyEntry | null {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const block = readPropertyBlock(source, heading)
  const last = block.properties[block.properties.length - 1]
  if (last === undefined || position !== block.end || last.ending === '') return null
  const collapsibleClosed = last.key === 'closed' && heading.state === 'DONE'
  if (last.key !== 'deadline' && !collapsibleClosed) return null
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
