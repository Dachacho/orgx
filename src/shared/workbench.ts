/**
 * Pure derivations for the Cozy Mono Split-Stream Workbench.
 *
 * The Stream's day list and the Focus rail's buckets and meter are read from
 * the Workspace Index's plain records; nothing here touches disk or a DOM, so a
 * UTC+14 morning and a UTC−11 evening can both be exercised in one suite.
 */

import type { DocumentSummary } from './api'
import type { Agenda, AgendaRow } from './agenda'

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

const WEEKDAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTH_NAMES = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC'
]

interface CalendarDay {
  year: number
  month: number
  day: number
}

/** How many recent Daily Documents Stream shows before offering more. */
export const STREAM_PAGE_SIZE = 7

/**
 * The sidebar's `DOCUMENTS` list: topic Documents only. Daily Documents live
 * in Stream, so a long journal never crowds out the Documents people named.
 */
export function topicDocuments(documents: readonly DocumentSummary[]): DocumentSummary[] {
  return documents.filter((document) => !document.isDaily)
}

/** One earlier Daily Document in the continuous Stream. */
export interface StreamDay {
  iso: string
  documentPath: string
  fileName: string
  /** `TODAY`, `YESTERDAY`, or the bare weekday. */
  relative: string
  /** `TODAY · THU DEC 10`, `YESTERDAY · WED DEC 9`, `TUE DEC 8`. */
  header: string
  /** Whole days before today. Never negative: future files stay out. */
  daysAgo: number
}

export interface StreamPlan {
  /** Earlier days, newest first. Today is rendered by the Today block. */
  days: StreamDay[]
  /** True when the Workspace holds more Daily Documents than the page. */
  hasMore: boolean
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

function isCalendarDate(day: CalendarDay): boolean {
  if (day.month < 1 || day.month > 12 || day.day < 1 || day.day > 31) return false

  const date = new Date(day.year, day.month - 1, day.day)
  return (
    date.getFullYear() === day.year &&
    date.getMonth() === day.month - 1 &&
    date.getDate() === day.day
  )
}

function localDay(now: Date): CalendarDay {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

function dayNumber(day: CalendarDay): number {
  return Math.floor(Date.UTC(day.year, day.month - 1, day.day) / MILLISECONDS_PER_DAY)
}

/** Parse a canonical `YYYY-MM-DD` as calendar components, never as UTC. */
export function parseStreamDay(value: string): CalendarDay | null {
  const match = ISO_DATE.exec(value.trim())
  if (match === null) return null

  const day = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3])
  }
  return isCalendarDate(day) ? day : null
}

function dayOfIso(value: string): CalendarDay | null {
  return parseStreamDay(value)
}

/** `TODAY · THU DEC 10`, `YESTERDAY · WED DEC 9`, or `TUE DEC 8`. */
export function formatStreamDayHeader(iso: string, now: Date = new Date()): string {
  const day = dayOfIso(iso)
  if (day === null) return iso

  const today = localDay(now)
  const daysAgo = dayNumber(today) - dayNumber(day)
  const weekday = WEEKDAY_NAMES[new Date(day.year, day.month - 1, day.day).getDay()] ?? ''
  const stamp = `${weekday} ${MONTH_NAMES[day.month - 1] ?? ''} ${day.day}`

  if (daysAgo === 0) return `TODAY · ${stamp}`
  if (daysAgo === 1) return `YESTERDAY · ${stamp}`
  return stamp
}

/** The relative word alone, for quiet rail labels. */
export function streamRelativeLabel(iso: string, now: Date = new Date()): string {
  const day = dayOfIso(iso)
  if (day === null) return iso

  const daysAgo = dayNumber(localDay(now)) - dayNumber(day)
  if (daysAgo === 0) return 'TODAY'
  if (daysAgo === 1) return 'YESTERDAY'
  return WEEKDAY_NAMES[new Date(day.year, day.month - 1, day.day).getDay()] ?? ''
}

function dayFromDocument(document: DocumentSummary): StreamDay | null {
  if (!document.isDaily) return null

  const day = parseStreamDay(document.title)
  if (day === null) return null

  return {
    iso: document.title,
    documentPath: document.documentPath,
    fileName: `${document.title}.md`,
    relative: '',
    header: '',
    daysAgo: 0
  }
}

/**
 * Derive the earlier Daily Documents shown beneath Today: existing
 * `YYYY-MM-DD.md` files, newest first, with future files excluded and a lazy
 * page so a long history never bloats the initial frame.
 */
export function deriveStreamDays(
  documents: readonly DocumentSummary[],
  now: Date = new Date(),
  pageSize: number = STREAM_PAGE_SIZE
): StreamPlan {
  const today = localDay(now)
  const days: StreamDay[] = []

  for (const document of documents) {
    const day = dayFromDocument(document)
    if (day === null) continue

    const parsed = dayOfIso(day.iso)
    if (parsed === null) continue

    const daysAgo = dayNumber(today) - dayNumber(parsed)
    if (daysAgo <= 0) continue

    days.push({
      ...day,
      daysAgo,
      relative: streamRelativeLabel(day.iso, now),
      header: formatStreamDayHeader(day.iso, now)
    })
  }

  days.sort((left, right) => right.iso.localeCompare(left.iso))

  const bounded = pageSize > 0 ? pageSize : STREAM_PAGE_SIZE
  return {
    days: days.slice(0, bounded),
    hasMore: days.length > bounded
  }
}

/** The Focus rail's flat state: active Tasks, finished Tasks, and counts. */
export interface FocusBoard {
  overdue: AgendaRow[]
  today: AgendaRow[]
  next: AgendaRow[]
  undated: AgendaRow[]
  /**
   * Open Tasks in render order. `LATER` (dated more than a week out) stays in
   * the full Agenda; the rail keeps the near horizon and undated work.
   */
  open: AgendaRow[]
  /** Unclosed DONE Tasks, or Tasks completed today. */
  done: AgendaRow[]
  openCount: number
  doneCount: number
  total: number
}

/** The quiet tabular completion meter: `■□□□ 1/4`. */
export interface CompletionMeter {
  filled: number
  empty: number
  done: number
  total: number
  text: string
}

export function buildFocusBoard(agenda: Agenda): FocusBoard {
  const byKey = new Map(agenda.sections.map((section) => [section.key, section.rows]))
  const overdue = [...(byKey.get('overdue') ?? [])]
  const today = [...(byKey.get('today') ?? [])]
  const next = [...(byKey.get('next7') ?? [])]
  const undated = [...(byKey.get('undated') ?? [])]

  const open = [...overdue, ...today, ...next, ...undated]
  const done = [...agenda.done]

  return {
    overdue,
    today,
    next,
    undated,
    open,
    done,
    openCount: open.length,
    doneCount: done.length,
    total: open.length + done.length
  }
}

/**
 * The top bar's meter counts today's finished Tasks against every Task the rail
 * currently shows, so checking one off ticks `X` up without moving `Y`.
 */
export function completionMeter(board: FocusBoard): CompletionMeter {
  const total = board.total
  const squares = total === 0 ? 3 : total
  const filled = Math.min(board.doneCount, squares)
  const empty = Math.max(0, squares - filled)

  return {
    filled,
    empty,
    done: board.doneCount,
    total,
    text: `${'■'.repeat(filled)}${'□'.repeat(empty)} ${board.doneCount}/${total}`
  }
}

/** The calm empty state once every open Task is done. */
export function allClearLabel(now: Date = new Date()): string {
  const weekday = WEEKDAY_NAMES[now.getDay()] ?? ''
  const day = `${pad(now.getMonth() + 1)}/${pad(now.getDate())}`
  return `All clear · ${weekday} ${day} ✓`
}
