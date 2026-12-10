import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { refileToDocument } from '../../src/main/refile'

const roots: string[] = []

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'orgx-refile-'))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const NODE = [
  '# TODO Renew the domain',
  'id:: abc',
  'deadline:: 2026-12-01',
  'closed:: 2026-11-20',
  'body text',
  '## Child',
  'child body',
  ''
].join('\n')

describe('refileToDocument', () => {
  it('writes the moved subtree into an existing destination and reports its Title', () => {
    const root = workspace()
    const destination = join(root, 'Projects.md')
    writeFileSync(destination, '# Existing\nbody\n', 'utf8')

    const result = refileToDocument({
      workspace: root,
      destinationPath: destination,
      createTitle: null,
      parentHeadingPath: '',
      nodeText: NODE
    })

    expect(result).toMatchObject({
      kind: 'moved',
      destinationDocumentPath: destination,
      title: 'Projects'
    })
    expect(readFileSync(destination, 'utf8')).toBe(`# Existing\nbody\n${NODE}`)
    expect(result.text).toBe(readFileSync(destination, 'utf8'))
  })

  it('creates the destination first when a Title is offered', () => {
    const root = workspace()

    const result = refileToDocument({
      workspace: root,
      destinationPath: null,
      createTitle: 'Fresh Topic',
      parentHeadingPath: '',
      nodeText: NODE
    })

    expect(result.destinationDocumentPath).toBe(join(root, 'Fresh Topic.md'))
    expect(result.title).toBe('Fresh Topic')
    expect(readFileSync(result.destinationDocumentPath, 'utf8')).toBe(NODE)
  })

  it('keeps a safe-filename Title property at line 1', () => {
    const root = workspace()
    const destination = join(root, 'What is this.md')
    writeFileSync(destination, 'title:: What is this?\n\n# Existing\n', 'utf8')

    const result = refileToDocument({
      workspace: root,
      destinationPath: destination,
      createTitle: null,
      parentHeadingPath: '',
      nodeText: NODE
    })

    expect(result.title).toBe('What is this?')
    expect(readFileSync(destination, 'utf8')).toBe(`title:: What is this?\n\n# Existing\n${NODE}`)
  })

  it('refuses a destination outside the Workspace without writing it', () => {
    const root = workspace()
    const outside = join(workspace(), 'Outside.md')
    writeFileSync(outside, '# Outside\n', 'utf8')

    expect(() =>
      refileToDocument({
        workspace: root,
        destinationPath: outside,
        createTitle: null,
        parentHeadingPath: '',
        nodeText: NODE
      })
    ).toThrow(/inside the Workspace/i)
    expect(readFileSync(outside, 'utf8')).toBe('# Outside\n')
  })

  it('propagates a destination write failure and leaves the Document untouched', () => {
    const root = workspace()
    mkdirSync(join(root, 'Broken.md'))

    expect(() =>
      refileToDocument({
        workspace: root,
        destinationPath: join(root, 'Broken.md'),
        createTitle: null,
        parentHeadingPath: '',
        nodeText: NODE
      })
    ).toThrow()
  })

  it('refuses a depth overflow before writing anything', () => {
    const root = workspace()
    const destination = join(root, 'Deep.md')
    const source = '# One\n## Two\n### Three\n#### Four\n##### Five\n'
    writeFileSync(destination, source, 'utf8')

    expect(() =>
      refileToDocument({
        workspace: root,
        destinationPath: destination,
        createTitle: null,
        parentHeadingPath: 'One › Two › Three › Four › Five',
        nodeText: '# Moved\n## Child\n'
      })
    ).toThrow(/six levels/i)
    expect(readFileSync(destination, 'utf8')).toBe(source)
  })
})
