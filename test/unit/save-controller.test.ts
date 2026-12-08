// @vitest-environment happy-dom
/// <reference lib="dom" />

import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  stampsMatch,
  type DocumentSaved,
  type DocumentSnapshot,
  type DocumentStamp,
  type DocumentWriteResult,
  type OrgxApi
} from '../../src/shared/api'
import {
  REMOVED_REASON,
  contentHash,
  createSaveController,
  reasonOf,
  type SaveConflict,
  type SaveState
} from '../../src/renderer/src/save-controller'
import { BANNER_CHANGED, BANNER_REMOVED, SaveBanner } from '../../src/renderer/src/banner'

type SaveApi = Pick<OrgxApi, 'write' | 'readDocument' | 'saveCopy' | 'flushWrite'>

const PATH = '/notes/2026-12-07.md'
const INITIAL: DocumentStamp = { exists: true, mtimeMs: 1, hash: 'h1' }

function saved(text: string, documentPath = PATH, hash = 'h2'): DocumentSaved {
  return { kind: 'saved', documentPath, text, exists: true, mtimeMs: 2, hash }
}

function snapshot(text: string, hash: string, documentPath = PATH): DocumentSnapshot {
  return { documentPath, text, exists: true, mtimeMs: 9, hash }
}

/** The hash main writes, so a fake disk and the controller agree on identity. */
function hashOf(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/**
 * A fake Document on disk. `write` handles the message synchronously, exactly
 * as `ipcMain.handle` does, and the reply is the promise the renderer awaits.
 */
function liveDisk(
  initial: string,
  initialHash = hashOf(initial)
): {
  stamp: () => DocumentStamp
  text: () => string
  put: (next: string) => void
} {
  let current = initial
  let hash = initialHash
  return {
    stamp: () => ({ exists: true, mtimeMs: 5, hash }),
    text: () => current,
    put: (next: string) => {
      current = next
      hash = hashOf(next)
    }
  }
}

function api(overrides: Partial<SaveApi> = {}): SaveApi {
  return {
    write: vi.fn(async (_path: string, text: string) => saved(text)),
    readDocument: vi.fn(async () => snapshot('disk', 'h1')),
    saveCopy: vi.fn(async (_path: string, text: string) => saved(text, '/notes/copy.md')),
    flushWrite: vi.fn((_path: string, text: string) => saved(text)),
    ...overrides
  }
}

interface Harness {
  controller: ReturnType<typeof createSaveController>
  states: SaveState[]
  conflicts: Array<SaveConflict | null>
  reloads: string[]
  getText: () => string
  /** Type into the buffer without touching the reveal or the scheduler. */
  setText: (next: string) => void
}

function harness(saveApi: SaveApi, text = 'buffer'): Harness {
  let current = text
  const states: SaveState[] = []
  const conflicts: Array<SaveConflict | null> = []
  const reloads: string[] = []

  const controller = createSaveController({
    api: saveApi,
    documentPath: PATH,
    initialStamp: INITIAL,
    getText: () => current,
    onState: (state) => states.push(state),
    onConflict: (conflict) => conflicts.push(conflict),
    onReload: (next) => {
      current = next
      reloads.push(next)
    }
  })

  return {
    controller,
    states,
    conflicts,
    reloads,
    getText: () => current,
    setText: (next) => {
      current = next
    }
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createSaveController', () => {
  it('writes after the debounce, with the path and the stamp it last saw', async () => {
    vi.useFakeTimers()
    const saveApi = api()
    const test = harness(saveApi)

    test.controller.touch()
    test.controller.touch()
    expect(saveApi.write).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(500)

    expect(saveApi.write).toHaveBeenCalledTimes(1)
    expect(saveApi.write).toHaveBeenCalledWith(PATH, 'buffer', INITIAL)
    expect(test.states.at(-1)).toEqual({ kind: 'saved' })
    expect(test.controller.isDirty()).toBe(false)
  })

  it('keeps a persistent failure reason until a later write succeeds', async () => {
    vi.useFakeTimers()
    const write = vi
      .fn<SaveApi['write']>()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce(saved('buffer'))
    const test = harness(api({ write }))

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    expect(test.states.at(-1)).toEqual({ kind: 'error', reason: 'disk full' })
    expect(test.controller.isDirty()).toBe(true)

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    expect(test.states.at(-1)).toEqual({ kind: 'saved' })
    expect(test.controller.isDirty()).toBe(false)
  })

  it('reloads a clean buffer when the disk changed, keeping no conflict', async () => {
    const saveApi = api({ readDocument: vi.fn(async () => snapshot('outside', 'h2')) })
    const test = harness(saveApi)

    await test.controller.checkExternal()

    expect(test.reloads).toEqual(['outside'])
    expect(test.getText()).toBe('outside')
    expect(test.conflicts).toEqual([null])
    expect(test.states.at(-1)).toEqual({ kind: 'saved' })
    expect(test.controller.isDirty()).toBe(false)
  })

  it('raises the conflict and refuses to write when the buffer is dirty', async () => {
    vi.useFakeTimers()
    const saveApi = api({ readDocument: vi.fn(async () => snapshot('outside', 'h2')) })
    const test = harness(saveApi)

    test.controller.touch()
    await test.controller.checkExternal()

    expect(test.conflicts).toHaveLength(1)
    expect(test.conflicts[0]?.disk.text).toBe('outside')
    expect(test.controller.isConflicted()).toBe(true)

    await vi.advanceTimersByTimeAsync(2000)
    expect(saveApi.write).not.toHaveBeenCalled()
  })

  it('saves a copy when the banner asks, and subsequent writes follow the copy', async () => {
    vi.useFakeTimers()
    const saveApi = api({
      readDocument: vi.fn(async () => snapshot('outside', 'h2'))
    })
    const test = harness(saveApi)

    test.controller.touch()
    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)

    await test.controller.saveAsCopy()

    expect(saveApi.saveCopy).toHaveBeenCalledWith(PATH, 'buffer')
    expect(test.controller.documentPath()).toBe('/notes/copy.md')
    expect(test.controller.isConflicted()).toBe(false)
    expect(test.conflicts.at(-1)).toBeNull()
    expect(test.states.at(-1)).toEqual({ kind: 'saved' })

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    expect(saveApi.write).toHaveBeenLastCalledWith('/notes/copy.md', 'buffer', {
      exists: true,
      mtimeMs: 2,
      hash: 'h2'
    })
  })

  it('flushes synchronously for the close path', () => {
    const saveApi = api()
    const test = harness(saveApi)

    test.controller.touch()
    test.controller.flushSync()

    expect(saveApi.flushWrite).toHaveBeenCalledWith(PATH, 'buffer', INITIAL)
    expect(test.controller.isDirty()).toBe(false)
  })

  it('does not repeat an identical in-flight save when the window closes', async () => {
    vi.useFakeTimers()
    let finish: (value: DocumentWriteResult) => void = () => {}
    const write = vi
      .fn<SaveApi['write']>()
      .mockImplementation(
        () =>
          new Promise<DocumentWriteResult>((resolve) => {
            finish = resolve
          })
      )
    const saveApi = api({ write })
    const test = harness(saveApi)

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)
    test.controller.flushSync()

    expect(saveApi.flushWrite).not.toHaveBeenCalled()

    finish(saved('buffer'))
    await vi.advanceTimersByTimeAsync(0)
    expect(test.controller.isDirty()).toBe(false)
  })

  it('raises a conflict instead of clearing the buffer when the file is deleted externally', async () => {
    const absent: DocumentSnapshot = {
      documentPath: PATH,
      text: '',
      exists: false,
      mtimeMs: null,
      hash: null
    }
    const saveApi = api({ readDocument: vi.fn(async () => absent) })
    const test = harness(saveApi, 'my precious words')

    await test.controller.checkExternal()

    expect(test.reloads).toEqual([])
    expect(test.getText()).toBe('my precious words')
    expect(test.controller.isConflicted()).toBe(true)
    expect(test.conflicts.at(-1)?.disk.exists).toBe(false)
  })

  it('still flushes synchronously on quit when a conflict banner is up', async () => {
    const saveApi = api({ readDocument: vi.fn(async () => snapshot('outside', 'h2')) })
    const test = harness(saveApi, 'unsaved mine')

    test.controller.touch()
    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)

    test.controller.flushSync()

    expect(saveApi.flushWrite).toHaveBeenCalledWith(PATH, 'unsaved mine', INITIAL)
  })

  it('clears the conflict on the close flush so the second close hook writes nothing', async () => {
    const saveApi = api({ readDocument: vi.fn(async () => snapshot('outside', 'h2')) })
    const test = harness(saveApi, 'unsaved mine')

    test.controller.touch()
    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)

    test.controller.flushSync()
    expect(saveApi.flushWrite).toHaveBeenCalledTimes(1)
    expect(test.controller.isConflicted()).toBe(false)

    // `beforeunload` then `pagehide`: the conflict copy is already written, so
    // the second hook must not send another synchronous write.
    test.controller.flushSync()
    expect(saveApi.flushWrite).toHaveBeenCalledTimes(1)
  })

  it('adopts a stamp written by another view, so the next save is not a conflict', async () => {
    vi.useFakeTimers()
    const saveApi = api()
    const test = harness(saveApi)
    const agendaStamp: DocumentStamp = { exists: true, mtimeMs: 7, hash: 'agenda' }

    test.controller.touch()
    test.controller.adoptDisk(agendaStamp)

    expect(test.controller.isDirty()).toBe(false)
    expect(test.controller.isConflicted()).toBe(false)

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    expect(saveApi.write).toHaveBeenCalledWith(PATH, 'buffer', agendaStamp)
  })

  it('strips Electron IPC wrapper prefixes from save failure reasons', () => {
    expect(
      reasonOf(new Error("Error invoking remote method 'doc:write': Error: EACCES: permission denied"))
    ).toBe('EACCES: permission denied')
  })
})

describe('contentHash', () => {
  it("matches main's SHA-256 stamp for the same bytes", () => {
    // Padding boundaries matter: 55 bytes is the last that fits one block.
    const samples = [
      '',
      'a',
      'Alpha v1',
      'Émile — ☕',
      'x'.repeat(55),
      'x'.repeat(56),
      'x'.repeat(63),
      'x'.repeat(64),
      'y'.repeat(1_000)
    ]

    for (const sample of samples) {
      expect(contentHash(sample)).toBe(hashOf(sample))
    }
  })
})

const ABSENT: DocumentSnapshot = {
  documentPath: PATH,
  text: '',
  exists: false,
  mtimeMs: null,
  hash: null
}

describe('reloadFromDisk', () => {
  it('refuses to reload a Document removed on disk, keeping the only copy', async () => {
    const saveApi = api({ readDocument: vi.fn(async () => ABSENT) })
    const test = harness(saveApi, 'my precious words')

    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)

    await test.controller.reloadFromDisk()

    // Adopting the empty read would erase the only copy of the buffer.
    expect(test.reloads).toEqual([])
    expect(test.getText()).toBe('my precious words')
    expect(test.controller.isConflicted()).toBe(true)
    expect(test.controller.isDirty()).toBe(true)
    expect(test.states.at(-1)).toEqual({ kind: 'error', reason: REMOVED_REASON })
  })

  it('is not a one-way latch: a Document back on disk reloads normally', async () => {
    const readDocument = vi
      .fn<SaveApi['readDocument']>()
      .mockResolvedValueOnce(ABSENT)
      .mockResolvedValueOnce(ABSENT)
      .mockResolvedValueOnce(snapshot('back', 'h9'))
    const test = harness(api({ readDocument }), 'my precious words')

    await test.controller.checkExternal()
    await test.controller.reloadFromDisk()
    expect(test.reloads).toEqual([])

    await test.controller.reloadFromDisk()

    expect(test.reloads).toEqual(['back'])
    expect(test.getText()).toBe('back')
    expect(test.controller.isDirty()).toBe(false)
    expect(test.controller.isConflicted()).toBe(false)
    expect(test.states.at(-1)).toEqual({ kind: 'saved' })
  })

  it('adopts the disk bytes and clears the conflict when the file is there', async () => {
    const saveApi = api({ readDocument: vi.fn(async () => snapshot('outside', 'h2')) })
    const test = harness(saveApi, 'mine')

    test.controller.touch()
    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)

    await test.controller.reloadFromDisk()

    expect(test.reloads).toEqual(['outside'])
    expect(test.controller.isDirty()).toBe(false)
    expect(test.controller.isConflicted()).toBe(false)
    expect(test.states.at(-1)).toEqual({ kind: 'saved' })
  })

  it('switches the banner from changed to removed when the file disappears after a conflict', async () => {
    const readDocument = vi
      .fn<SaveApi['readDocument']>()
      .mockResolvedValueOnce(snapshot('outside', 'h2'))
      .mockResolvedValueOnce(ABSENT)
    const test = harness(api({ readDocument }), 'mine')

    test.controller.touch()
    await test.controller.checkExternal()
    expect(test.controller.isConflicted()).toBe(true)
    expect(test.conflicts.at(-1)?.disk.exists).toBe(true)

    await test.controller.reloadFromDisk()

    // The banner must not keep offering Reload for a file that is now gone.
    expect(test.reloads).toEqual([])
    expect(test.controller.isConflicted()).toBe(true)
    expect(test.conflicts.at(-1)?.disk.exists).toBe(false)
    expect(test.states.at(-1)).toEqual({ kind: 'error', reason: REMOVED_REASON })
  })
})

interface Racing {
  write: SaveApi['write']
  flushWrite: SaveApi['flushWrite']
  /** Answer the n-th in-flight write, as main would once it has written it. */
  reply: (index: number, result: DocumentWriteResult) => void
}

/**
 * A fake main that handles each `write` message synchronously (writing the
 * bytes when the stamp matches, as `ipcMain.handle` does) but replies on the
 * asynchronous promise the renderer awaits. `flushWrite` is the synchronous
 * quit path and writes a conflict copy when the stamp does not match.
 */
function racingApi(disk: ReturnType<typeof liveDisk>, copyPath = '/notes/copy.md'): Racing {
  const replies: Array<(result: DocumentWriteResult) => void> = []

  const write = vi.fn((_path: string, text: string, expected: DocumentStamp) => {
    if (stampsMatch(expected, disk.stamp())) disk.put(text)
    return new Promise<DocumentWriteResult>((resolve) => {
      replies.push(resolve)
    })
  })

  const flushWrite = vi.fn(
    (_path: string, text: string, expected: DocumentStamp): DocumentWriteResult => {
      const documentPath = stampsMatch(expected, disk.stamp()) ? PATH : copyPath
      if (documentPath === PATH) disk.put(text)
      return { kind: 'saved', documentPath, text, exists: true, mtimeMs: 6, hash: hashOf(text) }
    }
  )

  return {
    write,
    flushWrite,
    reply: (index, result) => {
      replies[index]?.(result)
    }
  }
}

describe('flushSync during an in-flight write', () => {
  it('writes the newer text over its own in-flight save instead of a bogus copy', async () => {
    vi.useFakeTimers()
    const disk = liveDisk('opened', 'h1')
    const racing = racingApi(disk)
    const test = harness(
      api({ write: racing.write, flushWrite: racing.flushWrite }),
      'Alpha v1'
    )

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)
    expect(racing.write).toHaveBeenCalledWith(PATH, 'Alpha v1', INITIAL)

    // The user keeps typing and closes before the async reply arrives.
    test.setText('Alpha v2')
    test.controller.touch()
    test.controller.flushSync()

    // Main has already written Alpha v1; the flush must expect those bytes,
    // not the stale S0 stamp, or it manufactures a conflict copy.
    expect(racing.flushWrite).toHaveBeenCalledWith(PATH, 'Alpha v2', {
      exists: true,
      mtimeMs: null,
      hash: hashOf('Alpha v1')
    })
    expect(disk.text()).toBe('Alpha v2')
    expect(test.controller.documentPath()).toBe(PATH)
    expect(test.controller.isDirty()).toBe(false)
  })

  it('ignores the older reply once a newer flush has written the buffer', async () => {
    vi.useFakeTimers()
    const disk = liveDisk('opened', 'h1')
    const racing = racingApi(disk)
    const test = harness(
      api({ write: racing.write, flushWrite: racing.flushWrite }),
      'Alpha v1'
    )

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)
    test.setText('Alpha v2')
    test.controller.touch()
    test.controller.flushSync()

    racing.reply(0, saved('Alpha v1', PATH, hashOf('Alpha v1')))
    await vi.advanceTimersByTimeAsync(0)

    // The stale result must not rewind the stamp to the bytes it wrote.
    expect(test.controller.documentPath()).toBe(PATH)
    expect(test.controller.isDirty()).toBe(false)

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    expect(racing.write).toHaveBeenLastCalledWith(PATH, 'Alpha v2', {
      exists: true,
      mtimeMs: 6,
      hash: hashOf('Alpha v2')
    })
  })

  it('still refuses to clobber a genuine external edit made during the flight', async () => {
    vi.useFakeTimers()
    const disk = liveDisk('opened', 'h1')
    const racing = racingApi(disk)
    const test = harness(
      api({ write: racing.write, flushWrite: racing.flushWrite }),
      'Alpha v1'
    )

    test.controller.touch()
    await vi.advanceTimersByTimeAsync(500)

    // Another editor writes while our save of Alpha v1 is still in flight.
    disk.put('theirs')

    test.setText('Alpha v2')
    test.controller.touch()
    test.controller.flushSync()

    expect(racing.flushWrite).toHaveBeenCalledWith(PATH, 'Alpha v2', {
      exists: true,
      mtimeMs: null,
      hash: hashOf('Alpha v1')
    })
    expect(disk.text()).toBe('theirs')
    expect(test.controller.documentPath()).toBe('/notes/copy.md')
    expect(test.controller.isDirty()).toBe(false)
  })
})

describe('SaveBanner', () => {
  function mount(): {
    banner: SaveBanner
    element: HTMLElement
    reload: HTMLButtonElement
    copy: HTMLButtonElement
    onReload: () => void
    onSaveCopy: () => void
  } {
    const element = document.createElement('div')
    const onReload = vi.fn()
    const onSaveCopy = vi.fn()
    const banner = new SaveBanner(element, { onReload, onSaveCopy })
    const reload = element.querySelector<HTMLButtonElement>('[data-action="reload"]')
    const copy = element.querySelector<HTMLButtonElement>('[data-action="copy"]')
    if (reload === null || copy === null) throw new Error('the banner needs both actions')
    return { banner, element, reload, copy, onReload, onSaveCopy }
  }

  it('offers Reload and Save as copy when the file changed', () => {
    const { banner, element, reload, copy, onReload, onSaveCopy } = mount()

    banner.show(BANNER_CHANGED)

    expect(element.hidden).toBe(false)
    expect(element.textContent).toContain(BANNER_CHANGED)
    expect(reload.hidden).toBe(false)
    expect(copy.hidden).toBe(false)

    reload.click()
    copy.click()
    expect(onReload).toHaveBeenCalledTimes(1)
    expect(onSaveCopy).toHaveBeenCalledTimes(1)
  })

  it('omits Reload from disk when the file was removed', () => {
    const { banner, element, reload, copy } = mount()

    banner.show(BANNER_REMOVED)

    expect(element.textContent).toContain(BANNER_REMOVED)
    // Reloading an empty read would erase the only copy of the buffer.
    expect(reload.hidden).toBe(true)
    expect(copy.hidden).toBe(false)
  })

  it('honours an explicit canReload flag and hides on demand', () => {
    const { banner, element, reload } = mount()

    banner.show(BANNER_CHANGED, { canReload: false })
    expect(reload.hidden).toBe(true)

    banner.show(BANNER_REMOVED, { canReload: true })
    expect(reload.hidden).toBe(false)

    banner.hide()
    expect(element.hidden).toBe(true)
  })
})
