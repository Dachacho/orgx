/**
 * The Stream's read-only outline.
 *
 * Earlier Daily Documents render as the same outline the editor shows: dimmed
 * `#` hashes, one inward step per level, heading colors, `TODO`/`DONE` badges,
 * a strike on `DONE` titles, and `deadline::` / `closed::` collapsed into
 * chips. Nothing here touches the DOM or disk, so the derivation is exercised
 * against plain Markdown in the unit suite.
 */

import { parse, type Node } from '../../shared/markdown'
import { formatCalendarDayLabel, formatDeadline, parseDeadlineDate } from './dates'

export type StreamPreviewState = 'TODO' | 'DONE'

/** One collapsed property, drawn inline at the end of a heading. */
export interface StreamPreviewChip {
  kind: 'deadline' | 'closed'
  label: string
  overdue: boolean
}

/** One visual line of a Daily Document preview. */
export interface StreamPreviewLine {
  kind: 'heading' | 'body' | 'blank'
  /** Heading level for a heading, the owning Node's level for body lines. */
  level: number
  /** `TODO` / `DONE` for a Task heading, null otherwise. */
  state: StreamPreviewState | null
  /** The heading title or the body line. Empty for a blank spacer. */
  text: string
  /** The dimmed hash rail (`##`), empty for body lines. */
  hashes: string
  /** A parseable deadline, collapsed onto the heading line. */
  deadline: StreamPreviewChip | null
  /** A parseable `closed::` day, collapsed onto the heading line. */
  closed: StreamPreviewChip | null
  /** A raw `deadline::` line that could not be parsed stays visible. */
  invalid: boolean
}

const LINE_BREAK = /\r\n|\r|\n/

function pushBodyLines(
  into: StreamPreviewLine[],
  raw: string,
  level: number,
  invalid = false
): void {
  const lines = raw.split(LINE_BREAK)
  // A body that ends in its line terminator must not leave a phantom spacer.
  while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim() === '') lines.pop()

  for (const line of lines) {
    const text = line.trimEnd()
    if (text.trim() === '') {
      into.push({
        kind: 'blank',
        level,
        state: null,
        text: '',
        hashes: '',
        deadline: null,
        closed: null,
        invalid: false
      })
      continue
    }

    into.push({
      kind: 'body',
      level,
      state: null,
      text,
      hashes: '',
      deadline: null,
      closed: null,
      invalid
    })
  }
}

function chipsOf(
  node: Node,
  now: Date
): { deadline: StreamPreviewChip | null; closed: StreamPreviewChip | null } {
  let deadline: StreamPreviewChip | null = null
  let closed: StreamPreviewChip | null = null

  for (const property of node.properties) {
    if (property.key === 'deadline') {
      const formatted = formatDeadline(property.value, now)
      if (formatted.iso !== null) {
        deadline = { kind: 'deadline', label: formatted.label, overdue: formatted.overdue }
      }
    } else if (property.key === 'closed') {
      const iso = parseDeadlineDate(property.value)
      const label = iso === null ? null : formatCalendarDayLabel(iso, now)
      if (label !== null) {
        closed = { kind: 'closed', label: `Closed ${label}`, overdue: false }
      }
    }
  }

  return { deadline, closed }
}

function visit(into: StreamPreviewLine[], node: Node, now: Date): void {
  const { deadline, closed } = chipsOf(node, now)

  into.push({
    kind: 'heading',
    level: node.level,
    state: node.state,
    text: node.title,
    hashes: '#'.repeat(node.level),
    deadline,
    closed,
    invalid: false
  })

  // A collapsed property is drawn on the heading; every other property line
  // stays visible in place, and an unparseable deadline keeps its raw text.
  for (const property of node.properties) {
    if (property.key === 'deadline' && deadline !== null) continue
    if (property.key === 'closed' && closed !== null) continue

    const raw = `${property.key}::${property.separator}${property.value}`.trimEnd()
    const invalid = property.key === 'deadline' && deadline === null
    pushBodyLines(into, raw, node.level, invalid)
  }

  pushBodyLines(into, node.body, node.level)
  for (const child of node.children) visit(into, child, now)
}

/** The full styled outline of one Daily Document's body. */
export function streamPreview(source: string, now: Date = new Date()): StreamPreviewLine[] {
  const document = parse(source)
  const lines: StreamPreviewLine[] = []

  pushBodyLines(lines, document.preamble, 0)
  for (const node of document.nodes) visit(lines, node, now)

  // Trailing spacers never carry information.
  while (lines.length > 0 && lines[lines.length - 1]!.kind === 'blank') lines.pop()

  return lines
}
