import { describe, expect, it } from 'vitest'
import { continueList } from '../../src/shared/lists'

function applied(source: string, position: number): string | null {
  const edit = continueList(source, position)
  if (edit === null) return null
  return source.slice(0, edit.from) + edit.insert + source.slice(edit.to)
}

describe('list continuation', () => {
  it('continues a dash bullet at the end of the item', () => {
    const source = '- first'
    expect(continueList(source, source.length)).toEqual({
      from: 7,
      to: 7,
      insert: '\n- ',
      selection: 10
    })
    expect(applied(source, source.length)).toBe('- first\n- ')
  })

  it('continues an asterisk bullet', () => {
    expect(applied('* first', 7)).toBe('* first\n* ')
  })

  it('keeps indentation on a nested bullet', () => {
    const source = '  - first'
    expect(applied(source, source.length)).toBe('  - first\n  - ')
  })

  it('increments an ordered list and grows past nine', () => {
    expect(applied('1. first', 8)).toBe('1. first\n2. ')
    expect(applied('9. ninth', 8)).toBe('9. ninth\n10. ')
  })

  it('keeps the same whitespace after the marker', () => {
    expect(applied('-   spaced', 10)).toBe('-   spaced\n-   ')
  })

  it('clears an empty dash marker instead of leaving a dangling bullet', () => {
    expect(continueList('- ', 2)).toEqual({
      from: 0,
      to: 2,
      insert: '',
      selection: 0
    })
  })

  it('clears an empty indented or ordered marker with the whole line', () => {
    expect(applied('  * ', 4)).toBe('')
    expect(applied('1. ', 3)).toBe('')
  })

  it('splits a mid-line item and continues the marker', () => {
    expect(applied('- first second', 7)).toBe('- first\n-  second')
  })

  it('leaves plain text, headings and thematic breaks alone', () => {
    expect(continueList('plain text', 10)).toBeNull()
    expect(continueList('## heading', 10)).toBeNull()
    expect(continueList('---', 3)).toBeNull()
    expect(continueList('-no space', 9)).toBeNull()
  })

  it('does not continue a marker inside a fenced code block', () => {
    const source = ['```', '- item', '```', ''].join('\n')
    expect(continueList(source, source.indexOf('- item') + 2)).toBeNull()
  })

  it('does not fire with the caret inside the marker itself', () => {
    expect(continueList('- item', 1)).toBeNull()
  })

  it('uses the buffer terminator for CRLF documents', () => {
    expect(applied('- first\r\n', 7)).toBe('- first\r\n- \r\n')
  })
})
