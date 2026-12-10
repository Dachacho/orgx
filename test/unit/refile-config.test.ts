import { describe, expect, it } from 'vitest'
import type { DocumentSummary, SwitcherRecord } from '../../src/shared/api'
import { createRefileConfig, type RefileDestination } from '../../src/renderer/src/refile'

const DOCUMENTS: DocumentSummary[] = [
  { documentPath: '/ws/Projects.md', title: 'Projects', isDaily: false, mtimeMs: 1 },
  { documentPath: '/ws/Areas.md', title: 'Areas', isDaily: false, mtimeMs: 2 }
]

const ITEMS: SwitcherRecord[] = [
  {
    kind: 'document',
    documentPath: '/ws/Projects.md',
    title: 'Projects',
    headingPath: '',
    level: null,
    state: null,
    deadline: null,
    closed: null,
    line: 0,
    offset: 0,
    isDaily: false
  },
  {
    kind: 'node',
    documentPath: '/ws/Projects.md',
    title: 'Renew the domain',
    headingPath: 'Projects',
    level: 2,
    state: 'TODO',
    deadline: null,
    closed: null,
    line: 3,
    offset: 20,
    isDaily: false
  }
]

function config(overrides: {
  recent?: readonly string[]
  current?: string | null
} = {}) {
  const moves: RefileDestination[] = []
  const overlay = createRefileConfig({
    loadItems: async () => ITEMS,
    documents: () => DOCUMENTS,
    recentDocuments: () => overrides.recent ?? [],
    currentDocumentPath: () => overrides.current ?? null,
    move: (destination) => moves.push(destination)
  })
  if (overlay.kind !== 'list') throw new Error('expected a list overlay')
  return { overlay, moves }
}

describe('createRefileConfig', () => {
  it('lists recent Documents when the query is empty, excluding the source', async () => {
    const { overlay } = config({ recent: ['/ws/Projects.md', '/ws/Areas.md'], current: '/ws/Areas.md' })

    const rows = await overlay.rows('')

    expect(rows.map((row) => row.label)).toEqual(['Projects'])
    expect(rows[0]).toMatchObject({ meta: 'Document', path: 'Recent' })
  })

  it('fuzzy-matches Documents and Node headings, carrying the full heading path', async () => {
    const { overlay, moves } = config()

    const rows = await overlay.rows('renew')

    expect(rows.map((row) => row.label)).toEqual([
      'Renew the domain',
      'Create “renew” and move here'
    ])
    expect(rows[0]).toMatchObject({ meta: 'Node', path: 'Projects' })

    rows[0]!.run()
    expect(moves).toEqual([
      {
        documentPath: '/ws/Projects.md',
        createTitle: null,
        headingPath: 'Projects › Renew the domain',
        title: 'Projects'
      }
    ])
  })

  it('offers to create a Document only when no Document matches', async () => {
    const { overlay, moves } = config()

    const rows = await overlay.rows('Fresh Topic')

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ label: 'Create “Fresh Topic” and move here', meta: 'New' })

    rows[0]!.run()
    expect(moves).toEqual([
      { documentPath: null, createTitle: 'Fresh Topic', headingPath: '', title: 'Fresh Topic' }
    ])
  })

  it('does not offer to create a Title that already matches a Document', async () => {
    const { overlay } = config()

    const rows = await overlay.rows('Projects')

    expect(rows.some((row) => row.meta === 'New')).toBe(false)
  })
})
