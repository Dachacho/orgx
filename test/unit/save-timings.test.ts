import { describe, expect, it } from 'vitest'
import {
  PRODUCTION_SAVE_TIMINGS,
  resolveSaveTimings,
  SAVE_DEBOUNCE_MS,
  UNDO_SAVE_DELAY
} from '../../src/shared/save-timings'

describe('resolveSaveTimings', () => {
  it('keeps the production clocks in a packaged build, whatever the environment says', () => {
    expect(
      resolveSaveTimings(false, {
        ORGX_SAVE_DEBOUNCE_MS: '20',
        ORGX_UNDO_SAVE_DELAY_MS: '20'
      })
    ).toEqual({ saveDebounceMs: 500, saveMaxWaitMs: 2000, undoSaveDelayMs: 300 })
  })

  it('keeps the production clocks in a test build when the overrides are unset', () => {
    expect(resolveSaveTimings(true, {})).toEqual(PRODUCTION_SAVE_TIMINGS)
  })

  it('accepts positive integer overrides in a test build', () => {
    expect(
      resolveSaveTimings(true, {
        ORGX_SAVE_DEBOUNCE_MS: '20',
        ORGX_UNDO_SAVE_DELAY_MS: '15'
      })
    ).toEqual({ saveDebounceMs: 20, saveMaxWaitMs: 2000, undoSaveDelayMs: 15 })
  })

  it.each(['', '   ', 'fast', '0', '-5', '12.5', 'NaN', 'Infinity'])(
    'ignores the invalid debounce override %j',
    (value) => {
      expect(
        resolveSaveTimings(true, {
          ORGX_SAVE_DEBOUNCE_MS: value,
          ORGX_UNDO_SAVE_DELAY_MS: value
        })
      ).toEqual(PRODUCTION_SAVE_TIMINGS)
    }
  )

  it('falls back field by field rather than dropping the valid override', () => {
    expect(
      resolveSaveTimings(true, {
        ORGX_SAVE_DEBOUNCE_MS: '20',
        ORGX_UNDO_SAVE_DELAY_MS: 'soon'
      })
    ).toEqual({ saveDebounceMs: 20, saveMaxWaitMs: 2000, undoSaveDelayMs: 300 })
  })

  it('keeps the exported production constants at 500 ms and 300 ms', () => {
    expect(SAVE_DEBOUNCE_MS).toBe(500)
    expect(UNDO_SAVE_DELAY).toBe(300)
    expect(PRODUCTION_SAVE_TIMINGS).toEqual({
      saveDebounceMs: 500,
      saveMaxWaitMs: 2000,
      undoSaveDelayMs: 300
    })
  })
})
