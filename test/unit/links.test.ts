import { describe, expect, it } from 'vitest'
import {
  createLinkResolver,
  createLinkWorkspace,
  extractLinks,
  isInsideFencedCode,
  linkTargets,
  parseLinkText,
  targetText,
  type LinkDocumentSource
} from '../../src/shared/links'
import { parse, serialise } from '../../src/shared/markdown'

function document(
  title: string,
  source: string,
  nodes: LinkDocumentSource['nodes'] = []
): LinkDocumentSource {
  return {
    documentPath: `/workspace/${title}.md`,
    title,
    text: source,
    nodes
  }
}

const alpha = document('Alpha', '# Alpha\n## Renew\nid:: renew-id\nbody [[Beta]]\n', [
  { title: 'Alpha', headingPath: '', level: 1, id: null, offset: 0, line: 0 },
  { title: 'Renew', headingPath: 'Alpha', level: 2, id: 'renew-id', offset: 8, line: 1 }
])

describe('extractLinks', () => {
  it('finds Documents, Node headings and id targets with byte offsets', () => {
    const source = 'See [[Alpha]] and [[Beta#Heading]], then [[id:abc]].'
    const links = extractLinks(source)

    expect(links).toHaveLength(3)
    expect(links[0]).toMatchObject({
      from: source.indexOf('[[Alpha]]'),
      to: source.indexOf('[[Alpha]]') + '[[Alpha]]'.length,
      text: 'Alpha',
      target: { kind: 'document', title: 'Alpha' }
    })
    expect(links[1]).toMatchObject({
      text: 'Beta#Heading',
      target: { kind: 'node', documentTitle: 'Beta', heading: 'Heading' }
    })
    expect(links[2]).toMatchObject({
      text: 'id:abc',
      target: { kind: 'id', id: 'abc' }
    })
  })

  it('never mistakes a fenced code block for Links', () => {
    const source = [
      '[[Outside]]',
      '```',
      '[[Painted]]',
      '```',
      '~~~md',
      '[[Also painted]]',
      '~~~',
      '[[Outside again]]',
      ''
    ].join('\n')

    expect(extractLinks(source).map((link) => link.text)).toEqual([
      'Outside',
      'Outside again'
    ])
    expect(isInsideFencedCode(source, source.indexOf('[[Painted]]'))).toBe(true)
    expect(isInsideFencedCode(source, source.indexOf('[[Outside]]'))).toBe(false)
  })

  it('treats an unclosed fence as code through the end of the file', () => {
    const source = '[[Before]]\n```\n[[Inside]]\n[[Also inside]]\n'
    expect(extractLinks(source).map((link) => link.text)).toEqual(['Before'])
  })

  it('ignores Links inside indented fences and inline backtick code spans', () => {
    const source = [
      '[[Real]]',
      '`[[Inline]]` and ``[[Double]]`` and ```[[SingleLineFence]]```',
      '    ```',
      '    [[IndentedFence]]',
      '    ```',
      'After `code` is [[RealTwo]]',
      ''
    ].join('\n')

    expect(extractLinks(source).map((link) => link.text)).toEqual(['Real', 'RealTwo'])
    expect(isInsideFencedCode('`[[', 1)).toBe(true)
    expect(isInsideFencedCode('```[[', 3)).toBe(true)
    expect(isInsideFencedCode('`ok` [[', 5)).toBe(false)
  })

  it('does not run across a line break', () => {
    expect(extractLinks('[[Alpha\nBeta]]')).toEqual([])
  })

  it('recognises a Link immediately after an inline code span', () => {
    expect(extractLinks('`x`[[Alpha]]').map((link) => link.text)).toEqual(['Alpha'])
  })

  it('lets autocomplete start just after an inline code span', () => {
    expect(isInsideFencedCode('`x`[[', 1)).toBe(true)
    expect(isInsideFencedCode('`x`[[', 2)).toBe(true)
    expect(isInsideFencedCode('`x`[[', 3)).toBe(false)
  })

  it('keeps fenced-block boundaries as they were', () => {
    const source = ['```', '[[Inside]]', '```', 'after'].join('\n')

    // Start of the opening fence and a Link inside it are code.
    expect(isInsideFencedCode(source, source.indexOf('```'))).toBe(true)
    expect(isInsideFencedCode(source, source.indexOf('[[Inside]]'))).toBe(true)
    // The end of the closing fence line is still code; the next line is not.
    expect(isInsideFencedCode(source, source.lastIndexOf('```') + 3)).toBe(true)
    expect(isInsideFencedCode(source, source.lastIndexOf('```') + 4)).toBe(false)
    // An unclosed fence keeps the caret at the end of the file in code.
    const unclosed = '```\n[[Inside]]'
    expect(isInsideFencedCode(unclosed, unclosed.length)).toBe(true)
  })

  it('keeps an empty pair as a token with no target', () => {
    expect(extractLinks('a [[]] b')).toEqual([
      { from: 2, to: 6, text: '', target: null }
    ])
  })

  it('handles CRLF offsets without counting the terminator inside a Link', () => {
    const source = 'first\r\n[[Alpha]]\r\n'
    const [link] = extractLinks(source)
    expect(link).toMatchObject({ from: 7, to: 16, text: 'Alpha' })
  })
})

describe('parseLinkText', () => {
  it('parses a Document Title', () => {
    expect(parseLinkText('Alpha')).toEqual({ kind: 'document', title: 'Alpha' })
    expect(parseLinkText('  Two Words  ')).toEqual({ kind: 'document', title: 'Two Words' })
  })

  it('parses a Node heading after the first hash', () => {
    expect(parseLinkText('Alpha#Renew the domain')).toEqual({
      kind: 'node',
      documentTitle: 'Alpha',
      heading: 'Renew the domain'
    })
  })

  it('parses an id target, case-insensitively', () => {
    expect(parseLinkText('id:7f3c1e2a')).toEqual({ kind: 'id', id: '7f3c1e2a' })
    expect(parseLinkText('ID:7f3c1e2a')).toEqual({ kind: 'id', id: '7f3c1e2a' })
  })

  it('rejects empty and incomplete targets', () => {
    expect(parseLinkText('')).toBeNull()
    expect(parseLinkText('   ')).toBeNull()
    expect(parseLinkText('id:')).toBeNull()
    expect(parseLinkText('#Heading')).toBeNull()
    expect(parseLinkText('Alpha#')).toBeNull()
  })
})

describe('Link targets and resolution', () => {
  const beta = document('Beta', '# Beta\n', [
    { title: 'Beta', headingPath: '', level: 1, id: null, offset: 0, line: 0 }
  ])
  const targets = linkTargets([alpha, beta])
  const resolver = createLinkResolver(targets)

  it('offers every Document and Node heading', () => {
    expect(targets.map((target) => [target.kind, target.documentTitle, target.title])).toEqual([
      ['document', 'Alpha', 'Alpha'],
      ['node', 'Alpha', 'Alpha'],
      ['node', 'Alpha', 'Renew'],
      ['document', 'Beta', 'Beta'],
      ['node', 'Beta', 'Beta']
    ])
  })

  it('resolves a Document to its start', () => {
    expect(resolver.resolve({ kind: 'document', title: 'Beta' })).toMatchObject({
      kind: 'resolved',
      target: {
        kind: 'document',
        documentPath: '/workspace/Beta.md',
        documentTitle: 'Beta',
        offset: 0,
        line: 0
      }
    })
  })

  it('resolves a Node heading to its exact position', () => {
    expect(resolver.resolve({ kind: 'node', documentTitle: 'Alpha', heading: 'Renew' }))
      .toMatchObject({
        kind: 'resolved',
        target: {
          kind: 'node',
          documentPath: '/workspace/Alpha.md',
          documentTitle: 'Alpha',
          title: 'Renew',
          offset: 8,
          line: 1
        }
      })
  })

  it('resolves an id property to its Node', () => {
    expect(resolver.resolve({ kind: 'id', id: 'renew-id' })).toMatchObject({
      kind: 'resolved',
      target: { documentTitle: 'Alpha', title: 'Renew', line: 1 }
    })
  })

  it('matches Titles and headings case-insensitively', () => {
    expect(resolver.resolve({ kind: 'document', title: 'beta' }).kind).toBe('resolved')
    expect(
      resolver.resolve({ kind: 'node', documentTitle: 'alpha', heading: 'renew' }).kind
    ).toBe('resolved')
  })

  it('reports a missing Document, a missing heading and a missing id', () => {
    expect(resolver.resolve({ kind: 'document', title: 'Gamma' })).toEqual({
      kind: 'missing-document',
      title: 'Gamma',
      heading: null
    })
    expect(resolver.resolve({ kind: 'node', documentTitle: 'Gamma', heading: 'Child' })).toEqual({
      kind: 'missing-document',
      title: 'Gamma',
      heading: 'Child'
    })
    expect(resolver.resolve({ kind: 'node', documentTitle: 'Alpha', heading: 'Absent' })).toEqual({
      kind: 'missing-heading',
      documentPath: '/workspace/Alpha.md',
      documentTitle: 'Alpha',
      heading: 'Absent'
    })
    expect(resolver.resolve({ kind: 'id', id: 'nope' })).toEqual({
      kind: 'missing-id',
      id: 'nope'
    })
  })

  it('builds the text a Link inserts', () => {
    expect(targetText({ kind: 'document', title: 'Alpha' })).toBe('Alpha')
    expect(targetText({ kind: 'node', documentTitle: 'Alpha', heading: 'Renew' })).toBe(
      'Alpha#Renew'
    )
    expect(targetText({ kind: 'id', id: 'abc' })).toBe('id:abc')
  })
})

describe('Backlinks', () => {
  const beta = document(
    'Beta',
    '# Beta\n## Note\nGo [[Alpha#Renew]] and [[id:renew-id]].\n',
    [{ title: 'Note', headingPath: 'Beta', level: 2, id: null, offset: 7, line: 1 }]
  )

  it('lists every incoming Link to the Document or its Nodes', () => {
    const workspace = createLinkWorkspace([alpha, beta])
    const backlinks = workspace.backlinks('/workspace/Alpha.md')

    expect(backlinks).toHaveLength(2)
    expect(backlinks[0]).toMatchObject({
      documentPath: '/workspace/Beta.md',
      documentTitle: 'Beta',
      heading: 'Note',
      headingPath: 'Beta',
      target: 'Alpha#Renew',
      snippet: 'Go [[Alpha#Renew]] and [[id:renew-id]].',
      line: 2
    })
    expect(backlinks[0]?.offset).toBe(beta.text.indexOf('[[Alpha#Renew]]'))
    expect(backlinks[1]).toMatchObject({ target: 'id:renew-id', line: 2 })
  })

  it('lists a Link to the Document, not the Node, when the Link omits a heading', () => {
    const backlinks = createLinkWorkspace([alpha, beta]).backlinks('/workspace/Beta.md')

    expect(backlinks).toEqual([
      {
        documentPath: '/workspace/Alpha.md',
        documentTitle: 'Alpha',
        heading: 'Renew',
        headingPath: 'Alpha',
        target: 'Beta',
        snippet: 'body [[Beta]]',
        line: 3,
        offset: alpha.text.indexOf('[[Beta]]')
      }
    ])
  })

  it('shows a Link that sits before any heading with no Node', () => {
    const preamble = document('Preamble', 'Before any heading [[Alpha]].\n# Heading\n')
    const backlinks = createLinkWorkspace([alpha, preamble]).backlinks('/workspace/Alpha.md')

    expect(backlinks[0]).toMatchObject({ heading: null, headingPath: '', line: 0 })
  })

  it('skips Links inside fenced code and unresolved Links', () => {
    const source = document(
      'Painted',
      '```\n[[Alpha]]\n```\n[[Missing]]\n',
      []
    )
    expect(createLinkWorkspace([alpha, source]).backlinks('/workspace/Alpha.md')).toEqual([])
  })

  it('counts the current Document’s own Links back to itself', () => {
    const self = document('Self', '# Self\nSee [[Self]].\n', [
      { title: 'Self', headingPath: '', level: 1, id: null, offset: 0, line: 0 }
    ])
    const backlinks = createLinkWorkspace([self]).backlinks('/workspace/Self.md')

    expect(backlinks).toHaveLength(1)
    expect(backlinks[0]).toMatchObject({ documentTitle: 'Self', target: 'Self', line: 1 })
  })
})

describe('Unicode normalization', () => {
  // NFD `Café`: the `e` plus a combining acute accent, as some filesystems
  // and tools write it. NFC is the composed `é`.
  const nfdCafe = 'Cafe\u0301'
  const nfcCafe = nfdCafe.normalize('NFC')

  it('uses distinct fixtures', () => {
    expect(nfdCafe).not.toBe(nfcCafe)
  })

  it('resolves an NFC Link to an NFD Title, and lists its Backlinks', () => {
    const target = document(nfdCafe, `# ${nfdCafe}\n`)
    const source = document('Source', `# Source\nSee [[${nfcCafe}]].\n`)
    const workspace = createLinkWorkspace([target, source])

    expect(workspace.resolve({ kind: 'document', title: nfcCafe })).toMatchObject({
      kind: 'resolved',
      target: { documentPath: `/workspace/${nfdCafe}.md`, documentTitle: nfdCafe }
    })
    expect(workspace.backlinks(`/workspace/${nfdCafe}.md`)).toMatchObject([
      { documentTitle: 'Source', target: nfcCafe, line: 1 }
    ])
  })

  it('resolves an NFD Link to an NFC Title, and lists its Backlinks', () => {
    const target = document(nfcCafe, `# ${nfcCafe}\n`)
    const source = document('Source', `# Source\nSee [[${nfdCafe}]].\n`)
    const workspace = createLinkWorkspace([target, source])

    expect(workspace.resolve({ kind: 'document', title: nfdCafe })).toMatchObject({
      kind: 'resolved',
      target: { documentPath: `/workspace/${nfcCafe}.md`, documentTitle: nfcCafe }
    })
    expect(workspace.backlinks(`/workspace/${nfcCafe}.md`)).toMatchObject([
      { documentTitle: 'Source', target: nfdCafe, line: 1 }
    ])
  })

  it('matches Node headings across Unicode forms in both directions', () => {
    const nfdHeading = `Re\u0301sume\u0301`
    const nfcHeading = nfdHeading.normalize('NFC')
    const target = document(nfdCafe, `# ${nfdCafe}\n## ${nfdHeading}\n`, [
      { title: nfdCafe, headingPath: '', level: 1, id: null, offset: 0, line: 0 },
      { title: nfdHeading, headingPath: nfdCafe, level: 2, id: null, offset: 0, line: 1 }
    ])
    const workspace = createLinkWorkspace([target])

    expect(
      workspace.resolve({ kind: 'node', documentTitle: nfcCafe, heading: nfcHeading })
    ).toMatchObject({ kind: 'resolved', target: { title: nfdHeading } })
    expect(
      workspace.resolve({ kind: 'node', documentTitle: nfdCafe, heading: nfdHeading })
    ).toMatchObject({ kind: 'resolved', target: { title: nfdHeading } })
  })
})

describe('plain-text invariant', () => {
  it('round-trips Links and id properties byte for byte', () => {
    const source =
      '## TODO Renew the domain\nid:: 7f3c1e2a\nSee [[Alpha#Renew]] and [[id:7f3c1e2a]].\n'
    expect(serialise(parse(source))).toBe(source)
  })
})
