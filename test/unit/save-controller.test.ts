import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  DocumentSaved,
  DocumentSnapshot,
  DocumentStamp,
  DocumentWriteResult,
  OrgxApi
} from '../../src/shared/api'
import {
  createSaveController,
  reasonOf,
  type SaveConflict,
  type SaveState
} from '../../src/renderer/src/save-controller'

type SaveApi = Pick<OrgxApi, 'write' | 'readDocument' | 'saveCopy' | 'flushWrite'>

const PATH = '/notes/2026-12-07.md'
const INITIAL: DocumentStamp = { exists: true, mtimeMs: 1, hash: 'h1' }

function saved(text: string, documentPath = PATH, hash = 'h2'): DocumentSaved {
  return { kind: 'saved', documentPath, text, exists: true, mtimeMs: 2, hash }
}

function snapshot(text: string, hash: string, documentPath = PATH): DocumentSnapshot {
  return { documentPath, text, exists: true, mtimeMs: 9, hash }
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

  return { controller, states, conflicts, reloads, getText: () => current }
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
