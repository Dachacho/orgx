import { describe, expect, it } from 'vitest'
import {
  composeDocumentText,
  fileName,
  formatCalendarDay,
  isDailyFilename,
  needsTitleProperty,
  normalizeDisplayTitle,
  previewTitle,
  resolveDocumentTitle,
  sanitizeTitle,
  splitDocumentTitle,
  titleFromFilename,
  uniqueDocumentTitle
} from '../../src/shared/filename'

describe('sanitizeTitle', () => {
  it('replaces every unsafe filename character with a dash', () => {
    expect(sanitizeTitle('a/b')).toBe('a-b')
    expect(sanitizeTitle('a\\b')).toBe('a-b')
    expect(sanitizeTitle('a:b')).toBe('a-b')
    expect(sanitizeTitle('a*b')).toBe('a-b')
    expect(sanitizeTitle('a?b')).toBe('a-b')
    expect(sanitizeTitle('a"b')).toBe('a-b')
    expect(sanitizeTitle('a<b>c|d')).toBe('a-b-c-d')
  })

  it('replaces control characters', () => {
    expect(sanitizeTitle('a\u0000b')).toBe('a-b')
    expect(sanitizeTitle('a\tb')).toBe('a-b')
    expect(sanitizeTitle('a\u007fb')).toBe('a-b')
  })

  it('collapses runs of dashes into one', () => {
    expect(sanitizeTitle('a//b')).toBe('a-b')
    expect(sanitizeTitle('a / b')).toBe('a - b')
    expect(sanitizeTitle('a---b')).toBe('a-b')
  })

  it('trims leading dots and spaces and trailing whitespace or dashes', () => {
    expect(sanitizeTitle('  .hidden')).toBe('hidden')
    expect(sanitizeTitle('...note')).toBe('note')
    expect(sanitizeTitle('note   ')).toBe('note')
    expect(sanitizeTitle('What is this?')).toBe('What is this')
    expect(sanitizeTitle('Why???')).toBe('Why')
  })

  it('keeps ordinary titles untouched', () => {
    expect(sanitizeTitle('Renew the domain')).toBe('Renew the domain')
    expect(sanitizeTitle('well-being')).toBe('well-being')
    expect(sanitizeTitle('2026-12-07')).toBe('2026-12-07')
  })

  it('can sanitize down to nothing', () => {
    expect(sanitizeTitle('///')).toBe('')
    expect(sanitizeTitle('   ')).toBe('')
  })
})

describe('previewTitle', () => {
  it('sanitizes live but keeps a trailing space while typing', () => {
    expect(previewTitle('My/')).toBe('My-')
    expect(previewTitle('My ')).toBe('My ')
    expect(previewTitle('My Note')).toBe('My Note')
  })
})

describe('daily Document detection', () => {  it('recognises exactly YYYY-MM-DD.md', () => {
    expect(isDailyFilename('2026-12-07.md')).toBe(true)
    expect(isDailyFilename('1999-01-01.md')).toBe(true)
    expect(isDailyFilename('2026-12-7.md')).toBe(false)
    expect(isDailyFilename('2026-12-07.txt')).toBe(false)
    expect(isDailyFilename('2026-12-07.md.md')).toBe(false)
    expect(isDailyFilename('notes.md')).toBe(false)
  })

  it('reads a title and a filename out of a path', () => {
    expect(fileName('/tmp/ws/Notes.md')).toBe('Notes.md')
    expect(fileName('C:\\ws\\Notes.md')).toBe('Notes.md')
    expect(titleFromFilename('2026-12-07.md')).toBe('2026-12-07')
    expect(titleFromFilename('Notes.MD')).toBe('Notes')
  })
})

describe('uniqueDocumentTitle', () => {
  it('falls back to Untitled for a blank title', () => {
    expect(uniqueDocumentTitle('', () => false)).toBe('Untitled')
  })

  it('numbers an Untitled Document rather than clobbering', () => {
    const taken = new Set(['Untitled.md', 'Untitled 2.md'])
    expect(uniqueDocumentTitle('', (name) => taken.has(name))).toBe('Untitled 3')
  })

  it('numbers any preferred title that is already on disk', () => {
    const taken = new Set(['Plan.md', 'Plan 2.md'])
    expect(uniqueDocumentTitle('Plan', (name) => taken.has(name))).toBe('Plan 3')
  })

  it('uses the sanitized form when checking for collisions', () => {
    const taken = new Set(['a-b.md'])
    expect(uniqueDocumentTitle('a/b', (name) => taken.has(name))).toBe('a-b 2')
  })
})

describe('formatCalendarDay', () => {
  it('uses local calendar parts, not UTC', () => {
    expect(formatCalendarDay(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07')
    expect(formatCalendarDay(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01')
  })
})

describe('display Title and title:: property', () => {
  it('keeps punctuation like ? and : in display Titles', () => {
    expect(normalizeDisplayTitle('  What is this?  ')).toBe('What is this?')
    expect(normalizeDisplayTitle('2026: Q4 / Plan?')).toBe('2026: Q4 / Plan?')
    expect(needsTitleProperty('What is this?', 'What is this')).toBe(true)
    expect(needsTitleProperty('Roadmap', 'Roadmap')).toBe(false)
  })

  it('leaves files without title:: byte-identical', () => {
    const raw = '# Heading\nbody\n'
    expect(splitDocumentTitle(raw)).toEqual({ title: null, body: raw })
    expect(composeDocumentText(null, raw)).toBe(raw)
  })

  it('round-trips a line-1 title:: property cleanly', () => {
    const body = '# Heading\nbody\n'
    const composed = composeDocumentText('What is this?', body)
    expect(composed).toBe('title:: What is this?\n\n# Heading\nbody\n')
    expect(splitDocumentTitle(composed)).toEqual({ title: 'What is this?', body })
    expect(resolveDocumentTitle('/ws/What is this.md', composed)).toBe('What is this?')
  })

  it('handles an empty body with title::', () => {
    const composed = composeDocumentText('Why?', '')
    expect(composed).toBe('title:: Why?\n')
    expect(splitDocumentTitle(composed)).toEqual({ title: 'Why?', body: '' })
  })
})
