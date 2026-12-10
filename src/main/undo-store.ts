import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { isRecord } from '../shared/guards'

/** How many documents keep an undo snapshot. Oldest are evicted first. */
const DEFAULT_KEEP = 100

const VERSION = 1

export interface UndoStore {
  /** The last snapshot for a document, or null when there is none usable. */
  load(documentPath: string): unknown | null
  save(documentPath: string, state: unknown): void
  /** Forget a Document that is no longer in the Workspace. */
  remove(documentPath: string): void
  /** Evict the oldest snapshots beyond the retention count. */
  prune(): void
}

function keyFor(documentPath: string): string {
  return createHash('sha256').update(documentPath).digest('hex').slice(0, 32)
}

/**
 * Undo snapshots in the app's own directory, never in the Workspace. A
 * snapshot is keyed by the document's absolute path, so moving the Workspace
 * starts fresh rather than restoring history against different bytes.
 */
export function createUndoStore(directory: string, options: { keep?: number } = {}): UndoStore {
  const keep = Math.max(1, options.keep ?? DEFAULT_KEEP)
  const fileFor = (documentPath: string): string =>
    join(directory, `${keyFor(documentPath)}.json`)

  return {
    load(documentPath) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(fileFor(documentPath), 'utf8'))
        if (!isRecord(parsed)) return null
        if (parsed.version !== VERSION) return null
        if (parsed.documentPath !== documentPath) return null
        return isRecord(parsed.state) ? parsed.state : null
      } catch {
        return null
      }
    },

    save(documentPath, state) {
      if (!isRecord(state)) return

      mkdirSync(directory, { recursive: true })
      const file = fileFor(documentPath)
      const temporary = `${file}.tmp`
      const payload = JSON.stringify({
        version: VERSION,
        documentPath,
        savedAt: new Date().toISOString(),
        state
      })

      writeFileSync(temporary, payload, 'utf8')
      renameSync(temporary, file)
    },

    remove(documentPath) {
      rmSync(fileFor(documentPath), { force: true })
    },

    prune() {
      let entries: string[]
      try {
        entries = readdirSync(directory)
      } catch {
        return
      }

      // A temp file left by a killed process is never a valid snapshot.
      for (const name of entries) {
        if (name.endsWith('.tmp')) rmSync(join(directory, name), { force: true })
      }

      const byAge = entries
        .filter((name) => name.endsWith('.json'))
        .map((name) => {
          const file = join(directory, name)
          try {
            const info = statSync(file)
            return info.isFile() ? { file, modified: info.mtimeMs } : null
          } catch {
            return null
          }
        })
        .filter((entry): entry is { file: string; modified: number } => entry !== null)
        .sort((left, right) => right.modified - left.modified)

      for (const entry of byAge.slice(keep)) rmSync(entry.file, { force: true })
    }
  }
}
