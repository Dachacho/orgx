import { describe, expect, it } from 'vitest'
import {
  buildAgenda,
  closeAgendaTask,
  parseAgendaDay,
  setAgendaRowDeadline,
  toggleAgendaRowState,
  type AgendaSourceNode
} from '../../src/shared/agenda'

// The suite runs on Pacific/Kiritimati (UTC+14), so every local-day assertion
// below fails if the module ever reaches for the UTC date instead.
const monday = new Date(2026, 11, 7, 10, 0)

function node(overrides: Partial<AgendaSourceNode> = {}): AgendaSourceNode {
  return {
    documentPath: '/ws/Work.md',
    documentTitle: 'Work',
    title: 'Task',
    headingPath: '',
    state: 'TODO',
    deadline: null,
    closed: null,
    line: 0,
    offset: 0,
    ...overrides
  }
}

function sectionKeys(nodes: readonly AgendaSourceNode[], now = monday): string[] {
  return buildAgenda(nodes, now).sections.map((section) => section.label)
}

describe('buildAgenda', () => {
  it('groups rows into the four dated sections in fixed order', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Overdue', deadline: '2026-12-01', offset: 0 }),
        node({ title: 'Today', deadline: '2026-12-07', offset: 10 }),
        node({ title: 'Soon', deadline: '2026-12-10', offset: 20 }),
        node({ title: 'Undated' })
      ],
      monday
    )

    expect(agenda.sections.map((section) => section.label)).toEqual([
      'OVERDUE',
      'TODAY',
      'NEXT 7 DAYS',
      'UNDATED'
    ])
    expect(agenda.rows.map((row) => row.title)).toEqual([
      'Overdue',
      'Today',
      'Soon',
      'Undated'
    ])
  })

  it('hides empty sections and leaves Needs fix absent when nothing is broken', () => {
    expect(sectionKeys([node({ deadline: '2026-12-07' })])).toEqual(['TODAY'])
    expect(sectionKeys([node()])).toEqual(['UNDATED'])
    expect(sectionKeys([])).toEqual([])
  })

  it('excludes DONE Tasks from every active section and keeps them in done', () => {
    const agenda = buildAgenda(
      [
        node({ state: 'DONE', title: 'Done overdue', deadline: '2026-12-01', line: 0, offset: 0 }),
        node({ state: 'DONE', title: 'Done today', deadline: '2026-12-07', line: 10, offset: 10 }),
        node({ state: 'DONE', title: 'Done undated', line: 20, offset: 20 }),
        node({ state: 'DONE', title: 'Done broken', deadline: 'someday', line: 30, offset: 30 })
      ],
      monday
    )

    expect(agenda.sections).toEqual([])
    expect(agenda.rows).toEqual([])
    expect(agenda.done.map((row) => row.title)).toEqual([
      'Done today',
      'Done overdue',
      'Done undated',
      'Done broken'
    ])
    expect(agenda.done.every((row) => row.state === 'DONE')).toBe(true)
  })

  it('orders done Tasks by most recent deadline first, with undated ones last', () => {
    const agenda = buildAgenda(
      [
        node({ state: 'DONE', title: 'Undated', line: 30, offset: 300 }),
        node({ state: 'DONE', title: 'Old', deadline: '2026-11-01', line: 10, offset: 100 }),
        node({ state: 'DONE', title: 'Recent', deadline: '2026-12-06', line: 20, offset: 200 })
      ],
      monday
    )

    expect(agenda.done.map((row) => row.title)).toEqual(['Recent', 'Old', 'Undated'])
  })

  it('keeps active rows completely free of DONE Tasks', () => {
    const agenda = buildAgenda(
      [
        node({ state: 'TODO', title: 'Open', deadline: '2026-12-07', offset: 0 }),
        node({ state: 'DONE', title: 'Settled', deadline: '2026-12-07', offset: 10 })
      ],
      monday
    )

    expect(agenda.rows.map((row) => row.title)).toEqual(['Open'])
    expect(agenda.done.map((row) => row.title)).toEqual(['Settled'])
  })

  it('shows dated Nodes without a State under their date section', () => {
    const agenda = buildAgenda(
      [
        node({ state: null, title: 'Stateless overdue', deadline: '2026-12-06' }),
        node({ state: 'TODO', title: 'Today', deadline: '2026-12-07' })
      ],
      monday
    )

    expect(agenda.sections.map((section) => section.label)).toEqual(['OVERDUE', 'TODAY'])
    expect(agenda.rows.map((row) => row.title)).toEqual(['Stateless overdue', 'Today'])
  })

  it('shows an undated Node only when it carries TODO', () => {
    const agenda = buildAgenda(
      [
        node({ state: null, title: 'Note' }),
        node({ state: 'TODO', title: 'Something to do' })
      ],
      monday
    )

    expect(agenda.rows.map((row) => row.title)).toEqual(['Something to do'])
  })

  it('keeps the next seven days and moves anything further out into LATER', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Tomorrow', deadline: '2026-12-08' }),
        node({ title: 'Day seven', deadline: '2026-12-14', offset: 10 }),
        node({ title: 'Day eight', deadline: '2026-12-15', offset: 20 }),
        node({ title: 'Much later', deadline: '2027-01-20', offset: 30 })
      ],
      monday
    )

    expect(agenda.sections.map((section) => section.label)).toEqual([
      'NEXT 7 DAYS',
      'LATER'
    ])
    const later = agenda.sections.find((section) => section.key === 'later')
    expect(later?.rows.map((row) => row.title)).toEqual(['Day eight', 'Much later'])
  })

  it('hides explicitly closed DONE Tasks from both views but still counts them', () => {
    const agenda = buildAgenda(
      [
        node({ state: 'DONE', title: 'Unclosed', offset: 0 }),
        node({ state: 'DONE', title: 'Settled', closed: '2026-12-06', offset: 10 }),
        node({ state: 'TODO', title: 'Open', offset: 20 })
      ],
      monday
    )

    expect(agenda.rows.map((row) => row.title)).toEqual(['Open'])
    expect(agenda.done.map((row) => row.title)).toEqual(['Unclosed'])
    expect(agenda.taskCount).toBe(3)
  })

  it('counts every Task, including closed ones, so an empty Open view can tell why', () => {
    expect(buildAgenda([], monday).taskCount).toBe(0)
    expect(buildAgenda([node({ state: null, title: 'Note' })], monday).taskCount).toBe(0)
    expect(
      buildAgenda([node({ state: 'DONE', title: 'Settled', closed: '2026-12-06' })], monday)
        .taskCount
    ).toBe(1)
  })

  it('sorts overdue nearest first and the horizon ascending', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Old', deadline: '2026-12-01', offset: 0 }),
        node({ title: 'Yesterday', deadline: '2026-12-06', offset: 10 }),
        node({ title: 'Later', deadline: '2026-12-12', offset: 20 }),
        node({ title: 'Sooner', deadline: '2026-12-09', offset: 30 })
      ],
      monday
    )

    const overdue = agenda.sections.find((section) => section.key === 'overdue')
    const next7 = agenda.sections.find((section) => section.key === 'next7')
    expect(overdue?.rows.map((row) => row.title)).toEqual(['Yesterday', 'Old'])
    expect(next7?.rows.map((row) => row.title)).toEqual(['Sooner', 'Later'])
  })

  it('uses local calendar days at a UTC+14 midnight boundary', () => {
    // 00:30 on 7 December in UTC+14 is still 6 December in UTC. Only the local
    // day may put 7 December in Today.
    const justAfterMidnight = new Date('2026-12-07T00:30:00+14:00')
    expect(justAfterMidnight.getDate()).toBe(7)
    expect(justAfterMidnight.toISOString().slice(0, 10)).toBe('2026-12-06')

    const agenda = buildAgenda(
      [
        node({ title: 'Yesterday', deadline: '2026-12-06', offset: 0 }),
        node({ title: 'Today', deadline: '2026-12-07', offset: 10 }),
        node({ title: 'Tomorrow', deadline: '2026-12-08', offset: 20 })
      ],
      justAfterMidnight
    )

    expect(agenda.sections.map((section) => section.label)).toEqual([
      'OVERDUE',
      'TODAY',
      'NEXT 7 DAYS'
    ])
    expect(agenda.sections.map((section) => section.rows[0]?.title)).toEqual([
      'Yesterday',
      'Today',
      'Tomorrow'
    ])
  })

  it('labels dates without the year unless it differs from today', () => {
    const endOfYear = new Date(2026, 11, 30, 10, 0)
    const agenda = buildAgenda(
      [
        node({ title: 'This year', deadline: '2026-12-31', offset: 0 }),
        node({ title: 'Next year', deadline: '2027-01-05', offset: 10 })
      ],
      endOfYear
    )

    expect(agenda.rows.map((row) => row.dateLabel)).toEqual(['Dec 31', 'Jan 5, 2027'])
  })

  it('puts unparseable deadlines in Needs fix with the raw value', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Broken', deadline: 'someday', line: 0 }),
        node({ title: 'Also broken', deadline: '2026-02-30', line: 10, offset: 100 }),
        node({ title: 'Fine', deadline: '2026-12-07', line: 20, offset: 200 })
      ],
      monday
    )

    expect(agenda.sections.map((section) => section.label)).toEqual([
      'TODAY',
      'NEEDS FIX'
    ])
    const needsFix = agenda.sections[1]
    expect(needsFix?.rows.map((row) => row.dateLabel)).toEqual(['someday', '2026-02-30'])
    expect(needsFix?.rows.every((row) => row.iso === null)).toBe(true)
  })

  it('gives each row a stable id and keeps its jump coordinates', () => {
    const agenda = buildAgenda([node({ line: 4, offset: 120 })], monday)
    expect(agenda.rows[0]).toMatchObject({
      id: '/ws/Work.md#120',
      line: 4,
      offset: 120,
      documentTitle: 'Work'
    })
  })

  it('computes overdue days from the local today', () => {
    const agenda = buildAgenda(
      [node({ title: 'Two days ago', deadline: '2026-12-05' })],
      monday
    )
    expect(agenda.rows[0]?.daysFromToday).toBe(-2)
    expect(agenda.rows[0]?.iso).toBe('2026-12-05')
  })
  it('keeps a DONE Task with a blank closed:: stub visible in done instead of silently hiding it', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Blank closed', state: 'DONE', closed: '' }),
        node({ title: 'Whitespace closed', state: 'DONE', closed: '   ' }),
        node({ title: 'Real closed', state: 'DONE', closed: '2026-12-06' })
      ],
      monday
    )
    expect(agenda.done.map((row) => row.title)).toEqual(['Blank closed', 'Whitespace closed'])
  })

  it('keeps a DONE Task with a malformed closed:: value visible in done', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Typo', state: 'DONE', closed: 'someday', line: 0, offset: 0 }),
        node({
          title: 'Impossible day',
          state: 'DONE',
          closed: '2026-02-30',
          line: 10,
          offset: 100
        }),
        node({
          title: 'Settled',
          state: 'DONE',
          closed: '2026-02-28',
          line: 20,
          offset: 200
        })
      ],
      monday
    )
    expect(agenda.done.map((row) => row.title)).toEqual(['Typo', 'Impossible day'])
    expect(agenda.rows).toEqual([])
  })

  it('treats a blank deadline:: as undated instead of Needs fix', () => {
    const agenda = buildAgenda(
      [
        node({ title: 'Blank deadline', deadline: '', offset: 0 }),
        node({ title: 'Whitespace deadline', deadline: '   ', offset: 10 })
      ],
      monday
    )
    expect(agenda.sections.map((section) => section.label)).toEqual(['UNDATED'])
    expect(agenda.rows.map((row) => row.title)).toEqual([
      'Blank deadline',
      'Whitespace deadline'
    ])
    expect(agenda.rows.every((row) => row.deadline === null && row.dateLabel === '')).toBe(true)
  })

  it('leaves a real deadline on a TODO Task unchanged', () => {
    const agenda = buildAgenda([node({ title: 'Real', deadline: '2026-12-07' })], monday)
    expect(agenda.sections.map((section) => section.label)).toEqual(['TODAY'])
    expect(agenda.rows[0]).toMatchObject({
      deadline: '2026-12-07',
      iso: '2026-12-07',
      dateLabel: 'Dec 7',
      daysFromToday: 0
    })
  })
})

describe('parseAgendaDay', () => {
  it('accepts only a real canonical day', () => {
    expect(parseAgendaDay('2026-12-01')).toEqual({ year: 2026, month: 12, day: 1 })
    expect(parseAgendaDay(' 2026-12-01 ')).toEqual({ year: 2026, month: 12, day: 1 })
    expect(parseAgendaDay('2026-02-30')).toBeNull()
    expect(parseAgendaDay('2026-1-1')).toBeNull()
    expect(parseAgendaDay('dec 1')).toBeNull()
  })
})

describe('toggleAgendaRowState', () => {
  it('promotes a stateless dated Node to TODO and marks a TODO Task DONE', () => {
    const stateless = '## buy milk\ndeadline:: 2026-12-10\n'
    const todo = toggleAgendaRowState(stateless, 0)
    expect(todo).toBe('## TODO buy milk\ndeadline:: 2026-12-10\n')
    expect(toggleAgendaRowState(todo!, 0)).toBe('## DONE buy milk\ndeadline:: 2026-12-10\n')
  })

  it('reopens a DONE Task to TODO and preserves every other byte', () => {
    const source = '# DONE Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-01\r\nbody\r\n## Child\n'
    expect(toggleAgendaRowState(source, 0)).toBe(
      '# TODO Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-01\r\nbody\r\n## Child\n'
    )
  })

  it('finds the heading that contains the offset', () => {
    const source = '# Parent\n## DONE Child\ndeadline:: 2026-12-10\nbody\n'
    const offset = source.indexOf('## DONE')
    expect(toggleAgendaRowState(source, offset + 3)).toBe(
      '# Parent\n## TODO Child\ndeadline:: 2026-12-10\nbody\n'
    )
  })

  it('does nothing when the Node is missing', () => {
    expect(toggleAgendaRowState('## TODO Gone\n', 999)).toBeNull()
  })

  it('removes closed:: when reopening a closed DONE Task or restarting a stale one', () => {
    const closed = '## DONE Renew\ndeadline:: 2026-12-01\nclosed:: 2026-12-06\nbody\n'
    expect(toggleAgendaRowState(closed, 0)).toBe(
      '## TODO Renew\ndeadline:: 2026-12-01\nbody\n'
    )

    const stale = '## TODO Renew\nclosed:: 2026-12-06\nbody\n'
    expect(toggleAgendaRowState(stale, 0)).toBe('## DONE Renew\nbody\n')
  })
  it('refuses a stale offset when expectedTitle no longer matches', () => {
    expect(toggleAgendaRowState('## TODO Different\n', 0, 'Original')).toBeNull()
    expect(toggleAgendaRowState('## TODO Original\n', 0, 'Original')).toBe('## DONE Original\n')
  })
})

describe('setAgendaRowDeadline', () => {
  it('replaces an existing deadline in place and preserves every other byte', () => {
    const source =
      '# TODO Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-01\r\nbody line\r\n## Child\n'
    expect(setAgendaRowDeadline(source, 0, '2026-12-09')).toBe(
      '# TODO Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-09\r\nbody line\r\n## Child\n'
    )
  })

  it('joins a new deadline to the end of the existing property block', () => {
    const source = '## TODO Write\r\nid:: 7f3c\r\nbody\r\n'
    expect(setAgendaRowDeadline(source, 0, '2026-12-09')).toBe(
      '## TODO Write\r\nid:: 7f3c\r\ndeadline:: 2026-12-09\r\nbody\r\n'
    )
  })

  it('writes directly under the heading when there is no property block', () => {
    expect(setAgendaRowDeadline('## TODO Write\nbody\n', 0, '2026-12-09')).toBe(
      '## TODO Write\ndeadline:: 2026-12-09\nbody\n'
    )
    expect(setAgendaRowDeadline('## TODO Write', 0, '2026-12-09')).toBe(
      '## TODO Write\ndeadline:: 2026-12-09'
    )
  })

  it('promotes a stateless dated Node to TODO when setting a deadline', () => {
    const source = '## buy milk\ndeadline:: 2026-12-10\n'
    expect(setAgendaRowDeadline(source, 0, '2026-12-09')).toBe(
      '## TODO buy milk\ndeadline:: 2026-12-09\n'
    )

    const plain = '## book idea\nbody\n'
    expect(setAgendaRowDeadline(plain, 0, '2026-12-09')).toBe(
      '## TODO book idea\ndeadline:: 2026-12-09\nbody\n'
    )
  })

  it('heals an unparseable Needs fix value in place without touching the body', () => {
    const source = '## Broken\ndeadline:: someday\nbody\n'
    expect(setAgendaRowDeadline(source, 0, '2026-12-09')).toBe(
      '## TODO Broken\ndeadline:: 2026-12-09\nbody\n'
    )
  })

  it('clears only the deadline line, leaving other properties and the body intact', () => {
    const source = '## TODO Renew\nid:: 7f3c\ndeadline:: 2026-12-01\nbody\n## Child\n'
    expect(setAgendaRowDeadline(source, 0, null)).toBe(
      '## TODO Renew\nid:: 7f3c\nbody\n## Child\n'
    )
  })

  it('returns the source unchanged when there is no deadline to clear', () => {
    const source = '## TODO Renew\nid:: 7f3c\nbody\n'
    expect(setAgendaRowDeadline(source, 0, null)).toBe(source)
  })

  it('keeps a DONE Task DONE when its deadline changes', () => {
    const source = '## DONE Renew\ndeadline:: 2026-12-01\n'
    expect(setAgendaRowDeadline(source, 0, '2026-12-09')).toBe(
      '## DONE Renew\ndeadline:: 2026-12-09\n'
    )
  })

  it('finds a nested heading by offset', () => {
    const source = '# Parent\n## TODO Child\ndeadline:: 2026-12-01\nbody\n'
    const offset = source.indexOf('## TODO')
    expect(setAgendaRowDeadline(source, offset + 3, '2026-12-09')).toBe(
      '# Parent\n## TODO Child\ndeadline:: 2026-12-09\nbody\n'
    )
  })

  it('refuses a missing Node or a stale offset that no longer matches', () => {
    expect(setAgendaRowDeadline('## TODO Renew\n', 999, '2026-12-09')).toBeNull()
    expect(setAgendaRowDeadline('## TODO Different\n', 0, '2026-12-09', 'Original')).toBeNull()
    expect(setAgendaRowDeadline('## TODO Original\n', 0, '2026-12-09', 'Original')).toBe(
      '## TODO Original\ndeadline:: 2026-12-09\n'
    )
  })

  it('re-buckets the Task when the new deadline reaches buildAgenda', () => {
    const source = '# TODO Overdue chore\ndeadline:: 2026-12-01\n'
    const edited = setAgendaRowDeadline(source, 0, '2026-12-08')
    expect(edited).toBe('# TODO Overdue chore\ndeadline:: 2026-12-08\n')

    const agenda = buildAgenda(
      [node({ title: 'Overdue chore', deadline: '2026-12-08', line: 0, offset: 0 })],
      monday
    )
    expect(agenda.sections.map((section) => section.label)).toEqual(['NEXT 7 DAYS'])
  })
})

describe('closeAgendaTask', () => {
  it('joins closed:: to the end of the property block and preserves every other byte', () => {
    const source = '## DONE Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-01\r\nbody\r\n'
    expect(closeAgendaTask(source, 0, '2026-12-08')).toBe(
      '## DONE Renew\r\nid:: 7f3c\r\ndeadline:: 2026-12-01\r\nclosed:: 2026-12-08\r\nbody\r\n'
    )
  })

  it('writes directly under the heading when there is no property block', () => {
    expect(closeAgendaTask('## DONE Renew\nbody\n', 0, '2026-12-08')).toBe(
      '## DONE Renew\nclosed:: 2026-12-08\nbody\n'
    )
  })

  it('updates an existing closed:: value in place', () => {
    const source = '## DONE Renew\nclosed:: 2026-12-06\nbody\n'
    expect(closeAgendaTask(source, 0, '2026-12-08')).toBe(
      '## DONE Renew\nclosed:: 2026-12-08\nbody\n'
    )
  })

  it('handles end of file with and without a trailing newline', () => {
    expect(closeAgendaTask('## DONE Renew\n', 0, '2026-12-08')).toBe(
      '## DONE Renew\nclosed:: 2026-12-08\n'
    )
    expect(closeAgendaTask('## DONE Renew', 0, '2026-12-08')).toBe(
      '## DONE Renew\nclosed:: 2026-12-08'
    )
  })

  it('refuses a Node that is missing, not DONE, or mismatched by expectedTitle', () => {
    expect(closeAgendaTask('## TODO Renew\n', 0, '2026-12-08')).toBeNull()
    expect(closeAgendaTask('## DONE Renew\n', 999, '2026-12-08')).toBeNull()
    expect(closeAgendaTask('## DONE Other\n', 0, '2026-12-08', 'Renew')).toBeNull()
    expect(closeAgendaTask('## DONE Renew\n', 0, '2026-12-08', 'Renew')).toBe(
      '## DONE Renew\nclosed:: 2026-12-08\n'
    )
  })

  it('finds the heading that contains the offset', () => {
    const source = '# Parent\n## DONE Child\nbody\n'
    const offset = source.indexOf('## DONE')
    expect(closeAgendaTask(source, offset + 3, '2026-12-08')).toBe(
      '# Parent\n## DONE Child\nclosed:: 2026-12-08\nbody\n'
    )
  })
})
