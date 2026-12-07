/**
 * The `⌘F` full-text search overlay: Document Title, heading path and a
 * matching line, with the match carried by `--selection`.
 */

import type { SearchRecord } from '../../shared/api'
import { sanitizeTitle } from '../../shared/filename'
import type { OverlayConfig, OverlayRow } from './overlay'

export interface SearchActions {
  search: (query: string) => Promise<SearchRecord[]>
  openResult: (result: SearchRecord) => void
  createDocument: (title: string) => void
}

function createRow(title: string): OverlayRow {
  return {
    id: `create:${title}`,
    label: `Create “${title}.md”`,
    meta: 'New',
    run: () => undefined
  }
}

export function createSearchConfig(actions: SearchActions): OverlayConfig {
  return {
    label: 'Search Workspace',
    placeholder: 'Search the Workspace…',
    empty: (query) => (query.trim() === '' ? 'Type to search the Workspace.' : null),
    rows: async (query) => {
      const needle = query.trim()
      if (needle === '') return []

      const results = await actions.search(needle)

      if (results.length === 0) {
        const sanitized = sanitizeTitle(needle)
        if (sanitized === '') return []
        const create = createRow(sanitized)
        create.run = () => actions.createDocument(sanitized)
        return [create]
      }

      return results.map((result) => ({
        id: `${result.documentPath}:${result.line}:${result.matchStart}`,
        label: result.title,
        ...(result.headingPath === '' ? {} : { path: result.headingPath }),
        detail: {
          text: result.snippet,
          matchStart: result.matchStart,
          matchLength: result.matchLength
        },
        meta: 'Result',
        run: () => actions.openResult(result)
      }))
    }
  }
}
