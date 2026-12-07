import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSaveScheduler, SAVE_DEBOUNCE_MS, SAVE_MAX_WAIT_MS } from '../../src/renderer/src/save-scheduler'

afterEach(() => {
  vi.useRealTimers()
})

describe('createSaveScheduler', () => {
  it('writes 500 ms after the last keystroke, not on every keystroke', () => {
    vi.useFakeTimers()
    const save = vi.fn()
    const scheduler = createSaveScheduler({ save })

    scheduler.edit()
    vi.advanceTimersByTime(400)
    scheduler.edit()
    vi.advanceTimersByTime(400)
    expect(save).not.toHaveBeenCalled()

    vi.advanceTimersByTime(100)
    expect(save).toHaveBeenCalledTimes(1)
    expect(scheduler.hasPending()).toBe(false)
  })

  it('writes at the two-second ceiling while typing never pauses', () => {
    vi.useFakeTimers()
    const save = vi.fn()
    const scheduler = createSaveScheduler({ save })

    scheduler.edit()
    for (let elapsed = 400; elapsed < SAVE_MAX_WAIT_MS; elapsed += 400) {
      vi.advanceTimersByTime(400)
      scheduler.edit()
    }

    expect(save).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('flushes immediately and leaves no timer behind', () => {
    vi.useFakeTimers()
    const save = vi.fn()
    const scheduler = createSaveScheduler({ save })

    scheduler.edit()
    scheduler.flush()

    expect(save).toHaveBeenCalledTimes(1)
    expect(scheduler.hasPending()).toBe(false)

    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 4)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('does not write when a flush has nothing to flush', () => {
    const save = vi.fn()
    const scheduler = createSaveScheduler({ save })

    scheduler.flush()

    expect(save).not.toHaveBeenCalled()
  })

  it('cancels a pending write without saving', () => {
    vi.useFakeTimers()
    const save = vi.fn()
    const scheduler = createSaveScheduler({ save })

    scheduler.edit()
    scheduler.cancel()

    vi.advanceTimersByTime(SAVE_MAX_WAIT_MS * 2)
    expect(save).not.toHaveBeenCalled()
    expect(scheduler.hasPending()).toBe(false)
  })
})
