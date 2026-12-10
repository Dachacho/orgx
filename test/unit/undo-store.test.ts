import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createUndoStore } from '../../src/main/undo-store'

let root: string
let directory: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orgx-undo-'))
  directory = join(root, 'undo')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('createUndoStore', () => {
  it('round-trips a snapshot for one document', () => {
    const store = createUndoStore(directory)
    const state = {
      doc: 'hello',
      selection: { anchor: 0, head: 0 },
      history: { done: [], undone: [] }
    }

    store.save('/notes/day.md', state)

    expect(createUndoStore(directory).load('/notes/day.md')).toEqual(state)
  })

  it('keeps documents apart even with the same filename', () => {
    const store = createUndoStore(directory)

    store.save('/one/day.md', { doc: 'one' })
    store.save('/two/day.md', { doc: 'two' })

    expect(store.load('/one/day.md')).toEqual({ doc: 'one' })
    expect(store.load('/two/day.md')).toEqual({ doc: 'two' })
  })

  it('returns null for a missing, corrupt or foreign snapshot', () => {
    const store = createUndoStore(directory)
    store.save('/notes/day.md', { doc: 'hello' })

    expect(store.load('/notes/missing.md')).toBeNull()

    const file = join(directory, readdirSync(directory)[0]!)
    writeFileSync(file, '{ not json')
    expect(store.load('/notes/day.md')).toBeNull()

    writeFileSync(
      file,
      JSON.stringify({ version: 1, documentPath: '/somewhere/else.md', state: { doc: 'x' } })
    )
    expect(store.load('/notes/day.md')).toBeNull()
  })

  it('lives outside the workspace it describes', () => {
    const workspace = join(root, 'workspace')
    mkdirSync(workspace)
    const store = createUndoStore(directory)

    store.save(join(workspace, 'day.md'), { doc: 'hello' })

    expect(readdirSync(workspace)).toEqual([])
    expect(readdirSync(directory)).toHaveLength(1)
  })

  it('prunes the oldest snapshots beyond the retention count', () => {
    const store = createUndoStore(directory, { keep: 2 })
    for (const name of ['a', 'b', 'c']) store.save(join(root, `${name}.md`), { doc: name })

    const files = readdirSync(directory).map((name) => join(directory, name))
    const byDocument = new Map(
      files.map((file) => [JSON.parse(readFileSync(file, 'utf8')).state.doc as string, file])
    )
    ;['a', 'b', 'c'].forEach((name, index) => {
      const file = byDocument.get(name)
      if (file === undefined) throw new Error(`missing snapshot for ${name}`)
      const time = new Date(2026, 0, index + 1)
      utimesSync(file, time, time)
    })

    store.prune()

    expect(readdirSync(directory)).toHaveLength(2)
    expect(store.load(join(root, 'c.md'))).toEqual({ doc: 'c' })
  })

  it('does not store a value that is not a state object', () => {
    const store = createUndoStore(directory)

    store.save('/notes/day.md', 'not a state')

    expect(store.load('/notes/day.md')).toBeNull()
  })

  it('forgets one Document without touching the others', () => {
    const store = createUndoStore(directory)
    store.save('/notes/day.md', { doc: 'day' })
    store.save('/notes/other.md', { doc: 'other' })

    store.remove('/notes/day.md')

    expect(store.load('/notes/day.md')).toBeNull()
    expect(store.load('/notes/other.md')).toEqual({ doc: 'other' })
  })

  it('never leaves a partially written snapshot behind', () => {
    const store = createUndoStore(directory)
    store.save('/notes/day.md', { doc: 'hello' })

    const files = readdirSync(directory)
    expect(files.every((name) => name.endsWith('.json'))).toBe(true)
    expect(files.some((name) => name.endsWith('.tmp'))).toBe(false)
  })

  it('sweeps a temporary file left by a crash', () => {
    const store = createUndoStore(directory)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'crashed.json.tmp'), 'half a snapshot')

    store.prune()

    expect(readdirSync(directory).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })
})
