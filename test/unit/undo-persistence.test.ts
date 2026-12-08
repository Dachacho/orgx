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

  it('skips the blocking flush when the debounced write already saved the buffer', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    vi.advanceTimersByTime(300)
    // Window blur with nothing changed since that write: the file on disk is
    // already current, so a second synchronous write would only block.
    persistence.flush()

    expect(snapshot).toHaveBeenCalledTimes(1)
    expect(api.saveUndo).toHaveBeenCalledTimes(1)
    expect(api.flushUndo).not.toHaveBeenCalled()
  })

  it('flushes once and then stays quiet until the next edit', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    persistence.flush()
    persistence.flush()
    persistence.flush()

    expect(snapshot).toHaveBeenCalledTimes(1)
    expect(api.flushUndo).toHaveBeenCalledTimes(1)
    expect(api.saveUndo).not.toHaveBeenCalled()
  })

  it('writes again on the first edit after a flush', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    persistence.flush()
    persistence.touch()
    persistence.flush()

    expect(api.flushUndo).toHaveBeenCalledTimes(2)
    expect(snapshot).toHaveBeenCalledTimes(2)
  })

  it('cancel drops the pending write without writing', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    persistence.cancel()
    vi.advanceTimersByTime(300)

    expect(snapshot).not.toHaveBeenCalled()
    expect(api.saveUndo).not.toHaveBeenCalled()
    expect(api.flushUndo).not.toHaveBeenCalled()
  })

  it('cancel also prevents a later flush from writing the dropped snapshot', () => {
    const api = fakeApi()
    const snapshot = vi.fn(() => ({ doc: 'ab' }))
    const persistence = createUndoPersistence(api, '/notes/day.md', snapshot, 300)

    persistence.touch()
    persistence.cancel()
    persistence.flush()

    expect(snapshot).not.toHaveBeenCalled()
    expect(api.flushUndo).not.toHaveBeenCalled()
  })

  it('a cancelled instance stays quiet while a fresh one writes to its own Document', () => {
    vi.useFakeTimers()
    const api = fakeApi()
    const original = createUndoPersistence(
      api,
      '/notes/day.md',
      vi.fn(() => ({ doc: 'original' })),
      300
    )
    const copy = createUndoPersistence(
      api,
      '/notes/day copy.md',
      vi.fn(() => ({ doc: 'copy' })),
      300
    )

    original.touch()
    original.cancel()
    copy.touch()
    vi.advanceTimersByTime(300)

    expect(api.saveUndo).toHaveBeenCalledTimes(1)
    expect(api.saveUndo).toHaveBeenCalledWith('/notes/day copy.md', { doc: 'copy' })
  })
})
