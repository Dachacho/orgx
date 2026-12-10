import { describe, expect, it } from 'vitest'
import type { DocumentSummary } from '../../src/shared/api'
import { buildAgenda, type AgendaSourceNode } from '../../src/shared/agenda'
import {
  allClearLabel,
  buildFocusBoard,
  completionMeter,
  deriveStreamDays,
  formatStreamDayHeader,
  topicDocuments
} from '../../src/shared/workbench'

// The suite runs on Pacific/Kiritimati (UTC+14). These instants are local, so a
// UTC-based day comparison would drift into the previous date.
const thursday = new Date(2026, 11, 10, 9, 0)

function summary(title: string, isDaily = true): DocumentSummary {
  return {
    documentPath: `/ws/${title}.md`,
    title,
    isDaily,
    mtimeMs: 0
  }
}

function node(overrides: Partial<AgendaSourceNode> & Pick<AgendaSourceNode, 'title'>): AgendaSourceNode {
  return {
    documentPath: '/ws/Work.md',
    documentTitle: 'Work',
    headingPath: '',
    state: 'TODO',
    deadline: null,
    closed: null,
    line: 0,
    offset: 0,
    ...overrides
  }
}

describe('deriveStreamDays', () => {
  it('lists earlier Daily Documents newest first and leaves Today to its own block', () => {
    const plan = deriveStreamDays(
      [
        summary('2026-12-10'),
        summary('2026-12-09'),
        summary('2026-12-08'),
        summary('2026-12-07'),
        summary('Alpha', false)
      ],
      thursday
    )

    expect(plan.days.map((day) => day.iso)).toEqual(['2026-12-09', '2026-12-08', '2026-12-07'])
    expect(plan.hasMore).toBe(false)
    expect(plan.days[0]).toMatchObject({
      relative: 'YESTERDAY',
      header: 'YESTERDAY · WED DEC 9',
      fileName: '2026-12-09.md',
      daysAgo: 1
    })
    expect(plan.days[1]?.header).toBe('TUE DEC 8')
  })

  it('excludes future Daily Documents and breaks a long history into lazy pages', () => {
    const documents = Array.from({ length: 10 }, (_, index) => summary(`2026-12-${String(9 - index).padStart(2, '0')}`))
    documents.push(summary('2026-12-11'))

    const first = deriveStreamDays(documents, thursday, 7)
    expect(first.days).toHaveLength(7)
    expect(first.hasMore).toBe(true)
    expect(first.days[0]?.iso).toBe('2026-12-09')
    expect(first.days.some((day) => day.iso === '2026-12-11')).toBe(false)
  })

  it('labels Today, Yesterday and earlier days in local calendar terms', () => {
    expect(formatStreamDayHeader('2026-12-10', thursday)).toBe('TODAY · THU DEC 10')
    expect(formatStreamDayHeader('2026-12-09', thursday)).toBe('YESTERDAY · WED DEC 9')
    expect(formatStreamDayHeader('2026-12-08', thursday)).toBe('TUE DEC 8')
  })
})

describe('buildFocusBoard', () => {
  const agenda = buildAgenda(
    [
      node({ title: 'Late', deadline: '2026-12-08', offset: 0 }),
      node({ title: 'Now', deadline: '2026-12-10', offset: 10 }),
      node({ title: 'Soon', deadline: '2026-12-12', offset: 20 }),
      node({ title: 'Far away', deadline: '2027-01-20', offset: 30 }),
      node({ title: 'Undated', offset: 40 }),
      node({ title: 'Finished', state: 'DONE', offset: 50 }),
      node({ title: 'Settled', state: 'DONE', closed: '2026-12-09', offset: 60 })
    ],
    thursday
  )

  it('keeps near and undated open Tasks, and every unclosed DONE Task', () => {
    const board = buildFocusBoard(agenda)

    expect(board.overdue.map((row) => row.title)).toEqual(['Late'])
    expect(board.today.map((row) => row.title)).toEqual(['Now'])
    expect(board.next.map((row) => row.title)).toEqual(['Soon'])
    expect(board.undated.map((row) => row.title)).toEqual(['Undated'])
    expect(board.open.map((row) => row.title)).toEqual(['Late', 'Now', 'Soon', 'Undated'])
    expect(board.done.map((row) => row.title)).toEqual(['Finished'])
    expect(board.openCount).toBe(4)
    expect(board.doneCount).toBe(1)
    expect(board.total).toBe(5)
  })

  it('counts a finished Task once when it is checked off', () => {
    const finished = buildAgenda(
      [
        node({ title: 'Only', state: 'DONE', offset: 0 })
      ],
      thursday
    )
    const board = buildFocusBoard(finished)
    expect(board.openCount).toBe(0)
    expect(board.doneCount).toBe(1)
    expect(completionMeter(board).text).toBe('■ 1/1')
  })
})

describe('completionMeter', () => {
  it('fills one square per finished Task and keeps Y stable', () => {
    const board = buildFocusBoard(
      buildAgenda(
        [
          node({ title: 'Done', state: 'DONE', offset: 0 }),
          node({ title: 'Open', offset: 10 })
        ],
        thursday
      )
    )

    expect(completionMeter(board)).toMatchObject({ done: 1, total: 2, text: '■□ 1/2' })
  })

  it('shows a calm empty meter before any Task exists', () => {
    expect(completionMeter(buildFocusBoard({ sections: [], rows: [], done: [], taskCount: 0 })).text).toBe(
      '□□□ 0/0'
    )
  })
})

describe('allClearLabel', () => {
  it('names the local day without confetti', () => {
    expect(allClearLabel(thursday)).toBe('All clear · THU 12/10 ✓')
  })
})

describe('topicDocuments', () => {
  it('keeps topic Documents and drops Daily Documents from the sidebar list', () => {
    const documents = [
      summary('2026-12-10'),
      summary('2026-12-09'),
      summary('Alpha', false),
      summary('Beta', false)
    ]

    expect(topicDocuments(documents).map((document) => document.title)).toEqual(['Alpha', 'Beta'])
  })
})
