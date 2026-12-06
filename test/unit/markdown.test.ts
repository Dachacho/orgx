import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { findDuplicateIds, parse, serialise } from '../../src/shared/markdown'

const corpus = fileURLToPath(new URL('../fixtures/corpus/', import.meta.url))
const fixtures = readdirSync(corpus)
  .filter((name) => name.endsWith('.md'))
  .sort()

describe('round-trip', () => {
  it('has a corpus covering the constructs in the ticket', () => {
    expect(fixtures).toEqual(
      expect.arrayContaining([
        'crlf.md',
        'emoji-cjk.md',
        'fenced-code.md',
        'front-matter.md',
        'html-block.md',
        'no-trailing-newline.md',
        'setext.md',
        'seven-hashes.md',
        'tabs.md',
        'trailing-whitespace.md'
      ])
    )
  })

  it.each(fixtures)('%s survives parse then serialise byte for byte', (name) => {
    const source = readFileSync(join(corpus, name), 'utf8')
    expect(serialise(parse(source))).toBe(source)
  })
})

describe('parse', () => {
  it('makes an ATX heading a Node with its body', () => {
    const document = parse('# Title\n\nBody\n')

    expect(document.preamble).toBe('')
    expect(document.nodes).toHaveLength(1)
    expect(document.nodes[0]).toMatchObject({
      level: 1,
      state: null,
      title: 'Title',
      properties: [],
      body: '\nBody\n',
      children: []
    })
  })

  it('keeps text before the first heading as the preamble', () => {
    const document = parse('before\n# First\nbody\n')

    expect(document.preamble).toBe('before\n')
    expect(document.nodes[0]?.title).toBe('First')
  })

  it('reads state from the heading line and leaves the rest as the title', () => {
    const document = parse('## TODO Renew the domain\n')

    expect(document.nodes[0]).toMatchObject({ state: 'TODO', title: 'Renew the domain' })
  })

  it('reads DONE, and leaves a word that merely starts with a state in the title', () => {
    expect(parse('## DONE Shipped\n').nodes[0]).toMatchObject({ state: 'DONE', title: 'Shipped' })
    expect(parse('## TODOs are not state\n').nodes[0]).toMatchObject({
      state: null,
      title: 'TODOs are not state'
    })
  })

  it('nests a deeper heading as a child and closes it at the next same-or-higher heading', () => {
    const document = parse('# Parent\nparent body\n## Child\nchild body\n# Sibling\n')
    const [parent, sibling] = document.nodes

    expect(document.nodes).toHaveLength(2)
    expect(parent?.children).toHaveLength(1)
    expect(parent?.children[0]).toMatchObject({
      level: 2,
      title: 'Child',
      body: 'child body\n'
    })
    expect(sibling).toMatchObject({ level: 1, title: 'Sibling', body: '' })
  })

  it('reads recognised and unknown properties directly under the heading', () => {
    const document = parse(
      '## Node\nid:: abc123\ndeadline:: 2026-12-01\ncustom:: kept\n\nbody\n'
    )
    const node = document.nodes[0]

    expect(node?.properties.map((property) => [property.key, property.value])).toEqual([
      ['id', 'abc123'],
      ['deadline', '2026-12-01'],
      ['custom', 'kept']
    ])
    expect(node?.body).toBe('\nbody\n')
  })

  it('treats a property-looking line after body text as body, not a property', () => {
    const document = parse('# Node\n\nkey:: body\n')

    expect(document.nodes[0]?.properties).toEqual([])
    expect(document.nodes[0]?.body).toBe('\nkey:: body\n')
  })

  it('keeps scanning for properties past an unusual key', () => {
    const node = parse('# Node\n2fa:: x\n  id:: shared\n').nodes[0]

    expect(node?.properties.map((property) => property.key)).toEqual(['2fa', 'id'])
    expect(node?.properties[1]).toMatchObject({ indent: '  ', key: 'id', value: 'shared' })
  })

  it('strips an ATX closing sequence from the title', () => {
    expect(parse('## Title ##\n').nodes[0]?.title).toBe('Title')
  })

  it('reads a heading that is only a state', () => {
    const node = parse('## TODO\n').nodes[0]

    expect(node).toMatchObject({ state: 'TODO', title: '', body: '' })
  })

  it('keeps anything that is not a known state in the title', () => {
    expect(parse('## NOTE Remember this\n').nodes[0]).toMatchObject({
      state: null,
      title: 'NOTE Remember this'
    })
  })

  it('treats seven hashes as body text', () => {
    const document = parse('# Real\n####### Seven hashes\n')

    expect(document.nodes).toHaveLength(1)
    expect(document.nodes[0]?.body).toBe('####### Seven hashes\n')
  })

  it('never makes Nodes out of fenced code or front matter', () => {
    const fenced = parse('```\n# Not a node\n```\n# Node\n')
    expect(fenced.nodes.map((node) => node.title)).toEqual(['Node'])

    const frontMatter = parse('---\n# Not a node\n---\n# Node\n')
    expect(frontMatter.nodes.map((node) => node.title)).toEqual(['Node'])
  })

  it('never makes a Node out of a heading-looking line inside an HTML block', () => {
    const document = parse('<div>\n# Not a node\n</div>\n\n# Node\n')

    expect(document.nodes.map((node) => node.title)).toEqual(['Node'])
  })

  it('keeps a property-looking line inside a fence as body', () => {
    const document = parse('# Node\n\n```\nkey:: body\n```\n')
    const node = document.nodes[0]

    expect(node?.properties).toEqual([])
    expect(node?.body).toBe('\n```\nkey:: body\n```\n')
  })

  it('does not open Nodes after an unclosed fence', () => {
    const document = parse('# Real\n```\n# Inside\n')

    expect(document.nodes.map((node) => node.title)).toEqual(['Real'])
    expect(document.nodes[0]?.body).toBe('```\n# Inside\n')
  })

  it('carries setext headings through as body text', () => {
    const document = parse('# ATX\n\nSetext\n======\n')

    expect(document.nodes).toHaveLength(1)
    expect(document.nodes[0]?.body).toBe('\nSetext\n======\n')
  })

  it('keeps a leading setext heading in the preamble', () => {
    const document = parse('Setext\n======\n\n# ATX\n')

    expect(document.preamble).toBe('Setext\n======\n\n')
    expect(document.nodes.map((node) => node.title)).toEqual(['ATX'])
  })

  it('keeps the terminator out of a CRLF heading and body', () => {
    const document = parse('# Title\r\nbody\r\n')

    expect(document.nodes[0]).toMatchObject({ title: 'Title', body: 'body\r\n' })
    expect(document.nodes[0]?.format.ending).toBe('\r\n')
  })

  it('handles an empty file', () => {
    expect(parse('')).toEqual({ preamble: '', nodes: [] })
  })
})

describe('findDuplicateIds', () => {
  const document = (source: string, path = 'doc.md') => ({ path, document: parse(source) })

  it('reports an id that appears in more than one Node', () => {
    const reports = findDuplicateIds([
      document('# One\nid:: shared\n'),
      document('# Two\nid:: shared\n'),
      document('# Unique\nid:: lonely\n')
    ])

    expect(reports).toEqual([
      {
        id: 'shared',
        occurrences: [
          { path: 'doc.md', level: 1, title: 'One' },
          { path: 'doc.md', level: 1, title: 'Two' }
        ]
      }
    ])
  })

  it('reports duplicates inside one document too', () => {
    expect(findDuplicateIds([document('# A\nid:: same\n# B\nid:: same\n')])).toHaveLength(1)
  })

  it('says nothing when every id is unique', () => {
    expect(findDuplicateIds([document('# A\nid:: one\n'), document('# B\nid:: two\n')])).toEqual([])
  })

  it('reports each document a duplicated id appears in', () => {
    const reports = findDuplicateIds([
      document('# One\nid:: shared\n', 'daily/2026-12-07.md'),
      document('# Two\nid:: shared\n', 'projects/orgx.md')
    ])

    expect(reports[0]?.occurrences.map((occurrence) => occurrence.path)).toEqual([
      'daily/2026-12-07.md',
      'projects/orgx.md'
    ])
  })

  it('does not let an unusual property key hide a later id', () => {
    const reports = findDuplicateIds([
      document('# One\n2fa:: x\nid:: shared\n', 'one.md'),
      document('# Two\n  id:: shared\n', 'two.md')
    ])

    expect(reports.map((report) => report.id)).toEqual(['shared'])
  })

  it('ignores empty ids', () => {
    expect(findDuplicateIds([document('# A\nid::\n# B\nid::\n')])).toEqual([])
  })
})
