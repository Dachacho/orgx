/**
 * Deadlines are calendar days, not instants. Every calculation here reads the
 * local calendar components and does its arithmetic in a neutral frame, so a
 * deadline never drifts a day because UTC is behind or ahead of the writer.
 */

export interface DeadlineLabel {
  /** The chip text: `Dec 1`, `Dec 1, 2027` or `Overdue · Dec 1`. */
  label: string
  overdue: boolean
  /** The canonical day, or null when the value was not a date we understand. */
  iso: string | null
}

interface CalendarDay {
  year: number
  month: number
  day: number
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_DAY =
  /^([a-z]+)\.?[ \t]+(\d{1,2})(?:st|nd|rd|th)?(?:[ \t]*,[ \t]*(\d{4})|[ \t]+(\d{4}))?$/
const NEXT_WEEKDAY = /^next[ \t]+([a-z]+)$/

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

const WEEKDAY_NAMES = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
]

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

/** Characters that bind a date phrase to a neighbouring token. */
const TOKEN_CHARACTER = '[A-Za-z0-9-]'

function alternation(names: readonly string[]): string {
  return [...names, ...names.map((name) => name.slice(0, 3))]
    .filter((word, index, all) => all.indexOf(word) === index)
    .sort((left, right) => right.length - left.length)
    .join('|')
}

const MONTH_WORDS = alternation(MONTH_NAMES)
const WEEKDAY_WORDS = alternation(WEEKDAY_NAMES)

/**
 * The phrases `parseDeadlineInput` understands, matched inside a longer line.
 * The boundaries exclude alphanumerics and hyphens, so `2026-12-01-v2`,
 * `ticket-2026-12-01` and `dec 11-15` stay literal instead of leaving a broken
 * fragment behind.
 *
 * A month-day phrase may carry an explicit year (`dec 1, 2026`, `dec 1 2026`).
 * That form is matched as one phrase; the bare month-day source refuses to
 * match a fragment of it, so an unsupported year never mangles the line.
 */
const DATE_PHRASE_SOURCES: readonly string[] = [
  `(?<!${TOKEN_CHARACTER})\\d{4}-\\d{2}-\\d{2}(?!${TOKEN_CHARACTER})`,
  `(?<!${TOKEN_CHARACTER})(?:${MONTH_WORDS})\\.?[ \\t]+\\d{1,2}(?:st|nd|rd|th)?(?:[ \\t]*,[ \\t]*|[ \\t]+)\\d{4}(?!${TOKEN_CHARACTER})`,
  `(?<!${TOKEN_CHARACTER})(?:${MONTH_WORDS})\\.?[ \\t]+\\d{1,2}(?:st|nd|rd|th)?(?!${TOKEN_CHARACTER})(?![ \\t]*,[ \\t]*\\d)(?![ \\t]+\\d{4})`,
  `(?<!${TOKEN_CHARACTER})tomorrow(?!${TOKEN_CHARACTER})`,
  `(?<!${TOKEN_CHARACTER})next[ \\t]+(?:${WEEKDAY_WORDS})(?!${TOKEN_CHARACTER})`
]

/** One date phrase found in a longer line. */
export interface DatePhrase {
  index: number
  text: string
  iso: string
}

/** Every parseable date phrase in the line, leftmost first. */
export function findDatePhrases(text: string, now: Date = new Date()): DatePhrase[] {
  const found: DatePhrase[] = []

  for (const source of DATE_PHRASE_SOURCES) {
    const pattern = new RegExp(source, 'gi')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text)) !== null) {
      const iso = parseDeadlineInput(match[0], now)
      if (iso !== null) found.push({ index: match.index, text: match[0], iso })
    }
  }

  return found.sort(
    (left, right) => left.index - right.index || right.text.length - left.text.length
  )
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

/** The local calendar day containing an instant. Never the UTC day. */
function localDay(now: Date): CalendarDay {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

/** Days since the epoch, used only to add whole days without DST surprises. */
function dayNumber(day: CalendarDay): number {
  return Math.floor(Date.UTC(day.year, day.month - 1, day.day) / MILLISECONDS_PER_DAY)
}

function fromDayNumber(number: number): CalendarDay {
  const date = new Date(number * MILLISECONDS_PER_DAY)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate()
  }
}

function addDays(day: CalendarDay, amount: number): CalendarDay {
  return fromDayNumber(dayNumber(day) + amount)
}

function isoOf(day: CalendarDay): string {
  return `${pad(day.year, 4)}-${pad(day.month)}-${pad(day.day)}`
}

function parseIso(text: string): CalendarDay | null {
  const match = ISO_DATE.exec(text)
  if (!match) return null

  const day = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3])
  }
  return isCalendarDate(day) ? day : null
}

function monthIndex(token: string): number {
  return MONTH_NAMES.findIndex(
    (name) => name === token || (token.length === 3 && name.startsWith(token))
  )
}

function weekdayIndex(token: string): number {
  return WEEKDAY_NAMES.findIndex(
    (name) => name === token || (token.length === 3 && name.startsWith(token))
  )
}

/** A reminder that a parseable date is a real calendar day, not a pattern match. */
export function parseDeadlineDate(value: string): string | null {
  const day = parseIso(value.trim())
  return day === null ? null : isoOf(day)
}

/**
 * Read what a person typed into the deadline prompt and return the canonical
 * `YYYY-MM-DD` day, or null when it is not a date we understand.
 *
 * - `2026-12-01` — that calendar day
 * - `dec 1` — the next December 1 on or after today, in local time
 * - `dec 1, 2026` / `dec 1 2026` — December 1 of that explicit year
 * - `tomorrow` — the next local calendar day
 * - `next friday` — next Friday strictly after today, in local time
 */
export function parseDeadlineInput(input: string, now: Date = new Date()): string | null {
  const text = input.trim().toLowerCase().replace(/[ \t]+/g, ' ')
  if (text === '') return null

  const iso = parseIso(text)
  if (iso !== null) return isoOf(iso)

  const today = localDay(now)

  if (text === 'tomorrow') return isoOf(addDays(today, 1))

  const monthDay = MONTH_DAY.exec(text)
  if (monthDay) {
    const month = monthIndex(monthDay[1]!)
    const day = Number(monthDay[2])
    if (month === -1) return null

    // An explicit year is authoritative: never roll it to a later occurrence.
    const yearText = monthDay[3] ?? monthDay[4]
    if (yearText !== undefined) {
      const candidate = { year: Number(yearText), month: month + 1, day }
      return isCalendarDate(candidate) ? isoOf(candidate) : null
    }

    // Search forward so an impossible day this year (Feb 29 in a common year)
    // resolves to its next real occurrence instead of failing outright.
    for (let offset = 0; offset <= 8; offset += 1) {
      const candidate = { year: today.year + offset, month: month + 1, day }
      if (!isCalendarDate(candidate)) continue
      if (dayNumber(candidate) >= dayNumber(today)) return isoOf(candidate)
    }
    return null
  }

  const nextWeekday = NEXT_WEEKDAY.exec(text)
  if (nextWeekday) {
    const target = weekdayIndex(nextWeekday[1]!)
    if (target === -1) return null

    const current = new Date(today.year, today.month - 1, today.day).getDay()
    // Strictly after today, so "next Friday" on a Friday means a week away.
    const forward = (target - current + 7) % 7 || 7
    return isoOf(addDays(today, forward))
  }

  return null
}

/**
 * A canonical day as the short chip text: `Dec 11`, or `Dec 11, 2027` outside
 * the current year. Null when the value is not a real ISO day. The year is
 * omitted only for the writer's current local year, so `Dec 11` and
 * `Dec 11, 2027` mean what they read.
 */
export function formatCalendarDayLabel(iso: string, now: Date = new Date()): string | null {
  const day = parseIso(iso)
  if (day === null) return null

  const today = localDay(now)
  const month = MONTH_NAMES[day.month - 1] ?? ''
  const shortMonth = month.slice(0, 1).toUpperCase() + month.slice(1, 3)
  const year = day.year === today.year ? '' : `, ${day.year}`
  return `${shortMonth} ${day.day}${year}`
}

/**
 * How a stored deadline reads in the editor. An unparseable value is returned
 * verbatim rather than hidden, so a hand-written line keeps its meaning.
 */
export function formatDeadline(value: string, now: Date = new Date()): DeadlineLabel {
  const iso = parseDeadlineDate(value)
  if (iso === null) return { label: value.trim(), overdue: false, iso: null }

  const day = parseIso(iso)
  if (day === null) return { label: value.trim(), overdue: false, iso: null }

  const label = formatCalendarDayLabel(iso, now)
  if (label === null) return { label: value.trim(), overdue: false, iso: null }

  const today = localDay(now)
  const overdue = dayNumber(day) < dayNumber(today)
  return { label: `${overdue ? 'Overdue · ' : ''}${label}`, overdue, iso }
}
