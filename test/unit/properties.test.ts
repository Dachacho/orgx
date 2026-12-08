import { describe, expect, it } from 'vitest'
import { headingAtOffset, outlineHeadings } from '../../src/shared/markdown'
import {
  applyTextEdits,
  propertyLine,
  readPropertyBlock,
  removeProperty,
  setProperty,
  stateToggleEdits
} from '../../src/shared/properties'

describe('properties', () => {
  it('reads only the contiguous property block directly under a heading', () => {
    const source = '# TODO Task\nid:: abc\ndeadline:: 2026-12-08\n\nlater:: ignored\n'
    const heading = outlineHeadings(source)[0]!
    const block = readPropertyBlock(source, heading)

    expect(block.properties.map((line) => line.key)).toEqual(['id', 'deadline'])
    expect(propertyLine(source, heading, 'later')).toBeNull()
  })

  it('inserts, updates in place, and removes properties across CRLF and EOF shapes', () => {
    const crlf = '# DONE A\r\nid:: 1\r\nbody\r\n'
    const crlfHeading = outlineHeadings(crlf)[0]!
    const added = applyTextEdits(crlf, setProperty(crlf, crlfHeading, 'closed', '2026-12-08'))
    expect(added).toBe('# DONE A\r\nid:: 1\r\nclosed:: 2026-12-08\r\nbody\r\n')

    const updatedHeading = outlineHeadings(added)[0]!
    expect(setProperty(added, updatedHeading, 'closed', '2026-12-08')).toEqual([])
    const replaced = applyTextEdits(added, setProperty(added, updatedHeading, 'closed', '2026-12-09'))
    expect(replaced).toBe('# DONE A\r\nid:: 1\r\nclosed:: 2026-12-09\r\nbody\r\n')

    const removedHeading = outlineHeadings(replaced)[0]!
    const removal = removeProperty(replaced, removedHeading, 'closed')
    expect(removal).not.toBeNull()
    expect(applyTextEdits(replaced, [removal!])).toBe(crlf)

    // EOF without a trailing newline stays without one; with one keeps one.
    const noEol = '# DONE EOF'
    expect(applyTextEdits(noEol, setProperty(noEol, outlineHeadings(noEol)[0]!, 'closed', '2026-12-08'))).toBe(
      '# DONE EOF\nclosed:: 2026-12-08'
    )
    const withEol = '# DONE EOF\n'
    expect(
      applyTextEdits(withEol, setProperty(withEol, outlineHeadings(withEol)[0]!, 'closed', '2026-12-08'))
    ).toBe('# DONE EOF\nclosed:: 2026-12-08\n')
  })

  it('throws on overlapping edits in applyTextEdits', () => {
    expect(() =>
      applyTextEdits('abcdef', [
        { from: 1, to: 4, insert: 'X' },
        { from: 3, to: 5, insert: 'Y' }
      ])
    ).toThrow(/overlapping edits/)
  })

  it('toggles state and removes closed:: in one non-overlapping edit set', () => {
    const closed = '## DONE Ship\nclosed:: 2026-12-08\nbody\n'
    const edits = stateToggleEdits(closed, outlineHeadings(closed)[0]!)
    expect(edits).not.toBeNull()
    expect(applyTextEdits(closed, edits!)).toBe('## TODO Ship\nbody\n')

    const bare = '## Plain\n'
    const promoted = stateToggleEdits(bare, outlineHeadings(bare)[0]!)
    expect(applyTextEdits(bare, promoted!)).toBe('## TODO Plain\n')
  })

  it('finds a heading from any offset on its line', () => {
    const source = '# First\nbody\n## Second\n'
    const headings = outlineHeadings(source)
    const secondOffset = source.indexOf('## Second')
    expect(headingAtOffset(headings, secondOffset)?.title).toBe('Second')
    expect(headingAtOffset(headings, secondOffset + 5)?.title).toBe('Second')
    expect(headingAtOffset(headings, source.indexOf('body'))).toBeNull()
  })
})
