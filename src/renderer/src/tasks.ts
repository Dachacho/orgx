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

/** True when the editor hides this property line while the caret is elsewhere. */
function collapsedProperty(
  source: string,
  heading: OutlineHeading,
  line: PropertyLine
): boolean {
  const collapsedClosed = line.key === 'closed' && heading.state === 'DONE'
  if (line.key !== 'deadline' && !collapsedClosed) return false
  return parseDeadlineDate(source.slice(line.valueFrom, line.textEnd).trim()) !== null
}

/** The property line whose terminator ends exactly at `position`, if any. */
function propertyEndingAt(
  block: ReturnType<typeof readPropertyBlock>,
  position: number
): PropertyLine | null {
  return block.properties.find((line) => line.lineEnd === position && line.ending !== '') ?? null
}

/** The property line that starts on the line directly below `position`, if any. */
function propertyBelow(
  source: string,
  block: ReturnType<typeof readPropertyBlock>,
  position: number
): PropertyLine | null {
  const ending = endingAt(source, position)
  if (ending === '') return null
  const lineStart = position + ending.length
  return block.properties.find((line) => line.from === lineStart) ?? null
}

/**
 * Delete at the end of the line directly above a hidden parseable `deadline::`
 * or `closed::` line: step over the collapsed block instead of letting the
 * atomic range expand the deletion across it. Returns null everywhere else so
 * ordinary forward deletion still runs.
 */
export function deletePastProperties(source: string, position: number): BodyEntry | null {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const block = readPropertyBlock(source, heading)
  const first = propertyBelow(source, block, position)
  if (first === null || !collapsedProperty(source, heading, first)) return null

  const firstIndex = block.properties.indexOf(first)
  let last = first
  for (let index = firstIndex + 1; index < block.properties.length; index += 1) {
    const next = block.properties[index]!
    if (!collapsedProperty(source, heading, next)) break
    last = next
  }

  // A collapsed run that ends the file has no line to step onto. `last.lineEnd`
  // would be `last.textEnd`, which reads as "caret on the hidden line" and
  // reveals the raw property, so stay put instead.
  if (last.ending === '') return { changes: [], selection: position }

  return { changes: [], selection: last.lineEnd }
}

/**
 * Where the caret lands when stepping back over the hidden property run that
 * ends just above the caret: the end of the last visible property before the
 * run, or the heading end when the run starts the block.
 */
function runStart(
  source: string,
  heading: OutlineHeading,
  block: ReturnType<typeof readPropertyBlock>,
  above: PropertyLine
): number {
  let index = block.properties.indexOf(above)
  while (index > 0) {
    const previous = block.properties[index - 1]!
    if (!collapsedProperty(source, heading, previous)) return previous.textEnd
    index -= 1
  }
  return heading.lineEnd
}

/**
 * Backspace at column 0 of a line directly after a hidden parseable
 * `deadline::` or `closed::` line: remove an empty line (or stop before
 * merging text into the property) and place the caret cleanly above the whole
 * collapsed run — at the end of the last visible property, or at the heading
 * end when there is none. Works for any following line, not only the one after
 * the whole property block.
 */
export function backspacePastProperties(source: string, position: number): BodyEntry | null {
  const heading = headingAt(source, position)
  if (heading === null) return null

  const block = readPropertyBlock(source, heading)
  const above = propertyEndingAt(block, position)
  if (above === null || !collapsedProperty(source, heading, above)) return null

  let textEnd = position
  while (textEnd < source.length && source[textEnd] !== '\n' && source[textEnd] !== '\r') {
    textEnd += 1
  }
  const ending = endingAt(source, textEnd)
  // Never leave the caret on the hidden line itself; step to the last visible
  // line before the whole collapsed run.
  const selection = runStart(source, heading, block, above)

  if (textEnd === position) {
    // Empty line at EOF: drop the trailing newline after the hidden property.
    if (ending === '') {
      return {
        changes: [{ from: above.textEnd, to: position, insert: '' }],
        selection
      }
    }
    // Empty line followed by more content: drop just this empty line.
    return {
      changes: [{ from: position, to: position + ending.length, insert: '' }],
      selection
    }
  }

  // Non-empty line (body or another property): never merge it into the hidden
  // `deadline::`/`closed::` line.
  return { changes: [], selection }
}
