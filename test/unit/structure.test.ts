import { describe, expect, it } from 'vitest'
import {
  applyEdits,
  demoteNode,
  moveNode,
  newSibling,
  promoteNode,
  type StructuralResult
} from '../../src/renderer/src/structure'

function applied(
  source: string,
  result: StructuralResult
): { text: string; selection: number } {
  if (result === null || result.kind !== 'edit') {
    throw new Error(`expected an edit, got ${JSON.stringify(result)}`)
  }
  return { text: applyEdits(source, result.changes), selection: result.selection }
}

/** Put the caret just after `needle`; the needle must be unique. */
function after(source: string, needle: string): number {
  const index = source.indexOf(needle)
  if (index === -1) throw new Error(`missing ${needle}`)
  return index + needle.length
}

describe('newSibling', () => {
  it('creates a same-level sibling beneath the whole Node', () => {
    const source = '# Project\nintro\n## Child\ndeep\n# Second\nlast\n'

    const { text, selection } = applied(source, newSibling(source, after(source, '# Project')))

    expect(text).toBe('# Project\nintro\n## Child\ndeep\n# \n# Second\nlast\n')
    expect(selection).toBe(text.indexOf('# \n') + 2)
  })

  it('creates a sibling at the end of a body instead of a soft line break', () => {
    const source = '# One\nbody\n# Two\ntail\n'

    const { text } = applied(source, newSibling(source, after(source, 'body')))

    expect(text).toBe('# One\nbody\n# \n# Two\ntail\n')
  })

  it('creates a sibling from inside a body without splitting the body', () => {
    const source = '# One\nbody text\n# Two\ntail\n'

    const { text } = applied(source, newSibling(source, after(source, 'body')))

    expect(text).toBe('# One\nbody text\n# \n# Two\ntail\n')
  })

  it('adds a line of its own at the end of a buffer with no trailing newline', () => {
    const source = '# One'

    const { text } = applied(source, newSibling(source, after(source, '# One')))

    expect(text).toBe('# One\n# ')
  })

  it('uses the document’s CRLF line ending', () => {
    const source = '# One\r\nbody\r\n# Two\r\n'

    const { text, selection } = applied(source, newSibling(source, after(source, '# One')))

    expect(text).toBe('# One\r\nbody\r\n# \r\n# Two\r\n')
    expect(text.slice(selection - 2, selection)).toBe('# ')
  })

  it('keeps the heading indentation on the new sibling', () => {
    const source = '   ## Indented\nbody\n'

    const { text } = applied(source, newSibling(source, after(source, '## Indented')))

    expect(text).toBe('   ## Indented\nbody\n   ## ')
  })
})

describe('demoteNode', () => {
  it('nests the Node under its previous sibling, subtree and body included', () => {
    const source = '# A\n# B\nbody\n# C\n'

    const { text } = applied(source, demoteNode(source, after(source, '# B')))

    expect(text).toBe('# A\n## B\nbody\n# C\n')
  })

  it('demotes every heading in the subtree so the hierarchy is unchanged', () => {
    const source = '# A\n## A1\n# B\n## B1\n'

    const { text } = applied(source, demoteNode(source, after(source, '# B')))

    expect(text).toBe('# A\n## A1\n## B\n### B1\n')
  })

  it('explains why the first child cannot be demoted', () => {
    const source = '# Parent\n## Child\n'

    const result = demoteNode(source, after(source, '## Child'))

    expect(result).toMatchObject({ kind: 'noop' })
    if (result?.kind !== 'noop') throw new Error('expected a no-op')
    expect(result.message).toMatch(/first among its siblings/i)
  })

  it('refuses to push a subtree past six levels', () => {
    const source = '# Root\n##### First\n###### Child\n##### Second\n###### Second child\n'

    const result = demoteNode(source, after(source, '##### Second'))

    expect(result).toMatchObject({ kind: 'noop' })
    if (result?.kind !== 'noop') throw new Error('expected a no-op')
    expect(result.message).toMatch(/six levels/i)
  })

  it('leaves indentation alone while adding a level', () => {
    const source = '   # A\n   # B\n'

    const { text } = applied(source, demoteNode(source, after(source, '# B')))

    expect(text).toBe('   # A\n   ## B\n')
  })
})

describe('promoteNode', () => {
  it('becomes the parent’s sibling after the parent’s whole subtree', () => {
    const source = [
      '# Parent',
      'parent body',
      '## One',
      'one body',
      '## Two',
      'two body',
      '### Two child',
      '## Three',
      'three body',
      ''
    ].join('\n')

    const { text } = applied(source, promoteNode(source, after(source, '## Two')))

    expect(text).toBe(
      [
        '# Parent',
        'parent body',
        '## One',
        'one body',
        '## Three',
        'three body',
        '# Two',
        'two body',
        '## Two child',
        ''
      ].join('\n')
    )
  })

  it('promotes the last child in place, changing only its levels', () => {
    const source = '# Parent\n## One\none\n## Two\ntwo\n'

    const { text } = applied(source, promoteNode(source, after(source, '## Two')))

    expect(text).toBe('# Parent\n## One\none\n# Two\ntwo\n')
  })

  it('reaches the parent’s level when heading levels are skipped', () => {
    const source = '# Parent\n### Child\nbody\n#### Grandchild\ndeep\n'

    const { text } = applied(source, promoteNode(source, after(source, '### Child')))

    expect(text).toBe('# Parent\n# Child\nbody\n## Grandchild\ndeep\n')
  })

  it('keeps the siblings it used to sit among with the parent when levels are skipped', () => {
    const source = '# Parent\n### One\n### Two\n### Three\n'

    const { text } = applied(source, promoteNode(source, after(source, '### Two')))

    expect(text).toBe('# Parent\n### One\n### Three\n# Two\n')
  })

  it('keeps the caret inside the promoted Node', () => {
    const source = '# Parent\n## Two\ntwo body\n'

    const { text, selection } = applied(source, promoteNode(source, after(source, '## Two')))

    expect(text).toBe('# Parent\n# Two\ntwo body\n')
    expect(text.slice(selection - 3, selection)).toBe('Two')
  })

  it('explains why a top-level Node cannot be promoted', () => {
    const source = '# A\n'

    const result = promoteNode(source, after(source, '# A'))

    expect(result).toMatchObject({ kind: 'noop' })
    if (result?.kind !== 'noop') throw new Error('expected a no-op')
    expect(result.message).toMatch(/top level/i)
  })
})

describe('moveNode', () => {
  it('moves the whole subtree above the previous sibling', () => {
    const source = '# A\na\n## A1\na1\n# B\nb\n'

    const { text } = applied(source, moveNode(source, after(source, '# B'), 'up'))

    expect(text).toBe('# B\nb\n# A\na\n## A1\na1\n')
  })

  it('moves the whole subtree below the next sibling', () => {
    const source = '# A\na\n# B\nb\n## B1\nb1\n# C\nc\n'

    const { text } = applied(source, moveNode(source, after(source, '# A'), 'down'))

    expect(text).toBe('# B\nb\n## B1\nb1\n# A\na\n# C\nc\n')
  })

  it('keeps the caret inside the moved Node', () => {
    const source = '# A\n# B\nb body\n'

    const { text, selection } = applied(source, moveNode(source, after(source, 'b body'), 'up'))

    expect(text).toBe('# B\nb body\n# A\n')
    expect(text.slice(selection - 6, selection)).toBe('b body')
  })

  it('moves property lines and body with the Node', () => {
    const source = '# A\n# B\nid:: 1\ndeadline:: 2026-12-01\nbody\n'

    const { text } = applied(source, moveNode(source, after(source, '# B'), 'up'))

    expect(text).toBe('# B\nid:: 1\ndeadline:: 2026-12-01\nbody\n# A\n')
  })

  it('explains why the first sibling cannot move up', () => {
    const source = '# A\n# B\n'

    const result = moveNode(source, after(source, '# A'), 'up')

    expect(result).toMatchObject({ kind: 'noop' })
    if (result?.kind !== 'noop') throw new Error('expected a no-op')
    expect(result.message).toMatch(/first among its siblings/i)
  })

  it('explains why the last sibling cannot move down', () => {
    const source = '# A\n# B\n'

    const result = moveNode(source, after(source, '# B'), 'down')

    expect(result).toMatchObject({ kind: 'noop' })
    if (result?.kind !== 'noop') throw new Error('expected a no-op')
    expect(result.message).toMatch(/last among its siblings/i)
  })
})
