/**
 * Quick capture (`⌘N`): one line becomes one Node at the end of today's
 * Daily Document.
 *
 * The parse and the append are pure so the whole promise — "the date phrase
 * leaves the heading and becomes a `deadline::` property" — can be exercised
 * without a DOM, a clock or a file.
 */

import { formatCalendarDayLabel, parseDeadlineInput } from './dates'
import type { OverlayConfig } from './overlay'

export interface CaptureParse {
  /** The heading text with the date phrase removed. */
  heading: string
  /** The canonical day, or null when the line carried no usable date. */
  deadline: string | null
  /** The live badge text, e.g. `Dec 11`, or null when there is no date. */
  badge: string | null
}

const MONTH_WORDS =
  'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec'

const WEEKDAY_WORDS =
  'sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat'

/**
 * The phrases the deadline parser already understands, matched as whole words
 * inside a longer capture line. A match that the parser rejects (`dec 99`,
 * `2026-02-30`) is not extracted; it stays literal text with no badge.
 */
const DATE_PHRASES: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/,
  new RegExp(`\\b(?:${MONTH_WORDS})\\.?[ \\t]+\\d{1,2}(?:st|nd|rd|th)?\\b`),
  /\btomorrow\b/,
  new RegExp(`\\bnext[ \\t]+(?:${WEEKDAY_WORDS})\\b`)
]

interface DatePhrase {
  index: number
  text: string
  iso: string
}

/** Every parseable date phrase in the line, leftmost first. */
function datePhrases(text: string, now: Date): DatePhrase[] {
  const found: DatePhrase[] = []

  for (const source of DATE_PHRASES) {
    const pattern = new RegExp(source.source, 'gi')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text)) !== null) {
      const iso = parseDeadlineInput(match[0], now)
      if (iso !== null) found.push({ index: match.index, text: match[0], iso })
    }
  }

  return found.sort((left, right) => left.index - right.index)
}

/**
 * Read a capture line. Returns null when nothing would be written: blank
 * whitespace, or a line that is only a date and so has no heading left.
 */
export function parseCapture(line: string, now: Date = new Date()): CaptureParse | null {
  const text = line.replace(/\s+/g, ' ').trim()
  if (text === '') return null

  const phrase = datePhrases(text, now)[0]
  if (phrase === undefined) return { heading: text, deadline: null, badge: null }

  const heading = `${text.slice(0, phrase.index)} ${text.slice(phrase.index + phrase.text.length)}`
    .replace(/[ \t]+/g, ' ')
    .trim()
  if (heading === '') return null

  return {
    heading,
    deadline: phrase.iso,
    badge: formatCalendarDayLabel(phrase.iso, now)
  }
}

/**
 * Append the captured Node to a Daily Document's text. The existing bytes are
 * the prefix, untouched; only the separator and the new Node are added. One
 * blank line separates Nodes, which is the same shape a person writes by hand.
 */
export function appendCaptureNode(
  documentText: string,
  line: string,
  now: Date = new Date()
): string | null {
  const parsed = parseCapture(line, now)
  if (parsed === null) return null

  const eol = documentText.includes('\r\n') ? '\r\n' : '\n'
  const deadline = parsed.deadline === null ? '' : `${eol}deadline:: ${parsed.deadline}`
  const node = `# ${parsed.heading}${deadline}${eol}`

  if (documentText === '') return node

  const separator = documentText.endsWith(`${eol}${eol}`)
    ? ''
    : documentText.endsWith('\n')
      ? eol
      : `${eol}${eol}`
  return `${documentText}${separator}${node}`
}

export interface CaptureActions {
  /**
   * Write the line to today's Daily Document. Resolves false when nothing was
   * written, so the overlay stays open with the typed words intact.
   */
  submit: (line: string) => Promise<boolean>
}

/** The `⌘N` overlay: one input line, a live date badge, and nothing else. */
export function createCaptureConfig(actions: CaptureActions): OverlayConfig {
  return {
    label: 'Quick capture',
    placeholder: 'Capture to today…',
    revealZone: 'capture',
    badge: (query) => parseCapture(query)?.badge ?? null,
    submit: actions.submit
  }
}
