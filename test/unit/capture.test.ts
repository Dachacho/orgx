import { describe, expect, it } from 'vitest'
import { appendCaptureNode, parseCapture, taskCaptureLine } from '../../src/renderer/src/capture'

// The suite runs on Pacific/Kiritimati (UTC+14). These dates are local
// calendar days built with local components, so a UTC-based parse cannot pass.
const monday = new Date(2026, 11, 7, 10, 0)

describe('parseCapture', () => {
  it('extracts an explicit ISO date and promotes plain text to TODO', () => {
    expect(parseCapture('2026-12-20 book flights', monday)).toEqual({
      heading: 'book flights',
      state: 'TODO',
      deadline: '2026-12-20',
      badge: 'Dec 20'
    })
  })

  it('extracts a month and day, with or without a suffix or period', () => {
    expect(parseCapture('Buy milk dec 11', monday)).toEqual({
      heading: 'Buy milk',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('December 1st order flowers', monday)).toEqual({
      heading: 'order flowers',
      state: 'TODO',
      deadline: '2027-12-01',
      badge: 'Dec 1, 2027'
    })
    expect(parseCapture('dec. 11 renew domain', monday)).toEqual({
      heading: 'renew domain',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
  })

  it('extracts tomorrow and next weekday phrases', () => {
    expect(parseCapture('pay rent tomorrow', monday)).toEqual({
      heading: 'pay rent',
      state: 'TODO',
      deadline: '2026-12-08',
      badge: 'Dec 8'
    })
    expect(parseCapture('ship next friday', monday)).toEqual({
      heading: 'ship',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('ship next fri', monday)).toEqual({
      heading: 'ship',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
  })

  it('preserves an explicit TODO or DONE, with or without a date', () => {
    expect(parseCapture('TODO buy milk dec 11', monday)).toEqual({
      heading: 'buy milk',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('DONE pay rent tomorrow', monday)).toEqual({
      heading: 'pay rent',
      state: 'DONE',
      deadline: '2026-12-08',
      badge: 'Dec 8'
    })
    expect(parseCapture('TODO buy milk', monday)).toEqual({
      heading: 'buy milk',
      state: 'TODO',
      deadline: null,
      badge: null
    })
    expect(parseCapture('DONE buy milk', monday)).toEqual({
      heading: 'buy milk',
      state: 'DONE',
      deadline: null,
      badge: null
    })
    expect(parseCapture('buy milk', monday)).toEqual({
      heading: 'buy milk',
      state: null,
      deadline: null,
      badge: null
    })
  })

  it('treats lowercase state-like words as ordinary titles', () => {
    expect(parseCapture('todo buy milk', monday)).toEqual({
      heading: 'todo buy milk',
      state: null,
      deadline: null,
      badge: null
    })
    expect(parseCapture('done with the report tomorrow', monday)).toEqual({
      heading: 'done with the report',
      state: 'TODO',
      deadline: '2026-12-08',
      badge: 'Dec 8'
    })
  })

  it('cleans whitespace left behind by the extracted phrase', () => {
    expect(parseCapture('  buy   milk   dec 11  ', monday)).toEqual({
      heading: 'buy milk',
      state: 'TODO',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('dec 11 renew domain', monday)?.heading).toBe('renew domain')
  })

  it('leaves partial or impossible dates as literal text with no badge', () => {
    for (const line of ['2026-02-30 ship', 'next funday party', 'dec', 'dec 99', 'dec 111']) {
      expect(parseCapture(line, monday), line).toEqual({
        heading: line,
        state: null,
        deadline: null,
        badge: null
      })
    }
  })

  it('respects word boundaries so substrings inside words are not extracted', () => {
    expect(parseCapture('Decemberists concert', monday)).toEqual({
      heading: 'Decemberists concert',
      state: null,
      deadline: null,
      badge: null
    })
    expect(parseCapture('next fridayish drinks', monday)).toEqual({
      heading: 'next fridayish drinks',
      state: null,
      deadline: null,
      badge: null
    })
    expect(parseCapture('renew the domain', monday)).toEqual({
      heading: 'renew the domain',
      state: null,
      deadline: null,
      badge: null
    })
  })

  it('keeps dates glued to hyphens or alphanumerics literal', () => {
    for (const line of [
      'Review 2026-12-01-v2',
      'ticket-2026-12-01',
      'Trip dec 11-15',
      'v2-2026-12-01 review'
    ]) {
      expect(parseCapture(line, monday), line).toEqual({
        heading: line,
        state: null,
        deadline: null,
        badge: null
      })
    }
  })

  it('respects an explicit year on a month and day, leaving no fragments', () => {
    expect(parseCapture('Tax due dec 1, 2026', monday)).toEqual({
      heading: 'Tax due',
      state: 'TODO',
      deadline: '2026-12-01',
      badge: 'Dec 1'
    })
    expect(parseCapture('Tax due dec 1 2026', monday)).toEqual({
      heading: 'Tax due',
      state: 'TODO',
      deadline: '2026-12-01',
      badge: 'Dec 1'
    })
    expect(parseCapture('Renew lease dec 1, 2027', monday)).toEqual({
      heading: 'Renew lease',
      state: 'TODO',
      deadline: '2027-12-01',
      badge: 'Dec 1, 2027'
    })
  })

  it('keeps a partially understood year-qualified phrase literal', () => {
    expect(parseCapture('Tax due dec 1, 26', monday)).toEqual({
      heading: 'Tax due dec 1, 26',
      state: null,
      deadline: null,
      badge: null
    })
  })

  it('returns null for whitespace, a bare state, or date-only input', () => {
    expect(parseCapture('', monday)).toBeNull()
    expect(parseCapture('   ', monday)).toBeNull()
    expect(parseCapture('tomorrow', monday)).toBeNull()
    expect(parseCapture('  dec 11  ', monday)).toBeNull()
    expect(parseCapture('TODO', monday)).toBeNull()
    expect(parseCapture('DONE', monday)).toBeNull()
    expect(parseCapture('TODO tomorrow', monday)).toBeNull()
  })
})

describe('taskCaptureLine', () => {
  it('promises a Task for plain text and keeps an explicit DONE', () => {
    expect(taskCaptureLine('buy milk', monday)).toBe('TODO buy milk')
    expect(taskCaptureLine('DONE ship it', monday)).toBe('DONE ship it')
  })

  it('leaves a date phrase for the capture parser to lift into deadline::', () => {
    const line = taskCaptureLine('pay rent tomorrow', monday)
    expect(line).toBe('pay rent tomorrow')
    expect(appendCaptureNode('', line!, monday)).toBe('# TODO pay rent\ndeadline:: 2026-12-08\n')
  })

  it('writes nothing for blank, bare State or date-only lines', () => {
    expect(taskCaptureLine('  ', monday)).toBeNull()
    expect(taskCaptureLine('TODO', monday)).toBeNull()
    expect(taskCaptureLine('tomorrow', monday)).toBeNull()
  })
})

describe('appendCaptureNode', () => {
  it('writes a TODO Node with its deadline when the line carries a date', () => {
    expect(appendCaptureNode('', 'Buy milk dec 11', monday)).toBe(
      '# TODO Buy milk\ndeadline:: 2026-12-11\n'
    )
  })

  it('keeps an explicit TODO / DONE and writes an undated Task or plain Node', () => {
    expect(appendCaptureNode('', 'TODO buy milk', monday)).toBe('# TODO buy milk\n')
    expect(appendCaptureNode('', 'DONE buy milk', monday)).toBe('# DONE buy milk\n')
    expect(appendCaptureNode('', 'DONE pay rent tomorrow', monday)).toBe(
      '# DONE pay rent\ndeadline:: 2026-12-08\n'
    )
    expect(appendCaptureNode('', 'book idea about outlines', monday)).toBe(
      '# book idea about outlines\n'
    )
  })

  it('adds one blank line without reformatting existing bytes', () => {
    expect(appendCaptureNode('# A', 'Buy milk', monday)).toBe('# A\n\n# Buy milk\n')
    expect(appendCaptureNode('# A\n', 'Buy milk', monday)).toBe('# A\n\n# Buy milk\n')
    expect(appendCaptureNode('# A\n\n', 'Buy milk', monday)).toBe('# A\n\n# Buy milk\n')
    expect(appendCaptureNode('# A\n\n# B\n', 'Buy milk', monday)).toBe(
      '# A\n\n# B\n\n# Buy milk\n'
    )
  })

  it('writes a TODO Node with a year-qualified month and day deadline', () => {
    expect(appendCaptureNode('', 'Tax due dec 1, 2026', monday)).toBe(
      '# TODO Tax due\ndeadline:: 2026-12-01\n'
    )
  })

  it('keeps CRLF line endings', () => {
    expect(appendCaptureNode('# A\r\n', 'Buy milk dec 11', monday)).toBe(
      '# A\r\n\r\n# TODO Buy milk\r\ndeadline:: 2026-12-11\r\n'
    )
  })

  it('writes nothing for whitespace or date-only input', () => {
    expect(appendCaptureNode('# A\n', '   ', monday)).toBeNull()
    expect(appendCaptureNode('# A\n', 'tomorrow', monday)).toBeNull()
  })
})
