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
  let pending = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function stopTimer(): void {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }

  return {
    touch() {
      pending = true
      if (timer !== null) return

      timer = setTimeout(() => {
        timer = null
        if (!pending) return
        pending = false
        api.saveUndo(documentPath, snapshot())
      }, delay)
    },

    flush() {
      stopTimer()
      // Nothing changed since the last save or flush, so the file on disk is
      // already current: a synchronous send here would only block the close.
      if (!pending) return
      pending = false
      api.flushUndo(documentPath, snapshot())
    },

    cancel() {
      stopTimer()
      // The caller is replacing this instance; a write from the old schedule
      // would land on a Document this instance no longer speaks for.
      pending = false
    }
  }
}
