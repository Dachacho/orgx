/**
 * Quick capture (`⌘N`): one line becomes one Node at the end of today's
 * Daily Document.
 *
 * The parse and the append are pure so the whole promise — "the date phrase
 * leaves the heading and becomes a `deadline::` property" — can be exercised
 * without a DOM, a clock or a file.
 */

import { findDatePhrases, formatCalendarDayLabel } from './dates'
import type { OverlayBadge, OverlayConfig } from './overlay'

export type CaptureState = 'TODO' | 'DONE' | null

export interface CaptureParse {
  /** The heading text without an explicit State keyword or the date phrase. */
  heading: string
  /** The explicit State, or TODO when a date turned plain text into a Task. */
  state: CaptureState
  /** The canonical day, or null when the line carried no usable date. */
  deadline: string | null
  /** The live date badge text, e.g. `Dec 11`, or null when there is no date. */
  badge: string | null
}

/** An explicit `TODO` / `DONE` at the start of the line, never a lowercase word. */
const EXPLICIT_STATE = /^(TODO|DONE)(?:[ \t]+|$)/

/**
 * Read a capture line. Returns null when nothing would be written: blank
 * whitespace, a bare State keyword, or a line that is only a date and so has no
 * heading left.
 *
 * A parseable date promotes plain text to a TODO Task, matching `⌘D`. An
 * explicit `TODO`/`DONE` is preserved, with or without a date.
 */
export function parseCapture(line: string, now: Date = new Date()): CaptureParse | null {
  const text = line.replace(/\s+/g, ' ').trim()
  if (text === '') return null

  const explicit = EXPLICIT_STATE.exec(text)
  const state: CaptureState = explicit === null ? null : (explicit[1] as 'TODO' | 'DONE')
  const body = explicit === null ? text : text.slice(explicit[0].length).trim()
  if (body === '') return null

  const phrase = findDatePhrases(body, now)[0]
  if (phrase === undefined) {
    return { heading: body, state, deadline: null, badge: null }
  }

  const heading = `${body.slice(0, phrase.index)} ${body.slice(phrase.index + phrase.text.length)}`
    .replace(/[ \t]+/g, ' ')
    .trim()
  if (heading === '') return null

  return {
    heading,
    state: state ?? 'TODO',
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
  const state = parsed.state === null ? '' : `${parsed.state} `
  const deadline = parsed.deadline === null ? '' : `${eol}deadline:: ${parsed.deadline}`
  const node = `# ${state}${parsed.heading}${deadline}${eol}`

  if (documentText === '') return node

  const separator = documentText.endsWith(`${eol}${eol}`)
    ? ''
    : documentText.endsWith('\n')
      ? eol
      : `${eol}${eol}`
  return `${documentText}${separator}${node}`
}

/**
 * The Focus rail's `+ Add task...` line. The rail promises a Task, so plain
 * text becomes `TODO ...`; an explicit `DONE` survives, and a parseable date is
 * left for `appendCaptureNode` to lift into `deadline::`. Returns null when the
 * line would write nothing (blank, a bare State, or a date with no title).
 */
export function taskCaptureLine(line: string, now: Date = new Date()): string | null {
  const text = line.trim()
  if (text === '') return null

  const parsed = parseCapture(text, now)
  if (parsed === null) return null
  return parsed.state === null ? `TODO ${text}` : text
}

export interface CaptureActions {
  /**
   * Write the line to today's Daily Document. Resolves false when nothing was
   * written, so the overlay stays open with the typed words intact.
   */
  submit: (line: string) => Promise<boolean>
  /** The live local clock, so `tomorrow` keeps meaning the new day. */
  now?: () => Date
}

/** The `⌘N` overlay: one input line, live State + date badges, nothing else. */
export function createCaptureConfig(actions: CaptureActions): OverlayConfig {
  return {
    kind: 'submit',
    label: 'Quick capture',
    placeholder: 'Capture to today…',
    revealZone: 'capture',
    badges: (query) => {
      const parsed = parseCapture(query, actions.now?.() ?? new Date())
      if (parsed === null) return []

      const badges: OverlayBadge[] = []
      if (parsed.state !== null) {
        badges.push({ text: parsed.state, kind: 'state', state: parsed.state })
      }
      if (parsed.badge !== null) badges.push({ text: parsed.badge, kind: 'date' })
      return badges
    },
    submit: actions.submit
  }
}
