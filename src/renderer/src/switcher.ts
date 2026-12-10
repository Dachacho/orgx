/**
 * The `⌘K` switcher: recents and actions when empty, fuzzy Documents and Node
 * headings when typing, and a create offer when the typed Title is new.
 */

import type { DocumentSummary, SwitcherRecord } from '../../shared/api'
import { normalizeDisplayTitle, sanitizeTitle } from '../../shared/filename'
import { rankFuzzy } from '../../shared/fuzzy'
import type { OverlayConfig, OverlayRow } from './overlay'

export interface SwitcherActions {
  loadItems: () => Promise<SwitcherRecord[]>
  documents: () => readonly DocumentSummary[]
  recentDocuments: () => readonly string[]
  currentDocumentPath: () => string | null
  openDocument: (documentPath: string) => void
  openItem: (item: SwitcherRecord) => void
  createDocument: (title: string) => void
  openToday: () => void
  openCapture: () => void
  openAgenda: () => void
  newDocument: () => void
  openSearch: () => void
  toggleSidebar: () => void
  /** `Move Node…`, offered only when the editor is the active surface. */
  moveNode?: () => void
  canMoveNode?: () => boolean
  /** `Move current Document to Trash`, offered only for a persisted topic Document. */
  trashDocument?: () => void
  canTrashDocument?: () => boolean
}

function actionRow(id: string, label: string, run: () => void): OverlayRow {
  return { id: `action:${id}`, label, meta: 'Action', run }
}

export function createSwitcherConfig(actions: SwitcherActions): OverlayConfig {
  return {
    kind: 'list',
    label: 'Switch Document',
    placeholder: 'Switch to a Document or Node…',
    empty: () => null,
    rows: async (query) => {
      const needle = query.trim()

      if (needle === '') {
        const documents = new Map(
          actions.documents().map((document) => [document.documentPath, document])
        )

        const recentRows: OverlayRow[] = []
        for (const documentPath of actions.recentDocuments()) {
          if (documentPath === actions.currentDocumentPath()) continue
          const document = documents.get(documentPath)
          if (document === undefined) continue

          recentRows.push({
            id: `recent:${documentPath}`,
            label: document.title,
            path: 'Recent',
            meta: 'Document',
            run: () => actions.openDocument(documentPath)
          })

          if (recentRows.length === 10) break
        }

        return [
          ...recentRows,
          actionRow('today', 'Today', actions.openToday),
          actionRow('capture', 'Quick Capture', actions.openCapture),
          actionRow('agenda', 'Agenda', actions.openAgenda),
          ...(actions.moveNode !== undefined && actions.canMoveNode?.() === true
            ? [actionRow('move-node', 'Move Node…', actions.moveNode)]
            : []),
          ...(actions.trashDocument !== undefined && actions.canTrashDocument?.() === true
            ? [
                actionRow(
                  'trash-document',
                  'Move current Document to Trash',
                  actions.trashDocument
                )
              ]
            : []),
          actionRow('new-document', 'New Document', actions.newDocument),
          actionRow('search', 'Search Workspace', actions.openSearch),
          actionRow('sidebar', 'Toggle Sidebar', actions.toggleSidebar)
        ]
      }

      const items = await actions.loadItems()
      const display = normalizeDisplayTitle(needle)
      const stem = sanitizeTitle(display)

      const exact =
        display !== '' &&
        items.some(
          (item) => item.kind === 'document' && item.title.toLowerCase() === display.toLowerCase()
        )

      const createOffer: OverlayRow | null =
        display === ''
          ? null
          : {
              id: `create:${display}`,
              label: stem === display ? `Create “${display}.md”` : `Create “${display}”`,
              ...(stem !== display ? { path: `Saved as ${stem || 'Untitled'}.md` } : {}),
              meta: 'New',
              run: () => actions.createDocument(display)
            }

      const ranked = rankFuzzy(needle, items, (item) => item.title).slice(0, 12)
      const matchRows: OverlayRow[] = ranked.map(({ item }) => ({
        id: `${item.kind}:${item.documentPath}:${item.offset}`,
        label: item.title === '' ? '(untitled heading)' : item.title,
        ...(item.kind === 'node' && item.headingPath !== '' ? { path: item.headingPath } : {}),
        meta: item.kind === 'node' ? 'Node' : 'Document',
        run: () => actions.openItem(item)
      }))

      if (exact || createOffer === null) return matchRows
      // A query with matches opens the best match; only a query that matches
      // nothing becomes a create offer on Enter.
      return matchRows.length === 0 ? [createOffer] : [...matchRows, createOffer]
    }
  }
}
