import { describe, expect, it } from 'vitest'
import { outlineHeadings } from '../../src/shared/markdown'

const source = 'Intro\n# One\nbody\n## Child\nchild body\n# Two\ntail\n'

describe('outlineHeadings', () => {
  it('reports each structural heading with the offsets of its line and subtree', () => {
    expect(
      outlineHeadings(source).map(({ level, title, from, lineEnd, hashEnd, foldFrom, foldTo }) => ({
        level,
        title,
        from,
        lineEnd,
        hashEnd,
        foldFrom,
        foldTo
      }))
    ).toEqual([
      { level: 1, title: 'One', from: 6, lineEnd: 11, hashEnd: 7, foldFrom: 11, foldTo: 36 },
      {
        level: 2,
        title: 'Child',
        from: 17,
        lineEnd: 25,
        hashEnd: 19,
        foldFrom: 25,
        foldTo: 36
      },
      { level: 1, title: 'Two', from: 37, lineEnd: 42, hashEnd: 38, foldFrom: 42, foldTo: 47 }
    ])
  })

  it('closes a subtree at the next same-or-higher heading, not at any heading', () => {
    const [parent, child] = outlineHeadings(source)
    expect(parent?.foldTo).toBe(child?.foldTo)
  })

  it('folds a body that is only a blank line', () => {
    const [heading] = outlineHeadings('# A\n\n# B\n')
    expect(heading).toMatchObject({ foldFrom: 3, foldTo: 4 })
  })

  it('gives a heading with nothing beneath it no fold', () => {
    const [first, second] = outlineHeadings('# A\n# B\ntail\n')
    expect(first?.foldFrom).toBeNull()
    expect(second?.foldFrom).not.toBeNull()
  })

  it('does not fold when the only thing beneath a heading is its own newline', () => {
    const [only] = outlineHeadings('# A\n')
    expect(only?.foldFrom).toBeNull()
  })

  it('ignores fenced code, front matter and lines that only look like headings', () => {
    const document = [
      '---',
      'title: not a heading',
      '---',
      '# Real',
      '```md',
      '# Fenced',
      '```',
      '####### Seven hashes',
      'Setext',
      '======',
      '# Body text, not a heading',
      ''
    ].join('\n')

    expect(outlineHeadings(document).map((heading) => heading.title)).toEqual([
      'Real',
      'Body text, not a heading'
    ])
  })

  it('keeps offsets right across CRLF line endings', () => {
    const [heading] = outlineHeadings('# One\r\nbody\r\n')
    expect(heading).toMatchObject({ from: 0, lineEnd: 5, hashEnd: 1, foldFrom: 5, foldTo: 11 })
  })

  it('keeps an indented heading offset at the start of its line', () => {
    const [heading] = outlineHeadings('   ## Indented\nbody\n')
    expect(heading).toMatchObject({ from: 0, lineEnd: 14, hashEnd: 5, foldFrom: 14 })
  })

  it('ends the last subtree at the end of a file with no trailing newline', () => {
    const [heading] = outlineHeadings('# A\nbody')
    expect(heading?.foldTo).toBe(8)
  })
})
