import { describe, expect, it } from 'vitest'
import { appendCaptureNode, parseCapture } from '../../src/renderer/src/capture'

// The suite runs on Pacific/Kiritimati (UTC+14). These dates are local
// calendar days built with local components, so a UTC-based parse cannot pass.
const monday = new Date(2026, 11, 7, 10, 0)

describe('parseCapture', () => {
  it('extracts an explicit ISO date and strips it from the heading', () => {
    expect(parseCapture('2026-12-20 book flights', monday)).toEqual({
      heading: 'book flights',
      deadline: '2026-12-20',
      badge: 'Dec 20'
    })
  })

  it('extracts a month and day, with or without a suffix or period', () => {
    expect(parseCapture('Buy milk dec 11', monday)).toEqual({
      heading: 'Buy milk',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('December 1st order flowers', monday)).toEqual({
      heading: 'order flowers',
      deadline: '2027-12-01',
      badge: 'Dec 1, 2027'
    })
    expect(parseCapture('dec. 11 renew domain', monday)).toEqual({
      heading: 'renew domain',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
  })

  it('extracts tomorrow and next weekday phrases', () => {
    expect(parseCapture('pay rent tomorrow', monday)).toEqual({
      heading: 'pay rent',
      deadline: '2026-12-08',
      badge: 'Dec 8'
    })
    expect(parseCapture('ship next friday', monday)).toEqual({
      heading: 'ship',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('ship next fri', monday)).toEqual({
      heading: 'ship',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
  })

  it('keeps a typed TODO and never invents one', () => {
    expect(parseCapture('TODO buy milk dec 11', monday)).toEqual({
      heading: 'TODO buy milk',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('buy milk', monday)).toEqual({
      heading: 'buy milk',
      deadline: null,
      badge: null
    })
  })

  it('cleans whitespace left behind by the extracted phrase', () => {
    expect(parseCapture('  buy   milk   dec 11  ', monday)).toEqual({
      heading: 'buy milk',
      deadline: '2026-12-11',
      badge: 'Dec 11'
    })
    expect(parseCapture('dec 11 renew domain', monday)?.heading).toBe('renew domain')
  })

  it('leaves partial or impossible dates as literal text with no badge', () => {
    for (const line of ['2026-02-30 ship', 'next funday party', 'dec', 'dec 99', 'dec 111']) {
      expect(parseCapture(line, monday), line).toEqual({
        heading: line,
        deadline: null,
        badge: null
      })
    }
  })

  it('respects word boundaries so substrings inside words are not extracted', () => {
    expect(parseCapture('Decemberists concert', monday)).toEqual({
      heading: 'Decemberists concert',
      deadline: null,
      badge: null
    })
    expect(parseCapture('next fridayish drinks', monday)).toEqual({
      heading: 'next fridayish drinks',
      deadline: null,
      badge: null
    })
    expect(parseCapture('renew the domain', monday)).toEqual({
      heading: 'renew the domain',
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
        deadline: null,
        badge: null
      })
    }
  })

  it('returns null for whitespace or date-only input instead of an empty heading', () => {
    expect(parseCapture('', monday)).toBeNull()
    expect(parseCapture('   ', monday)).toBeNull()
    expect(parseCapture('tomorrow', monday)).toBeNull()
    expect(parseCapture('  dec 11  ', monday)).toBeNull()
  })
})

describe('appendCaptureNode', () => {
  it('starts an empty Daily Document with the heading and deadline', () => {
    expect(appendCaptureNode('', 'Buy milk dec 11', monday)).toBe(
      '# Buy milk\ndeadline:: 2026-12-11\n'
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

  it('keeps CRLF line endings', () => {
    expect(appendCaptureNode('# A\r\n', 'Buy milk dec 11', monday)).toBe(
      '# A\r\n\r\n# Buy milk\r\ndeadline:: 2026-12-11\r\n'
    )
  })

  it('writes nothing for whitespace or date-only input', () => {
    expect(appendCaptureNode('# A\n', '   ', monday)).toBeNull()
    expect(appendCaptureNode('# A\n', 'tomorrow', monday)).toBeNull()
  })
})
