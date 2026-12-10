/**
 * Smart list continuation for the raw Markdown buffer.
 *
 * Pressing Enter inside a `- `, `* ` or `N. ` item starts the next item with
 * the same marker (incrementing an ordered one). Pressing Enter on a marker
 * with no content clears the marker instead, so leaving a list is one
 * keystroke. Nothing here writes a new syntax: the buffer stays plain
 * Markdown and the edit is a single transaction.
 */

import { isInsideFencedCode } from './links'
import { defaultEnding } from './properties'

/** One replacement that continues or clears a list item. */
export interface ListContinuationEdit {
  from: number
  to: number
  insert: string
  /** The caret offset in the edited buffer. */
  selection: number
}

interface SourceLine {
  from: number
  /** Offset just after the line's text, before its terminator. */
  textEnd: number
  text: string
}

const LIST_ITEM = /^([ \t]*)([-*]|\d+\.)([ \t]+)(.*)$/

function lineAt(source: string, position: number): SourceLine | null {
  if (position < 0 || position > source.length) return null

  let from = position
  while (from > 0 && source[from - 1] !== '\n' && source[from - 1] !== '\r') from -= 1

  let textEnd = position
  while (textEnd < source.length && source[textEnd] !== '\n' && source[textEnd] !== '\r') {
    textEnd += 1
  }

  return { from, textEnd, text: source.slice(from, textEnd) }
}

function nextPrefix(marker: string, whitespace: string): string {
  if (marker.endsWith('.')) {
    const number = Number(marker.slice(0, -1))
    return `${number + 1}.${whitespace}`
  }
  return marker + whitespace
}

/**
 * The edit that continues (or clears) the list item at `position`, or null when
 * the caret is not in a list item that this command owns.
 */
export function continueList(source: string, position: number): ListContinuationEdit | null {
  const line = lineAt(source, position)
  if (line === null) return null

  const match = LIST_ITEM.exec(line.text)
  if (match === null) return null

  const indent = match[1] ?? ''
  const marker = match[2] ?? ''
  const whitespace = match[3] ?? ''
  const content = match[4] ?? ''
  const prefixEnd = line.from + indent.length + marker.length + whitespace.length

  // The caret has to sit after the marker; Enter inside `-| item` stays an
  // ordinary line break so the marker can still be edited.
  if (position < prefixEnd) return null

  // A marker inside a fenced code block is example text, never a live list.
  if (isInsideFencedCode(source, line.from + indent.length)) return null

  if (content.trim() === '') {
    return {
      from: line.from,
      to: line.textEnd,
      insert: '',
      selection: line.from
    }
  }

  const newline = defaultEnding(source)
  const prefix = `${indent}${nextPrefix(marker, whitespace)}`
  return {
    from: position,
    to: position,
    insert: newline + prefix,
    selection: position + newline.length + prefix.length
  }
}
