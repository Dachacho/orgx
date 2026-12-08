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
import {
  applyTextEdits,
  headingAtOffset,
  removeProperty,
  setProperty,
  type TextEdit
} from './properties'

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
  /** The raw `closed::` value when the Task was explicitly closed, or null. */
  closed: string | null
  /** Zero-based line of the heading. */
  line: number
  /** Character offset of the heading line's first character. */
  offset: number
}

export type AgendaSectionKey =
  | 'overdue'
  | 'today'
  | 'next7'
  | 'later'
  | 'undated'
  | 'needsFix'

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
  /** The raw `closed::` value when the Task was explicitly closed, or null. */
  closed: string | null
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
  /** Every unclosed `DONE` Task, waiting for an explicit close. */
  done: AgendaRow[]
  /**
   * Every Node carrying a State, including explicitly closed Tasks that are
   * hidden from both views. The empty Open view uses this to tell "nothing to
   * do" apart from "nothing written yet".
   */
  taskCount: number
}

const SECTION_ORDER: readonly AgendaSectionKey[] = [
  'overdue',
  'today',
  'next7',
  'later',
  'undated',
  'needsFix'
]

const SECTION_LABELS: Record<AgendaSectionKey, string> = {
  overdue: 'OVERDUE',
  today: 'TODAY',
  next7: 'NEXT 7 DAYS',
  later: 'LATER',
  undated: 'UNDATED',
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
      closed: node.closed,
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
      closed: node.closed,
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
    closed: node.closed,
    iso: isoOf(parsed),
    dateLabel: dateLabelOf(parsed, today),
    daysFromToday,
    line: node.line,
    offset: node.offset
  }
}

/** Stable row order by Document Title, source line, then heading Title. */
function byPlace(left: AgendaRow, right: AgendaRow): number {
  const title = left.documentTitle.localeCompare(right.documentTitle)
  if (title !== 0) return title
  if (left.line !== right.line) return left.line - right.line
  return left.title.localeCompare(right.title)
}

/** Stable row order inside a section: by date where there is one, then place. */
function sortRows(key: AgendaSectionKey, rows: AgendaRow[]): AgendaRow[] {
  return [...rows].sort((left, right) => {
    if (key === 'overdue') {
      // Nearest first: the Task that went overdue yesterday outranks one from
      // last month. `daysFromToday` is negative here, so the larger value wins.
      const days = (right.daysFromToday ?? 0) - (left.daysFromToday ?? 0)
      return days !== 0 ? days : byPlace(left, right)
    }

    if (key === 'today' || key === 'next7' || key === 'later') {
      const days = (left.daysFromToday ?? 0) - (right.daysFromToday ?? 0)
      return days !== 0 ? days : byPlace(left, right)
    }

    return byPlace(left, right)
  })
}

/**
 * Settled rows order dated Tasks by latest deadline first (because orgx keeps
 * no completion timestamp); undated and unreadable-deadline Tasks follow by
 * Document and line.
 */
function sortDoneRows(rows: AgendaRow[]): AgendaRow[] {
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
    later: [],
    undated: [],
    needsFix: []
  }
  const done: AgendaRow[] = []
  let taskCount = 0

  for (const node of nodes) {
    if (node.state === null) {
      // A stateless dated Node is not a Task, but it still belongs in Open.
    } else {
      taskCount += 1
    }

    const row = sourceRow(node, today)

    if (node.state === 'DONE') {
      // An explicitly closed DONE Task is settled and leaves the Agenda whole.
      if (node.closed === null) done.push(row)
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
    else buckets.later.push(row)
  }

  const sections = SECTION_ORDER.map((key) => ({
    key,
    label: SECTION_LABELS[key],
    rows: sortRows(key, buckets[key])
  })).filter((section) => section.rows.length > 0)

  return {
    sections,
    rows: sections.flatMap((section) => section.rows),
    done: sortDoneRows(done),
    taskCount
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
  const heading = headingAtOffset(headings, offset)
  if (heading === null) return null

  const edits: TextEdit[] = []

  if (heading.state === 'TODO' || heading.state === 'DONE') {
    if (heading.stateFrom === null || heading.stateTo === null) return null
    const next = heading.state === 'TODO' ? 'DONE' : 'TODO'
    edits.push({ from: heading.stateFrom, to: heading.stateTo, insert: next })
  } else {
    const needsLeadingSpace = heading.titleFrom === heading.hashEnd
    const needsTrailingSpace = heading.titleFrom < heading.lineEnd || !needsLeadingSpace
    const insert = `${needsLeadingSpace ? ' ' : ''}TODO${needsTrailingSpace ? ' ' : ''}`
    edits.push({ from: heading.titleFrom, to: heading.titleFrom, insert })
  }

  // Reopening a closed Task, or starting a stale one over, drops `closed::` in
  // the same atomic write.
  const closed = removeProperty(source, heading, 'closed')
  if (closed !== null) edits.push(closed)

  return applyTextEdits(source, edits)
}

/**
 * Write `closed:: YYYY-MM-DD` to a DONE Task's property block. Only that
 * property line changes (or is added), so the heading, its body and every
 * other byte survive. Returns null when the Node is missing or not DONE.
 */
export function closeAgendaTask(
  source: string,
  offset: number,
  isoDate: string
): string | null {
  const headings = outlineHeadings(source)
  const heading = headingAtOffset(headings, offset)
  if (heading === null || heading.state !== 'DONE') return null

  const edits = setProperty(source, heading, 'closed', isoDate)
  if (edits.length === 0) return source
  return applyTextEdits(source, edits)
}
