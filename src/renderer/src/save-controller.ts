import type {
  DocumentSaved,
  DocumentSnapshot,
  DocumentStamp,
  DocumentWriteResult,
  OrgxApi
} from '../../shared/api'
import { externalChange } from './external-edit'
import { createSaveScheduler, type SaveScheduler } from './save-scheduler'

/** What the Reveal line says about saving. */
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saved' }
  | { kind: 'error'; reason: string }

export interface SaveConflict {
  disk: DocumentSnapshot
}

export interface SaveControllerOptions {
  api: Pick<OrgxApi, 'write' | 'readDocument' | 'saveCopy' | 'flushWrite'>
  documentPath: string
  /** The stamp of the bytes the editor was opened with. */
  initialStamp: DocumentStamp
  /** The buffer right now. */
  getText: () => string
  onState: (state: SaveState) => void
  /** A conflict appeared (non-null) or was resolved (null). */
  onConflict: (conflict: SaveConflict | null) => void
  /** Replace the buffer after the disk was reloaded. */
  onReload: (text: string) => void
  /** Called after `Save as copy` retargets the live session to the new path. */
  onSavedCopy?: (documentPath: string) => void
  debounceMs?: number
  maxWaitMs?: number
}

export interface SaveController {
  /** A buffer edit; marks the Document dirty and schedules a write. */
  touch(): void
  /**
   * The explicit flush seam: blur, window close, and the future Document
   * switch all call this before the path or the buffer changes.
   */
  flush(): void
  /**
   * Wait until the buffer is safely on disk before changing Document. Returns
   * false with a reason when a conflict or write failure makes that unsafe.
   */
  flushNow(): Promise<{ ok: true } | { ok: false; reason: string }>
  /** The synchronous close path. Never clobbers an external edit. */
  flushSync(): void
  /** Compare the buffer's stamp with the disk; reload or raise the banner. */
  checkExternal(): Promise<void>
  reloadFromDisk(): Promise<void>
  saveAsCopy(): Promise<void>
  documentPath(): string
  isDirty(): boolean
  isConflicted(): boolean
  /** Cancel timers without writing, for a Document switch that reads first. */
  cancel(): void
  /**
   * Adopt bytes another view just wrote (the Agenda's State toggle). The stamp
   * moves with the disk so returning to the editor cannot manufacture a false
   * external-edit conflict.
   */
  adoptDisk(stamp: DocumentStamp): void
}

const IPC_WRAPPER = /^Error invoking remote method '[^']+': (?:Error: )?/

/** The one explanation for a buffer that cannot be written over moved disk. */
export const CONFLICT_REASON = 'This Document changed on disk. Reload or save a copy first.'

export function reasonOf(error: unknown): string {
  if (error instanceof Error) {
    const cleaned = error.message.replace(IPC_WRAPPER, '').trim()
    if (cleaned !== '') return cleaned
  }
  return 'the write failed'
}

function stampOf(document: DocumentStamp): DocumentStamp {
  return { exists: document.exists, mtimeMs: document.mtimeMs, hash: document.hash }
}

function isSaved(result: DocumentWriteResult): result is DocumentSaved {
  return result.kind === 'saved'
}

/**
 * Owns the save loop: dirty tracking, the debounce clock, conflict state and
 * the two recovery actions. It talks to the editor through `getText` and
 * `onReload`, so the whole loop can be exercised without CodeMirror.
 */
export function createSaveController(options: SaveControllerOptions): SaveController {
  let path = options.documentPath
  let stamp = stampOf(options.initialStamp)
  let dirty = false
  let conflict: SaveConflict | null = null
  let saving = false
  let queued = false
  /** The text handed to the in-flight write, so a close need not repeat it. */
  let inFlightText: string | null = null
  let inFlight: Promise<void> | null = null
  let lastError: string | null = null

  const scheduler: SaveScheduler = createSaveScheduler({
    save: () => {
      void saveNow()
    },
    ...(options.debounceMs === undefined ? {} : { debounceMs: options.debounceMs }),
    ...(options.maxWaitMs === undefined ? {} : { maxWaitMs: options.maxWaitMs })
  })

  function adopt(result: DocumentSaved): void {
    path = result.documentPath
    stamp = stampOf(result)
    lastError = null
  }

  function saveNow(): Promise<void> {
    if (conflict !== null) return Promise.resolve()
    if (saving) {
      queued = true
      return inFlight ?? Promise.resolve()
    }

    const text = options.getText()
    saving = true
    inFlightText = text

    const run = (async () => {
      try {
        const result = await options.api.write(path, text, stamp)
        if (!isSaved(result)) {
          dirty = true
          conflict = { disk: result.disk }
          options.onConflict(conflict)
          return
        }

        adopt(result)
        if (options.getText() === text) {
          dirty = false
          options.onState({ kind: 'saved' })
        }
      } catch (error) {
        dirty = true
        lastError = reasonOf(error)
        options.onState({ kind: 'error', reason: lastError })
      } finally {
        saving = false
        inFlightText = null
        inFlight = null
        if (queued) {
          queued = false
          void saveNow()
        }
      }
    })()

    inFlight = run
    return run
  }

  /** Wait for every in-flight and queued write of the current buffer to settle. */
  async function settle(): Promise<void> {
    while (saving || inFlight !== null) {
      const current = inFlight
      if (current !== null) await current
      else break
    }
  }

  return {
    touch() {
      dirty = true
      scheduler.edit()
    },

    flush() {
      if (conflict !== null) return
      if (scheduler.hasPending()) {
        scheduler.flush()
        return
      }
      if (dirty && !saving) void saveNow()
    },

    async flushNow() {
      scheduler.cancel()
      await settle()

      if (conflict !== null) {
        return {
          ok: false,
          reason: CONFLICT_REASON
        }
      }

      if (dirty || lastError !== null) {
        await saveNow()
        await settle()
      }

      if (conflict !== null) {
        return {
          ok: false,
          reason: CONFLICT_REASON
        }
      }
      if (lastError !== null) return { ok: false, reason: lastError }

      return { ok: true }
    },

    flushSync() {
      // Flush both dirty edits and unresolved conflicts: `flushDocument` writes
      // a conflict copy when disk moved, so quitting never drops the buffer.
      if (!dirty && conflict === null) return

      // The asynchronous write already carries these exact bytes and will
      // finish before the window is gone; repeating it would compare the new
      // disk against the old stamp and manufacture a conflict copy.
      const text = options.getText()
      if (saving && inFlightText === text) return

      try {
        const flushed = options.api.flushWrite(path, text, stamp)
        if (isSaved(flushed)) {
          adopt(flushed)
          dirty = false
        }
      } catch {
        // The window is going away; a failed synchronous write cannot be
        // retried, and the next launch reads the file that is actually there.
      }
    },

    async checkExternal() {
      if (saving) return

      let disk: DocumentSnapshot
      try {
        disk = await options.api.readDocument(path)
      } catch {
        return
      }

      const verdict = externalChange(stamp, disk, dirty)
      if (verdict === 'unchanged') {
        // A touch is not an edit; keep the fresh mtime so the comparison stays
        // cheap without treating the file as changed.
        stamp = stampOf(disk)
        return
      }

      if (verdict === 'reload') {
        options.onReload(disk.text)
        stamp = stampOf(disk)
        dirty = false
        conflict = null
        lastError = null
        options.onConflict(null)
        options.onState({ kind: 'saved' })
        return
      }

      conflict = { disk }
      options.onConflict(conflict)
    },

    async reloadFromDisk() {
      try {
        const disk = await options.api.readDocument(path)
        options.onReload(disk.text)
        stamp = stampOf(disk)
        dirty = false
        conflict = null
        lastError = null
        options.onConflict(null)
        options.onState({ kind: 'saved' })
      } catch (error) {
        options.onState({ kind: 'error', reason: reasonOf(error) })
      }
    },

    async saveAsCopy() {
      try {
        const saved = await options.api.saveCopy(path, options.getText())
        adopt(saved)
        dirty = false
        conflict = null
        options.onConflict(null)
        options.onState({ kind: 'saved' })
        options.onSavedCopy?.(saved.documentPath)
      } catch (error) {
        options.onState({ kind: 'error', reason: reasonOf(error) })
      }
    },

    documentPath() {
      return path
    },

    isDirty() {
      return dirty
    },

    isConflicted() {
      return conflict !== null
    },

    cancel() {
      scheduler.cancel()
    },

    adoptDisk(next) {
      // The bytes on disk already are the buffer; a queued write would only
      // race the next view with a stale stamp.
      scheduler.cancel()
      stamp = stampOf(next)
      dirty = false
      conflict = null
      lastError = null
      options.onConflict(null)
    }
  }
}
