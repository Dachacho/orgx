import { describe, expect, it } from 'vitest'
import {
  findDatePhrases,
  formatDeadline,
  parseDeadlineDate,
  parseDeadlineInput
} from '../../src/renderer/src/dates'

// The suite runs on Pacific/Kiritimati (UTC+14). These dates are local
// calendar days built with local components, so a parser that reaches for UTC
// cannot pass them.
const monday = new Date(2026, 11, 7, 10, 0)
const friday = new Date(2026, 11, 11, 23, 0)

describe('parseDeadlineInput', () => {
  it('accepts an ISO date and returns it canonically', () => {
    expect(parseDeadlineInput('2026-12-01', monday)).toBe('2026-12-01')
    expect(parseDeadlineInput('  2024-02-29  ', monday)).toBe('2024-02-29')
  })

  it('rejects impossible calendar dates instead of rolling them over', () => {
    expect(parseDeadlineInput('2026-02-30', monday)).toBeNull()
    expect(parseDeadlineInput('2025-02-29', monday)).toBeNull()
    expect(parseDeadlineInput('2026-13-01', monday)).toBeNull()
    expect(parseDeadlineInput('2026-1-1', monday)).toBeNull()
  })

  it('resolves a month and day to the next occurrence on or after today', () => {
    expect(parseDeadlineInput('dec 1', monday)).toBe('2027-12-01')
    expect(parseDeadlineInput('dec 7', monday)).toBe('2026-12-07')
    expect(parseDeadlineInput('dec 8', monday)).toBe('2026-12-08')
    expect(parseDeadlineInput('December 1st', monday)).toBe('2027-12-01')
    // Leap day resolves to the next year that actually has one.
    expect(parseDeadlineInput('feb 29', monday)).toBe('2028-02-29')
    expect(parseDeadlineInput('feb 30', monday)).toBeNull()
  })

  it('honours an explicit year on a month and day', () => {
    expect(parseDeadlineInput('dec 1, 2026', monday)).toBe('2026-12-01')
    expect(parseDeadlineInput('dec 1 2026', monday)).toBe('2026-12-01')
    expect(parseDeadlineInput('dec. 11, 2026', monday)).toBe('2026-12-11')
    expect(parseDeadlineInput('December 1st, 2027', monday)).toBe('2027-12-01')
    // An explicit year wins even when that day is already past.
    expect(parseDeadlineInput('dec 1, 2025', monday)).toBe('2025-12-01')
  })

  it('never rolls an explicit year-qualified day into another year', () => {
    expect(parseDeadlineInput('feb 29, 2026', monday)).toBeNull()
    expect(parseDeadlineInput('feb 29, 2028', monday)).toBe('2028-02-29')
  })

  it('resolves tomorrow as the next local calendar day, not the UTC day', () => {
    // At 00:30 on 7 December in UTC+14 the UTC date is still 6 December.
    const justAfterMidnight = new Date('2026-12-07T00:30:00+14:00')
    expect(justAfterMidnight.getDate()).toBe(7)
    expect(justAfterMidnight.toISOString().slice(0, 10)).toBe('2026-12-06')

    expect(parseDeadlineInput('tomorrow', justAfterMidnight)).toBe('2026-12-08')
  })

  it('resolves next weekday strictly after today', () => {
    expect(parseDeadlineInput('next friday', monday)).toBe('2026-12-11')
    expect(parseDeadlineInput('next fri', monday)).toBe('2026-12-11')
    expect(parseDeadlineInput('next Friday', monday)).toBe('2026-12-11')
    // On a Friday, "next Friday" is a week away, not today.
    expect(parseDeadlineInput('next friday', friday)).toBe('2026-12-18')
    expect(parseDeadlineInput('next monday', monday)).toBe('2026-12-14')
  })

  it('leaves anything else alone', () => {
    expect(parseDeadlineInput('', monday)).toBeNull()
    expect(parseDeadlineInput('someday', monday)).toBeNull()
    expect(parseDeadlineInput('next someday', monday)).toBeNull()
    expect(parseDeadlineInput('dec', monday)).toBeNull()
    expect(parseDeadlineInput('32 dec', monday)).toBeNull()
  })
})

describe('findDatePhrases', () => {
  it('matches a whole year-qualified phrase instead of a fragment', () => {
    expect(findDatePhrases('Tax due dec 1, 2026', monday)).toEqual([
      { index: 8, text: 'dec 1, 2026', iso: '2026-12-01' }
    ])
    expect(findDatePhrases('Tax due dec 1 2026', monday)).toEqual([
      { index: 8, text: 'dec 1 2026', iso: '2026-12-01' }
    ])
  })

  it('leaves an unsupported year form entirely literal', () => {
    expect(findDatePhrases('Tax due dec 1, 26', monday)).toEqual([])
    expect(findDatePhrases('Tax due dec 1, 20266', monday)).toEqual([])
  })

  it('still finds a bare month and day with no year attached', () => {
    expect(findDatePhrases('Tax due dec 1, thanks', monday)).toEqual([
      { index: 8, text: 'dec 1', iso: '2027-12-01' }
    ])
  })
})

describe('formatDeadline', () => {
  it('shows the short day, adding the year only when it is not this year', () => {
    expect(formatDeadline('2026-12-20', monday).label).toBe('Dec 20')
    expect(formatDeadline('2027-01-05', monday).label).toBe('Jan 5, 2027')
  })

  it('pairs overdue color with the word', () => {
    const overdue = formatDeadline('2026-12-01', monday)
    expect(overdue).toMatchObject({ label: 'Overdue · Dec 1', overdue: true, iso: '2026-12-01' })

    const today = formatDeadline('2026-12-07', monday)
    expect(today.overdue).toBe(false)
  })

  it('returns an unparseable value verbatim', () => {
    expect(formatDeadline('someday', monday)).toEqual({
      label: 'someday',
      overdue: false,
      iso: null
    })
  })

  it('canonicalises only a real ISO date', () => {
    expect(parseDeadlineDate('2026-12-01')).toBe('2026-12-01')
    expect(parseDeadlineDate('2026-02-30')).toBeNull()
    expect(parseDeadlineDate('dec 1')).toBeNull()
  })
})
