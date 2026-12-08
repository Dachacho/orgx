import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createWorkspaceIndex, type IndexedDocument } from '../../src/main/workspace-index'

const roots: string[] = []

function box(): { workspace: string; cache: string } {
  const root = mkdtempSync(join(tmpdir(), 'orgx-index-'))
  roots.push(root)
  const workspace = join(root, 'workspace')
  const cache = join(root, 'user-data', 'index.json')
  mkdirSync(workspace)
  return { workspace, cache }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function titles(documents: readonly IndexedDocument[]): string[] {
  return documents.map((document) => document.title)
}

describe('Workspace Index', () => {
  it('indexes Markdown Documents at the Workspace root, sorted naturally', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'Plan 10.md'), '# Ten\n', 'utf8')
    writeFileSync(join(workspace, 'Plan 2.md'), '# Two\n', 'utf8')
    writeFileSync(join(workspace, 'notes.txt'), 'not a document', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    expect(titles(index.documents())).toEqual(['Plan 2', 'Plan 10'])
  })

  it('parses Node metadata that #7 and #8 can reuse', () => {
    const { workspace, cache } = box()
    writeFileSync(
      join(workspace, 'Work.md'),
      '## DONE Renew the domain\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nclosed:: 2026-12-06\n\nPorkbun invoice\n### Child\nchild body\n',
      'utf8'
    )

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    const [document] = index.documents()
    expect(document).toBeDefined()
    if (document === undefined) throw new Error('no document')

    expect(document.title).toBe('Work')
    expect(document.isDaily).toBe(false)
    expect(document.nodes).toHaveLength(2)

    const [parent, child] = document.nodes
    expect(parent).toMatchObject({
      title: 'Renew the domain',
      headingPath: '',
      level: 2,
      state: 'DONE',
      deadline: '2026-12-01',
      closed: '2026-12-06',
      id: '7f3c1e2a',
      line: 0,
      offset: 0
    })
    expect(parent?.body).toContain('Porkbun invoice')
    expect(child).toMatchObject({
      title: 'Child',
      headingPath: 'Renew the domain',
      level: 3,
      state: null,
      deadline: null,
      line: 6
    })
    expect(child?.body).toBe('child body\n')
  })

  it('marks a Daily Document by its filename', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, '2026-12-07.md'), '# Today\n', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    const [document] = index.documents()
    expect(document?.title).toBe('2026-12-07')
    expect(document?.isDaily).toBe(true)
  })

  it('reparses only the files whose (mtimeMs, size) changed', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'a.md'), '# A\n', 'utf8')
    writeFileSync(join(workspace, 'b.md'), '# B\n', 'utf8')

    const parsed: string[] = []
    const index = createWorkspaceIndex({
      workspace,
      cacheFile: cache,
      onParse: (documentPath) => parsed.push(documentPath)
    })

    index.documents()
    expect(parsed).toHaveLength(2)

    index.documents()
    expect(parsed).toHaveLength(2)

    writeFileSync(join(workspace, 'a.md'), '# A\na longer body\n', 'utf8')
    index.documents()
    expect(parsed.filter((path) => path.endsWith('a.md'))).toHaveLength(2)
    expect(parsed.filter((path) => path.endsWith('b.md'))).toHaveLength(1)
  })

  it('forgets deleted Documents on the next scan', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'a.md'), '# A\n', 'utf8')
    writeFileSync(join(workspace, 'b.md'), '# B\n', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    expect(titles(index.documents())).toEqual(['a', 'b'])

    unlinkSync(join(workspace, 'b.md'))
    expect(titles(index.documents())).toEqual(['a'])
  })

  it('writes its cache outside the Workspace, and rebuilds when the cache is deleted', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'a.md'), '# A\n', 'utf8')

    const first = createWorkspaceIndex({ workspace, cacheFile: cache })
    first.documents()

    expect(readFileSync(cache, 'utf8')).toContain('a.md')
    expect(readdirSync(workspace)).toEqual(['a.md'])

    rmSync(cache, { force: true })

    const second = createWorkspaceIndex({ workspace, cacheFile: cache })
    expect(titles(second.documents())).toEqual(['a'])
  })

  it('ignores a corrupt cache instead of failing to start', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'a.md'), '# A\n', 'utf8')

    mkdirSync(join(cache, '..'), { recursive: true })
    writeFileSync(cache, '{ not json', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    expect(titles(index.documents())).toEqual(['a'])
  })

  it('keeps an unreadable file searchable by filename', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'broken.md'), '# Whatever\n', 'utf8')

    const index = createWorkspaceIndex({
      workspace,
      cacheFile: cache,
      readText: () => {
        throw new Error('EACCES')
      }
    })

    const [document] = index.documents()
    expect(document?.title).toBe('broken')
    expect(document?.nodes).toEqual([])
    expect(document?.text).toBe('')

    const hits = index.search('broken')
    expect(hits[0]).toMatchObject({
      documentPath: join(workspace, 'broken.md'),
      title: 'broken',
      headingPath: '',
      line: 0
    })
  })

  it('searches Titles, heading paths and body lines with a matching snippet', () => {
    const { workspace, cache } = box()
    writeFileSync(
      join(workspace, 'projects.md'),
      '# Roadmap\n## Renew the domain\nPorkbun invoice came through\n# Second\nlast line\n',
      'utf8'
    )

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })

    const body = index.search('porkbun')
    expect(body).toHaveLength(1)
    expect(body[0]).toMatchObject({
      title: 'projects',
      headingPath: 'Roadmap › Renew the domain',
      line: 2,
      snippet: 'Porkbun invoice came through',
      matchStart: 0,
      matchLength: 7
    })

    const heading = index.search('renew')
    expect(heading[0]).toMatchObject({
      headingPath: 'Roadmap › Renew the domain',
      line: 1
    })

    const title = index.search('projects')
    expect(title[0]).toMatchObject({
      title: 'projects',
      headingPath: '',
      line: 0,
      snippet: 'projects'
    })

    expect(index.search('absent')).toEqual([])
  })

  it('exposes Link targets and Backlinks without a second store', () => {
    const { workspace, cache } = box()
    writeFileSync(
      join(workspace, 'Alpha.md'),
      '# Alpha\n## Renew\nid:: renew-id\n',
      'utf8'
    )
    writeFileSync(
      join(workspace, 'Beta.md'),
      '# Beta\nSee [[Alpha#Renew]] and [[id:renew-id]].\n',
      'utf8'
    )

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    expect(
      index.linkTargets().map((target) => [
        target.kind,
        target.documentTitle,
        target.title,
        target.id
      ])
    ).toEqual([
      ['document', 'Alpha', 'Alpha', null],
      ['node', 'Alpha', 'Alpha', null],
      ['node', 'Alpha', 'Renew', 'renew-id'],
      ['document', 'Beta', 'Beta', null],
      ['node', 'Beta', 'Beta', null]
    ])

    const backlinks = index.backlinks(join(workspace, 'Alpha.md'))
    expect(backlinks).toHaveLength(2)
    expect(backlinks[0]).toMatchObject({
      documentPath: join(workspace, 'Beta.md'),
      documentTitle: 'Beta',
      heading: 'Beta',
      headingPath: '',
      target: 'Alpha#Renew',
      snippet: 'See [[Alpha#Renew]] and [[id:renew-id]].',
      line: 1
    })
    expect(backlinks[0]?.offset).toBe(
      readFileSync(join(workspace, 'Beta.md'), 'utf8').indexOf('[[Alpha#Renew]]')
    )
  })

  it('lists Document and Node heading switcher items', () => {
    const { workspace, cache } = box()
    writeFileSync(join(workspace, 'Work.md'), '# Project\n## Child\nbody\n', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    const items = index.switcherItems()

    expect(items.map((item) => [item.kind, item.title])).toEqual([
      ['document', 'Work'],
      ['node', 'Project'],
      ['node', 'Child']
    ])
    expect(items[2]).toMatchObject({
      documentPath: join(workspace, 'Work.md'),
      headingPath: 'Project',
      line: 1,
      offset: 10
    })
  })

  it('uses line-1 title:: as the Document Title and keeps body line offsets exact', () => {
    const { workspace, cache } = box()
    writeFileSync(
      join(workspace, 'What is this.md'),
      'title:: What is this?\n\n# Answer\nBecause it works.\n',
      'utf8'
    )

    const index = createWorkspaceIndex({ workspace, cacheFile: cache })
    const doc = index.documents()[0]
    expect(doc?.title).toBe('What is this?')
    expect(doc?.nodes[0]).toMatchObject({ title: 'Answer', line: 0, offset: 0 })

    const titleHit = index.search('What is this?')
    expect(titleHit[0]).toMatchObject({ title: 'What is this?', snippet: 'What is this?' })
  })
})
