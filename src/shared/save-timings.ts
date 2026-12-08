/**
 * The save clock and the undo clock. Production values live here so the main
 * process can decide whether a test build may shorten them without either
 * renderer module becoming the other's dependency.
 */

/** Idle time after the last edit before a write. */
export const SAVE_DEBOUNCE_MS = 500
/** The longest a continuously typed buffer can stay unwritten. */
export const SAVE_MAX_WAIT_MS = 2000
/** How long edits can pile up before the undo snapshot is written. */
export const UNDO_SAVE_DELAY = 300

export interface SaveTimings {
  saveDebounceMs: number
  saveMaxWaitMs: number
  undoSaveDelayMs: number
}

/** A packaged build's clocks, unchanged by any environment variable. */
export const PRODUCTION_SAVE_TIMINGS: SaveTimings = {
  saveDebounceMs: SAVE_DEBOUNCE_MS,
  saveMaxWaitMs: SAVE_MAX_WAIT_MS,
  undoSaveDelayMs: UNDO_SAVE_DELAY
}

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/**
 * Test builds run the same save loop, only faster. `testHooks` is derived from
 * `!app.isPackaged` in main, so a shipped build can never read these overrides.
 */
export function resolveSaveTimings(
  testHooks: boolean,
  env: Record<string, string | undefined>
): SaveTimings {
  if (!testHooks) return { ...PRODUCTION_SAVE_TIMINGS }

  return {
    saveDebounceMs: positiveInteger(env.ORGX_SAVE_DEBOUNCE_MS, SAVE_DEBOUNCE_MS),
    saveMaxWaitMs: SAVE_MAX_WAIT_MS,
    undoSaveDelayMs: positiveInteger(env.ORGX_UNDO_SAVE_DELAY_MS, UNDO_SAVE_DELAY)
  }
}
