/**
 * The Agenda: one derived list over the Workspace's dated and undated Tasks.
 *
 * Everything here is pure. The caller reads the Workspace (or its disposable
 * Index) and hands in plain records; this module groups, sorts and labels them
 * without touching disk, so the whole thing can be tested in any timezone.
 *
 * Calendar days are never instants. A deadline is read as its local calendar
 * components and compared through a neutral day number, which is what keeps
 * UTC+14 from turning "today" into yesterday.
 */

import { outlineHeadings } from './markdown'

export type AgendaState = 'TODO' | 'DONE' | null

/** One Node the caller found in the Workspace. */
export interface AgendaSourceNode {
  documentPath: string
  /** The Document's Title, i.e. its filename without `.md`. */
  documentTitle: string
  /** The heading text after any State keyword. */
  title: string
  /** Ancestor headings, outermost first, joined with ` › `. */
  headingPath: string
  state: AgendaState
  /** The raw `deadline::` value, still unparsed, or null. */
  deadline: string | null
  /** Zero-based line of the heading. */
  line: number
  /** Character offset of the heading line's first character. */
  offset: number
}

export type AgendaSectionKey = 'overdue' | 'today' | 'next7' | 'undated' | 'needsFix'

/** One row of the Agenda, already reduced to what the view renders. */
export interface AgendaRow {
  /** Stable within one build: Document path plus heading offset. */
  id: string
  documentPath: string
  documentTitle: string
  headingPath: string
  title: string
  state: AgendaState
  /** The raw `deadline::` value, or null. */
  deadline: string | null
  /** Canonical day when the deadline parsed, otherwise null. */
  iso: string | null
  /** `Dec 1` / `Dec 1, 2027`, or the raw value in the Needs fix section. */
  dateLabel: string
  /**
   * Deadline day minus today's day number. Negative is overdue, zero is today.
   * Null for undated rows and unparseable deadlines.
   */
  daysFromToday: number | null
  line: number
  offset: number
}

export interface AgendaSection {
  key: AgendaSectionKey
  label: string
  rows: AgendaRow[]
}

export interface Agenda {
  sections: AgendaSection[]
  /** Every active row in render order, for keyboard movement. */
  rows: AgendaRow[]
  /** Settled `DONE` Tasks, quiet and out of the active navigation. */
  done: AgendaRow[]
}

const SECTION_ORDER: readonly AgendaSectionKey[] = [
  'overdue',
  'today',
  'next7',
  'undated',
  'needsFix'
]

const SECTION_LABELS: Record<AgendaSectionKey, string> = {
  overdue: 'OVERDUE',
  today: 'TODAY',
  next7: 'NEXT 7 DAYS',
  undated: 'UNDATED TODO',
  needsFix: 'NEEDS FIX'
}

/** The Agenda's fixed horizon: today plus the next seven calendar days. */
export const AGENDA_HORIZON_DAYS = 7

interface CalendarDay {
  year: number
  month: number
  day: number
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december'
]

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

/** The local calendar day containing an instant. Never the UTC day. */
function localDay(now: Date): CalendarDay {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

/** Days since the epoch, used only as a neutral frame for whole-day math. */
function dayNumber(day: CalendarDay): number {
  return Math.floor(Date.UTC(day.year, day.month - 1, day.day) / MILLISECONDS_PER_DAY)
}

/** Parse only a canonical `YYYY-MM-DD` day that really exists. */
export function parseAgendaDay(value: string): CalendarDay | null {
  const match = ISO_DATE.exec(value.trim())
  if (!match) return null

  const day = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3])
  }
  return isCalendarDate(day) ? day : null
}

function isoOf(day: CalendarDay): string {
  return `${pad(day.year, 4)}-${pad(day.month)}-${pad(day.day)}`
}

/** `Dec 1`, adding the year only when it is not the current year. */
function dateLabelOf(day: CalendarDay, today: CalendarDay): string {
  const month = MONTH_NAMES[day.month - 1] ?? ''
  const shortMonth = month.slice(0, 1).toUpperCase() + month.slice(1, 3)
  const year = day.year === today.year ? '' : `, ${day.year}`
  return `${shortMonth} ${day.day}${year}`
}

function rowId(documentPath: string, offset: number): string {
  return `${documentPath}#${offset}`
}

function sourceRow(
  node: AgendaSourceNode,
  today: CalendarDay
): AgendaRow {
  const id = rowId(node.documentPath, node.offset)

  if (node.deadline === null) {
    return {
      id,
      documentPath: node.documentPath,
      documentTitle: node.documentTitle,
      headingPath: node.headingPath,
      title: node.title,
      state: node.state,
      deadline: null,
      iso: null,
      dateLabel: '',
      daysFromToday: null,
      line: node.line,
      offset: node.offset
    }
  }

  const parsed = parseAgendaDay(node.deadline)
  if (parsed === null) {
    // The raw value stays visible: a broken deadline is data to fix, not a
    // row to drop.
    return {
      id,
      documentPath: node.documentPath,
      documentTitle: node.documentTitle,
      headingPath: node.headingPath,
      title: node.title,
      state: node.state,
      deadline: node.deadline,
      iso: null,
      dateLabel: node.deadline.trim(),
      daysFromToday: null,
      line: node.line,
      offset: node.offset
    }
  }

  const daysFromToday = dayNumber(parsed) - dayNumber(today)
  return {
    id,
    documentPath: node.documentPath,
    documentTitle: node.documentTitle,
    headingPath: node.headingPath,
    title: node.title,
    state: node.state,
    deadline: node.deadline,
    iso: isoOf(parsed),
    dateLabel: dateLabelOf(parsed, today),
    daysFromToday,
    line: node.line,
    offset: node.offset
  }
}

/** Stable row order inside a section: by date where there is one, then place. */
function sortRows(key: AgendaSectionKey, rows: AgendaRow[]): AgendaRow[] {
  const byPlace = (left: AgendaRow, right: AgendaRow): number => {
    const title = left.documentTitle.localeCompare(right.documentTitle)
    if (title !== 0) return title
    if (left.line !== right.line) return left.line - right.line
    return left.title.localeCompare(right.title)
  }

  return [...rows].sort((left, right) => {
    if (key === 'overdue') {
      // Nearest first: the Task that went overdue yesterday outranks one from
      // last month. `daysFromToday` is negative here, so the larger value wins.
      const days = (right.daysFromToday ?? 0) - (left.daysFromToday ?? 0)
      return days !== 0 ? days : byPlace(left, right)
    }

    if (key === 'today' || key === 'next7') {
      const days = (left.daysFromToday ?? 0) - (right.daysFromToday ?? 0)
      return days !== 0 ? days : byPlace(left, right)
    }

    return byPlace(left, right)
  })
}

/**
 * Settled rows read newest first so the most recently finished work surfaces
 * first; undated and unreadable-deadline Tasks follow, ordered by place.
 */
function sortDoneRows(rows: AgendaRow[]): AgendaRow[] {
  const byPlace = (left: AgendaRow, right: AgendaRow): number => {
    const title = left.documentTitle.localeCompare(right.documentTitle)
    if (title !== 0) return title
    if (left.line !== right.line) return left.line - right.line
    return left.title.localeCompare(right.title)
  }

  return [...rows].sort((left, right) => {
    if (left.iso !== null && right.iso !== null) {
      const days = (right.daysFromToday ?? 0) - (left.daysFromToday ?? 0)
      return days !== 0 ? days : byPlace(left, right)
    }
    if (left.iso !== null) return -1
    if (right.iso !== null) return 1
    return byPlace(left, right)
  })
}

/**
 * Build the Agenda from Workspace Nodes. Active sections exclude `DONE` Tasks;
 * a dated Node without a State still appears under its date section, while an
 * undated Node appears only when it carries `TODO`. Every `DONE` Task lands in
 * `done`, regardless of date or horizon, so settled work stays reachable.
 */
export function buildAgenda(
  nodes: readonly AgendaSourceNode[],
  now: Date = new Date()
): Agenda {
  const today = localDay(now)
  const buckets: Record<AgendaSectionKey, AgendaRow[]> = {
    overdue: [],
    today: [],
    next7: [],
    undated: [],
    needsFix: []
  }
  const done: AgendaRow[] = []

  for (const node of nodes) {
    const row = sourceRow(node, today)

    if (node.state === 'DONE') {
      done.push(row)
      continue
    }

    if (node.deadline === null) {
      if (node.state === 'TODO') buckets.undated.push(row)
      continue
    }

    if (row.iso === null) {
      buckets.needsFix.push(row)
      continue
    }

    const days = row.daysFromToday ?? 0
    if (days < 0) buckets.overdue.push(row)
    else if (days === 0) buckets.today.push(row)
    else if (days <= AGENDA_HORIZON_DAYS) buckets.next7.push(row)
    // A dated Node further out than the horizon is deliberately absent: the
    // Agenda is a near-horizon list, not a calendar.
  }

  const sections = SECTION_ORDER.map((key) => ({
    key,
    label: SECTION_LABELS[key],
    rows: sortRows(key, buckets[key])
  })).filter((section) => section.rows.length > 0)

  return {
    sections,
    rows: sections.flatMap((section) => section.rows),
    done: sortDoneRows(done)
  }
}

/**
 * Toggle one Task from `TODO` to `DONE` and change nothing else.
 *
 * `offset` is the Agenda row's heading offset. Only the four characters of the
 * State keyword are replaced, so the heading, its properties, its body and its
 * line endings survive byte for byte. Returns null when the Node is missing or
 * is not a `TODO` Task any more.
 */
export function toggleTaskDone(source: string, offset: number): string | null {
  const headings = outlineHeadings(source)
  const heading =
    headings.find((candidate) => candidate.from === offset) ??
    headings.find((candidate) => offset >= candidate.from && offset <= candidate.lineEnd)

  if (
    heading === undefined ||
    heading.state !== 'TODO' ||
    heading.stateFrom === null ||
    heading.stateTo === null
  ) {
    return null
  }

  return (
    source.slice(0, heading.stateFrom) + 'DONE' + source.slice(heading.stateTo)
  )
}

/**
 * Advance one Agenda row's State in place without touching its properties,
 * body or line endings: `null → TODO` for a stateless dated Node,
 * `TODO → DONE` for an open Task, or `DONE → TODO` when reopening a settled
 * Task from the DONE drawer.
 */
export function toggleAgendaRowState(source: string, offset: number): string | null {
  const headings = outlineHeadings(source)
  const heading =
    headings.find((candidate) => candidate.from === offset) ??
    headings.find((candidate) => offset >= candidate.from && offset <= candidate.lineEnd)

  if (heading === undefined) return null

  if (heading.state === 'TODO' || heading.state === 'DONE') {
    if (heading.stateFrom === null || heading.stateTo === null) return null
    const next = heading.state === 'TODO' ? 'DONE' : 'TODO'
    return source.slice(0, heading.stateFrom) + next + source.slice(heading.stateTo)
  }

  const needsLeadingSpace = heading.titleFrom === heading.hashEnd
  const needsTrailingSpace = heading.titleFrom < heading.lineEnd || !needsLeadingSpace
  const insert = `${needsLeadingSpace ? ' ' : ''}TODO${needsTrailingSpace ? ' ' : ''}`
  return source.slice(0, heading.titleFrom) + insert + source.slice(heading.titleFrom)
}
