import { describe, expect, it } from 'vitest'
import { buildAgenda, type AgendaSourceNode } from '../../src/shared/agenda'
import {
  createClock,
  createTestClock,
  millisecondsUntilNextLocalMidnight,
  nextLocalMidnight
} from '../../src/shared/clock'
import { formatCalendarDay } from '../../src/shared/filename'
import { rolloverDecision, type RolloverContext } from '../../src/shared/rollover'
import { allClearLabel, buildFocusBoard } from '../../src/shared/workbench'

// Vitest pins Pacific/Kiritimati (UTC+14), so these local instants sit on the
// previous UTC day: a UTC-based "today" would fail every assertion here.
const lateOnThursday = new Date(2026, 11, 10, 23, 59, 30)
const justAfterMidnight = new Date(2026, 11, 11, 0, 0, 5)

function node(
  title: string,
  deadline: string | null,
  state: AgendaSourceNode['state'] = 'TODO'
): AgendaSourceNode {
  return {
    documentPath: '/ws/2026-12-10.md',
    documentTitle: '2026-12-10',
    headingPath: '',
    title,
    state,
    deadline,
    closed: null,
    line: 0,
    offset: 0
  }
}

function context(overrides: Partial<RolloverContext> = {}): RolloverContext {
  return {
    view: 'stream',
    activeIso: '2026-12-10',
    previousTodayIso: '2026-12-10',
    dirty: false,
    overlayOpen: false,
    composing: false,
    ...overrides
  }
}

describe('local calendar clock', () => {
  it('reads the local day, not the UTC day, at UTC+14', () => {
    // 09:00 on Dec 10 in UTC+14 is still Dec 9 in UTC.
    const morning = new Date(2026, 11, 10, 9, 0)
    const clock = createClock(() => morning.getTime())

    expect(clock.today()).toBe('2026-12-10')
    expect(morning.toISOString().slice(0, 10)).toBe('2026-12-09')
    expect(clock.today()).toBe(formatCalendarDay(morning))
  })

  it('advances a controllable clock across local midnight', () => {
    const clock = createTestClock(lateOnThursday)
    expect(clock.today()).toBe('2026-12-10')

    clock.advance(30_000)
    expect(clock.today()).toBe('2026-12-11')
    expect(clock.now().getDate()).toBe(11)
  })

  it('can jump straight to a later local day', () => {
    const clock = createTestClock(lateOnThursday)
    clock.set(new Date(2026, 11, 12, 8, 0))
    expect(clock.today()).toBe('2026-12-12')
  })
})

describe('millisecondsUntilNextLocalMidnight', () => {
  it('waits exactly the remaining part of the current local day', () => {
    expect(millisecondsUntilNextLocalMidnight(lateOnThursday)).toBe(30_000)
  })

  it('targets the next day even when the clock is already at midnight', () => {
    const midnight = new Date(2026, 11, 11, 0, 0, 0)
    expect(nextLocalMidnight(midnight)).toEqual(new Date(2026, 11, 12, 0, 0, 0))
    expect(millisecondsUntilNextLocalMidnight(midnight)).toBe(24 * 60 * 60 * 1000)
  })

  it('never schedules a zero-delay timer at the boundary', () => {
    expect(millisecondsUntilNextLocalMidnight(new Date(2026, 11, 10, 23, 59, 59, 999))).toBe(1)
  })
})

describe('rolloverDecision', () => {
  it('rolls a clean Stream forward when it owns the old Today', () => {
    expect(rolloverDecision(context())).toBe('roll')
  })

  it('relabels a dirty Today without moving the caret', () => {
    expect(rolloverDecision(context({ dirty: true }))).toBe('relabel')
  })

  it('defers while an overlay or IME owns the moment', () => {
    expect(rolloverDecision(context({ overlayOpen: true }))).toBe('defer')
    expect(rolloverDecision(context({ composing: true }))).toBe('defer')
    expect(rolloverDecision(context({ dirty: true, overlayOpen: true }))).toBe('defer')
  })

  it('only refreshes a Document, Agenda, draft or past Stream day', () => {
    expect(rolloverDecision(context({ view: 'document' }))).toBe('refresh')
    expect(rolloverDecision(context({ view: 'agenda' }))).toBe('refresh')
    expect(rolloverDecision(context({ activeIso: '2026-12-09' }))).toBe('refresh')
    expect(rolloverDecision(context({ activeIso: null }))).toBe('refresh')
  })
})

describe('task surfaces on a new local day', () => {
  it('re-buckets TODAY into OVERDUE and NEXT into TODAY', () => {
    const nodes = [node('Due today', '2026-12-10'), node('Due tomorrow', '2026-12-11')]

    const before = buildAgenda(nodes, lateOnThursday)
    const labelsBefore = new Map(before.sections.map((section) => [section.key, section.rows]))
    expect(labelsBefore.get('today')?.map((row) => row.title)).toEqual(['Due today'])
    expect(labelsBefore.get('next7')?.map((row) => row.title)).toEqual(['Due tomorrow'])

    const after = buildAgenda(nodes, justAfterMidnight)
    const labelsAfter = new Map(after.sections.map((section) => [section.key, section.rows]))
    expect(labelsAfter.get('overdue')?.map((row) => row.title)).toEqual(['Due today'])
    expect(labelsAfter.get('today')?.map((row) => row.title)).toEqual(['Due tomorrow'])
  })

  it('keeps the Focus rail board and its calm label on the live day', () => {
    const agenda = buildAgenda([node('Due tomorrow', '2026-12-11')], justAfterMidnight)
    const board = buildFocusBoard(agenda)

    expect(board.today.map((row) => row.title)).toEqual(['Due tomorrow'])
    expect(allClearLabel(justAfterMidnight)).toBe('All clear · FRI 12/11 ✓')
    expect(allClearLabel(lateOnThursday)).toBe('All clear · THU 12/10 ✓')
  })
})
