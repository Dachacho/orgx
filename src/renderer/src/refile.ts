/**
 * The `Move Node…` overlay: one destination picker over the existing shell.
 *
 * Recent Documents when empty; fuzzy Document Titles and Node headings while
 * typing; a create offer when no Document matches. The overlay only chooses a
 * destination — the navigator extracts the subtree, writes the destination
 * first, and then removes it from the source buffer.
 */

import type { DocumentSummary, SwitcherRecord } from '../../shared/api'
import { normalizeDisplayTitle, sanitizeTitle } from '../../shared/filename'
import { rankFuzzy } from '../../shared/fuzzy'
import type { OverlayConfig, OverlayRow } from './overlay'

export interface RefileDestination {
  /** The existing destination Document, or null when creating one. */
  documentPath: string | null
  /** The Title to create, used only when `documentPath` is null. */
  createTitle: string | null
  /** `''` for the Document root, otherwise the target heading's full path. */
  headingPath: string
  /** The destination Document's Title, for the Reveal confirmation. */
  title: string
}

export interface RefileActions {
  loadItems: () => Promise<SwitcherRecord[]>
  documents: () => readonly DocumentSummary[]
  recentDocuments: () => readonly string[]
  currentDocumentPath: () => string | null
  move: (destination: RefileDestination) => void
}

function headingPathOf(item: SwitcherRecord): string {
  return item.headingPath === '' ? item.title : `${item.headingPath} › ${item.title}`
}

export function createRefileConfig(actions: RefileActions): OverlayConfig {
  return {
    kind: 'list',
    label: 'Move Node',
    placeholder: 'Move Node to a Document or heading…',
    empty: (query) => (query.trim() === '' ? 'No recent Documents.' : null),
    rows: async (query) => {
      const needle = query.trim()
      const current = actions.currentDocumentPath()

      if (needle === '') {
        const documents = new Map(
          actions.documents().map((document) => [document.documentPath, document])
        )

        const rows: OverlayRow[] = []
        for (const documentPath of actions.recentDocuments()) {
          if (documentPath === current) continue
          const document = documents.get(documentPath)
          if (document === undefined) continue

          rows.push({
            id: `refile-recent:${documentPath}`,
            label: document.title,
            path: 'Recent',
            meta: 'Document',
            run: () =>
              actions.move({
                documentPath,
                createTitle: null,
                headingPath: '',
                title: document.title
              })
          })

          if (rows.length === 10) break
        }

        if (rows.length > 0) return rows

        // A Workspace with no recents yet still has Documents to move into.
        return actions
          .documents()
          .filter((document) => document.documentPath !== current)
          .slice(0, 10)
          .map((document) => ({
            id: `refile-document:${document.documentPath}`,
            label: document.title,
            meta: 'Document',
            run: () =>
              actions.move({
                documentPath: document.documentPath,
                createTitle: null,
                headingPath: '',
                title: document.title
              })
          }))
      }

      const items = await actions.loadItems()
      const documents = items.filter((item) => item.kind === 'document')
      const nodes = items.filter((item) => item.kind === 'node')

      const documentTitles = new Map<string, string>()
      for (const document of documents) documentTitles.set(document.documentPath, document.title)

      const documentMatches = rankFuzzy(needle, documents, (item) => item.title).slice(0, 8)
      const nodeMatches = rankFuzzy(needle, nodes, (item) => item.title).slice(0, 12)

      const documentRows: OverlayRow[] = documentMatches.map(({ item }) => ({
        id: `refile-document:${item.documentPath}`,
        label: item.title,
        meta: 'Document',
        run: () =>
          actions.move({
            documentPath: item.documentPath,
            createTitle: null,
            headingPath: '',
            title: item.title
          })
      }))

      const nodeRows: OverlayRow[] = nodeMatches.map(({ item }) => {
        const title = documentTitles.get(item.documentPath) ?? item.title
        return {
          id: `refile-node:${item.documentPath}:${item.offset}`,
          label: item.title === '' ? '(untitled heading)' : item.title,
          ...(item.headingPath === '' ? {} : { path: item.headingPath }),
          meta: 'Node',
          run: () =>
            actions.move({
              documentPath: item.documentPath,
              createTitle: null,
              headingPath: headingPathOf(item),
              title
            })
        }
      })

      const display = normalizeDisplayTitle(needle)
      const stem = sanitizeTitle(display)
      const createOffer: OverlayRow | null =
        display === '' || documentMatches.length > 0
          ? null
          : {
              id: `refile-create:${display}`,
              label: `Create “${display}” and move here`,
              ...(stem !== display ? { path: `Saved as ${stem || 'Untitled'}.md` } : {}),
              meta: 'New',
              run: () => actions.move({ documentPath: null, createTitle: display, headingPath: '', title: display })
            }

      const rows = [...documentRows, ...nodeRows].slice(0, 14)
      return createOffer === null ? rows : [...rows, createOffer]
    }
  }
}
