/** Idle time after the last edit before a write. */
export const SAVE_DEBOUNCE_MS = 500
/** The longest a continuously typed buffer can stay unwritten. */
export const SAVE_MAX_WAIT_MS = 2000

export interface SaveSchedulerOptions {
  /** Perform the write. The scheduler does not await it. */
  save: () => void
  debounceMs?: number
  maxWaitMs?: number
}

export interface SaveScheduler {
  /** A keystroke landed; schedule a write if one is not already pending. */
  edit(): void
  /** Write now, if there is a pending edit. */
  flush(): void
  /** Whether an edit is still waiting for its write. */
  hasPending(): boolean
  /** Drop the pending timers without writing. */
  cancel(): void
}

/**
 * Two timers, one promise: a short debounce so a burst of typing is one write,
 * and a ceiling so continuous typing still reaches disk every two seconds.
 * Nothing here touches the DOM or the filesystem, so the schedule can be tested
 * with fake clocks.
 */
export function createSaveScheduler(options: SaveSchedulerOptions): SaveScheduler {
  const debounceMs = options.debounceMs ?? SAVE_DEBOUNCE_MS
  const maxWaitMs = options.maxWaitMs ?? SAVE_MAX_WAIT_MS

  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let maxWaitTimer: ReturnType<typeof setTimeout> | null = null

  const clear = (): void => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    if (maxWaitTimer !== null) {
      clearTimeout(maxWaitTimer)
      maxWaitTimer = null
    }
  }

  const isPending = (): boolean => debounceTimer !== null || maxWaitTimer !== null

  const fire = (): void => {
    if (!isPending()) return
    clear()
    options.save()
  }

  return {
    edit() {
      // The ceiling starts with the first edit of a burst and does not move.
      if (maxWaitTimer === null) maxWaitTimer = setTimeout(fire, maxWaitMs)

      if (debounceTimer !== null) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(fire, debounceMs)
    },

    flush() {
      fire()
    },

    hasPending() {
      return isPending()
    },

    cancel() {
      clear()
    }
  }
}
