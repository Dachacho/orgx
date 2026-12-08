import type { OrgxApi } from '../../shared/api'
import { UNDO_SAVE_DELAY } from '../../shared/save-timings'
import type { UndoSnapshot } from './undo-snapshot'

export { UNDO_SAVE_DELAY } from '../../shared/save-timings'

export interface UndoPersistence {
  /** Mark the Document dirty; the snapshot is taken and written on a timer. */
  touch(): void
  /** Take and write the newest snapshot now, before the window closes. */
  flush(): void
  /** Drop any pending debounced write without writing. */
  cancel(): void
}

/**
 * Owns the undo snapshot's write schedule, so the window's startup code does
 * not grow a timer, a pending flag and an event listener for every feature.
 * Serializing is deferred until a write is due: the buffer and its history are
 * not walked on every keystroke.
 */
export function createUndoPersistence(
  api: Pick<OrgxApi, 'saveUndo' | 'flushUndo'>,
  documentPath: string,
  snapshot: () => UndoSnapshot,
  delay = UNDO_SAVE_DELAY
): UndoPersistence {
  let latest: UndoSnapshot | null = null
  let pending = false
  let timer: ReturnType<typeof setTimeout> | null = null

  return {
    touch() {
      pending = true
      if (timer !== null) return

      timer = setTimeout(() => {
        timer = null
        if (!pending) return
        latest = snapshot()
        pending = false
        api.saveUndo(documentPath, latest)
      }, delay)
    },

    flush() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      if (pending) {
        latest = snapshot()
        pending = false
      }
      // Even if the timer's send already left, write the last snapshot
      // synchronously so a close cannot drop the newest undo step.
      if (latest === null) return
      api.flushUndo(documentPath, latest)
    },

    cancel() {
      // TEMPORARY CONTRACT (issue #19 Worker 3): clear the pending timer and
      // flag without writing.
    }
  }
}
