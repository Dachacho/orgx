import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUndoPersistence } from '../../src/renderer/src/undo-persistence'

function fakeApi() {
  return { saveUndo: vi.fn(), flushUndo: vi.fn() }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createUndoPersistence', () => {
  it('serializes and sends once after the delay, not on every keystroke', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    persistence.touch()
    persistence.touch()
    expect(snapshot).not.toHaveBeenCalled()
    expect(api.saveUndo).not.toHaveBeenCalled()

    vi.advanceTimersByTime(300)

    expect(snapshot).toHaveBeenCalledTimes(1)
    expect(api.saveUndo).toHaveBeenCalledTimes(1)
    expect(api.saveUndo).toHaveBeenCalledWith('/notes/day.md', { doc: 'ab' })
  })

  it('takes and flushes the newest snapshot synchronously when the window goes away', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)
    persistence.touch()

    persistence.flush()

    expect(snapshot).toHaveBeenCalledTimes(1)
    expect(api.flushUndo).toHaveBeenCalledWith('/notes/day.md', { doc: 'ab' })
    vi.advanceTimersByTime(300)
    expect(api.saveUndo).not.toHaveBeenCalled()
  })

  it('does nothing when there was never an edit', () => {
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot)

    persistence.flush()

    expect(snapshot).not.toHaveBeenCalled()
    expect(api.saveUndo).not.toHaveBeenCalled()
    expect(api.flushUndo).not.toHaveBeenCalled()
  })
})
