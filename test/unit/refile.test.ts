import { describe, expect, it } from 'vitest'
import {
  extractNode,
  insertExtractedNode,
  moveNodeWithinDocument,
  planNodeInsertion,
  REFILE_DEPTH_MESSAGE,
  REFILE_PREAMBLE_MESSAGE,
  REFILE_SELF_MESSAGE
} from '../../src/shared/refile'
import { applyTextEdits } from '../../src/shared/properties'

const SOURCE = [
  '# TODO Renew the domain',
  'id:: 7f3c1e2a',
  'deadline:: 2026-12-01',
  'closed:: 2026-11-20',
  'Porkbun invoice came through.',
  '## Child heading',
  'child body',
  '### Grandchild',
  'deep body',
  '# Other',
  'other body',
  ''
].join('\n')

/** Put the caret just after `needle`; the needle must be unique. */
function after(source: string, needle: string): number {
  const index = source.indexOf(needle)
  if (index === -1) throw new Error(`missing ${needle}`)
  return index + needle.length
}

function extracted(source: string, position: number) {
  const result = extractNode(source, position)
  if (result.kind !== 'extracted') throw new Error(`expected extraction, got ${JSON.stringify(result)}`)
  return result.node
}

function inserted(destination: string, nodeText: string, parent: string): string {
  const result = insertExtractedNode(destination, nodeText, parent)
  if (result.kind !== 'inserted') throw new Error(`expected insertion, got ${JSON.stringify(result)}`)
  return result.text
}

describe('extractNode', () => {
  it('takes the heading, every Property, the body and all descendants', () => {
    const node = extracted(SOURCE, after(SOURCE, 'Porkbun'))

    expect(node.text).toBe(
      [
        '# TODO Renew the domain',
        'id:: 7f3c1e2a',
        'deadline:: 2026-12-01',
        'closed:: 2026-11-20',
        'Porkbun invoice came through.',
        '## Child heading',
        'child body',
        '### Grandchild',
        'deep body',
        ''
      ].join('\n')
    )
    expect(node.level).toBe(1)
    expect(node.deepestLevel).toBe(3)
    expect(node.headingPath).toBe('Renew the domain')
  })

  it('refuses preamble text rather than guessing a Node', () => {
    const result = extractNode('intro words\n# A\n', after('intro words\n', 'words'))

    expect(result).toEqual({ kind: 'refused', message: REFILE_PREAMBLE_MESSAGE })
  })

  it('keeps a last Node with no trailing newline byte-exact', () => {
    const source = '# A\na\n# B\nb'
    const node = extracted(source, after(source, 'b'))

    expect(node.text).toBe('# B\nb')
    expect(node.start).toBe('# A\na\n'.length)
  })

  it('lands the caret where the subtree began after removal', () => {
    const position = after(SOURCE, 'Porkbun')
    const node = extracted(SOURCE, position)

    expect(node.caretAfterRemoval).toBe(node.start)
    const remainder = SOURCE.slice(0, node.start) + SOURCE.slice(node.end)
    expect(remainder).toBe('# Other\nother body\n')
  })
})

describe('insertExtractedNode', () => {
  it('places a moved subtree at the Document root and makes it level 1', () => {
    const node = extracted(SOURCE, after(SOURCE, 'Porkbun'))
    const destination = '# Existing\nbody\n'

    const text = inserted(destination, node.text, '')

    expect(text).toBe(
      [
        '# Existing',
        'body',
        '# TODO Renew the domain',
        'id:: 7f3c1e2a',
        'deadline:: 2026-12-01',
        'closed:: 2026-11-20',
        'Porkbun invoice came through.',
        '## Child heading',
        'child body',
        '### Grandchild',
        'deep body',
        ''
      ].join('\n')
    )
  })

  it('normalises a level-3 subtree under a level-1 destination heading', () => {
    const nodeText = '### First\nbody\n#### Child\nchild body\n'

    const text = inserted('# Project\nproject body\n', nodeText, 'Project')

    expect(text).toBe(
      '# Project\nproject body\n## First\nbody\n### Child\nchild body\n'
    )
  })

  it('appends as the last child after the target’s whole subtree', () => {
    const destination = [
      '# Project',
      'project body',
      '## Existing child',
      'child body',
      '# Next',
      'next body',
      ''
    ].join('\n')

    const text = inserted(destination, '## Moved\nmoved body\n', 'Project')

    expect(text).toBe(
      [
        '# Project',
        'project body',
        '## Existing child',
        'child body',
        '## Moved',
        'moved body',
        '# Next',
        'next body',
        ''
      ].join('\n')
    )
  })

  it('refuses a move that would nest deeper than six levels', () => {
    const nodeText = '# Moved\n## Child\n### Grandchild\n'
    const destination = '# One\n## Two\n### Three\n#### Four\n##### Five\n'

    const result = planNodeInsertion(destination, nodeText, 'One › Two › Three › Four › Five')

    expect(result).toEqual({ kind: 'refused', message: REFILE_DEPTH_MESSAGE })
  })

  it('adds the missing line break at the end of a destination without one', () => {
    const text = inserted('# Existing\nbody', '# Moved\nmoved body', '')

    expect(text).toBe('# Existing\nbody\n# Moved\nmoved body')
  })

  it('adds a trailing line break before an existing sibling heading', () => {
    const destination = '# Project\n## First\nbody\n# Next\n'

    const text = inserted(destination, '## Moved\nbody', 'Project')

    expect(text).toBe('# Project\n## First\nbody\n## Moved\nbody\n# Next\n')
  })

  it('matches the destination’s CRLF line ending', () => {
    const destination = '# Existing\r\nbody\r\n'

    const text = inserted(destination, '# Moved\nbody\n', '')

    expect(text).toBe('# Existing\r\nbody\r\n# Moved\r\nbody\r\n')
  })

  it('refuses a target heading that is no longer in the destination', () => {
    const result = insertExtractedNode('# Existing\n', '# Moved\n', 'Missing')

    expect(result).toMatchObject({ kind: 'refused' })
    if (result.kind !== 'refused') throw new Error('expected a refusal')
    expect(result.message).toMatch(/no longer in the Document/i)
  })
})

describe('moveNodeWithinDocument', () => {
  it('moves a Node to the end of its own Document as one edit', () => {
    const source = '# A\na body\n# B\nb body\n# C\nc body\n'
    const caret = after(source, 'b body')

    const move = moveNodeWithinDocument(source, caret, '')
    if (move.kind !== 'edit') throw new Error('expected an edit')

    const text = applyTextEdits(source, move.changes)
    expect(text).toBe('# A\na body\n# C\nc body\n# B\nb body\n')
    expect(text.slice(move.selection - 6, move.selection)).toBe('b body')
  })

  it('moves a Node under another Node with levels re-based', () => {
    const source = '# A\na body\n## Target\ntarget body\n# B\nb body\n'

    const move = moveNodeWithinDocument(source, after(source, 'b body'), 'A › Target')
    if (move.kind !== 'edit') throw new Error('expected an edit')

    expect(applyTextEdits(source, move.changes)).toBe(
      '# A\na body\n## Target\ntarget body\n### B\nb body\n'
    )
  })

  it('refuses the Node itself', () => {
    const source = '# A\na body\n'

    expect(moveNodeWithinDocument(source, after(source, 'a body'), 'A')).toEqual({
      kind: 'refused',
      message: REFILE_SELF_MESSAGE
    })
  })

  it('refuses one of its own descendants', () => {
    const source = '# A\na body\n## Child\nchild body\n'

    expect(moveNodeWithinDocument(source, after(source, 'a body'), 'A › Child')).toEqual({
      kind: 'refused',
      message: REFILE_SELF_MESSAGE
    })
  })

  it('handles a last Node with no trailing newline', () => {
    const source = '# A\na body\n# B\nb body'
    const move = moveNodeWithinDocument(source, after(source, 'b body'), '')
    if (move.kind !== 'edit') throw new Error('expected an edit')

    expect(applyTextEdits(source, move.changes)).toBe('# A\na body\n# B\nb body')
  })
})
