import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
  assertInsideWorkspace,
  conflictCopyPath,
  contentHash,
  flushDocument,
  formatConflictStamp,
  readDocumentSnapshot,
  saveConflictCopy,
  saveDocument,
  stampsMatch,
  writeDocumentAtomically,
  type AtomicFileSystem
} from '../../src/main/atomic-save'

const ABSENT = { exists: false, mtimeMs: null, hash: null } as const

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orgx-save-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function target(name = '2026-12-07.md'): string {
  return join(root, name)
}

describe('writeDocumentAtomically', () => {
  it('writes a same-directory temp file and renames it over the target', () => {
    const writes: Array<{ path: string; text: string }> = []
    const renames: Array<{ from: string; to: string }> = []
    const removed: string[] = []
    const directories: string[] = []

    const fake: AtomicFileSystem = {
      mkdir: (directory) => directories.push(directory),
      write: (path, text) => writes.push({ path, text }),
      rename: (from, to) => renames.push({ from, to }),
      remove: (path) => removed.push(path)
    }

    writeDocumentAtomically(target(), 'hello', fake)

    expect(directories).toEqual([root])
    expect(writes).toHaveLength(1)
    const temporary = writes[0]!
    expect(temporary.text).toBe('hello')
    expect(dirname(temporary.path)).toBe(root)
    expect(basename(temporary.path)).toMatch(/\.tmp$/)
    expect(temporary.path).not.toBe(target())

    // The target is reached by rename only, never by a direct write.
    expect(renames).toEqual([{ from: temporary.path, to: target() }])
    expect(removed).toEqual([])
  })

  it('removes the temp file and leaves the target untouched when the rename fails', () => {
    const removed: string[] = []
    const fake: AtomicFileSystem = {
      mkdir: () => {},
      write: () => {},
      rename: () => {
        throw new Error('disk full')
      },
      remove: (path) => removed.push(path)
    }

    expect(() => writeDocumentAtomically(target(), 'hello', fake)).toThrow(/disk full/)
    expect(removed).toHaveLength(1)
    expect(dirname(removed[0]!)).toBe(root)
  })

  it('leaves no temp file behind on a real write, including an overwrite', () => {
    const file = target()
    writeDocumentAtomically(file, 'first')
    writeDocumentAtomically(file, 'second')

    expect(readFileSync(file, 'utf8')).toBe('second')
    expect(readdirSync(root)).toEqual(['2026-12-07.md'])
  })
})

describe('readDocumentSnapshot', () => {
  it('reads text plus a stamp, and reports a missing file without throwing', () => {
    const missing = readDocumentSnapshot(target())
    expect(missing).toMatchObject({ exists: false, text: '', mtimeMs: null, hash: null })

    writeFileSync(target(), 'body', 'utf8')
    const snapshot = readDocumentSnapshot(target())
    expect(snapshot.exists).toBe(true)
    expect(snapshot.text).toBe('body')
    expect(snapshot.hash).toBe(contentHash('body'))
    expect(typeof snapshot.mtimeMs).toBe('number')
  })
})

describe('stampsMatch', () => {
  it('uses the content hash, so a touch without a byte change is not an edit', () => {
    const before = { exists: true, mtimeMs: 1, hash: contentHash('same') }
    const touched = { exists: true, mtimeMs: 999, hash: contentHash('same') }
    const changed = { exists: true, mtimeMs: 999, hash: contentHash('other') }

    expect(stampsMatch(before, touched)).toBe(true)
    expect(stampsMatch(before, changed)).toBe(false)
  })

  it('treats a file appearing or disappearing as a change', () => {
    expect(stampsMatch(ABSENT, { exists: false, mtimeMs: null, hash: null })).toBe(true)
    expect(stampsMatch(ABSENT, { exists: true, mtimeMs: 1, hash: contentHash('now') })).toBe(false)
    expect(
      stampsMatch({ exists: true, mtimeMs: 1, hash: contentHash('now') }, ABSENT)
    ).toBe(false)
  })
})

describe('saveDocument', () => {
  it('writes when the expected stamp still describes the disk', () => {
    const result = saveDocument(target(), 'first', ABSENT)

    expect(result.kind).toBe('saved')
    expect(readFileSync(target(), 'utf8')).toBe('first')
    expect(readdirSync(root)).toEqual(['2026-12-07.md'])
  })

  it('writes over its own previous save', () => {
    const first = saveDocument(target(), 'first', ABSENT)
    if (first.kind !== 'saved') throw new Error('setup failed')

    const second = saveDocument(target(), 'second', {
      exists: first.exists,
      mtimeMs: first.mtimeMs,
      hash: first.hash
    })

    expect(second.kind).toBe('saved')
    expect(readFileSync(target(), 'utf8')).toBe('second')
  })

  it('refuses to overwrite an external edit and reports the bytes it found', () => {
    const first = saveDocument(target(), 'mine', ABSENT)
    if (first.kind !== 'saved') throw new Error('setup failed')

    writeFileSync(target(), 'theirs', 'utf8')
    const result = saveDocument(target(), 'mine again', {
      exists: first.exists,
      mtimeMs: first.mtimeMs,
      hash: first.hash
    })

    expect(result.kind).toBe('conflict')
    if (result.kind !== 'conflict') throw new Error('expected a conflict')
    expect(result.disk.text).toBe('theirs')
    expect(result.disk.hash).toBe(contentHash('theirs'))
    expect(readFileSync(target(), 'utf8')).toBe('theirs')
  })
})

describe('flushDocument', () => {
  const now = new Date(2026, 11, 7, 9, 5, 3)

  it('writes the target when the disk still matches the expected stamp', () => {
    const flushed = flushDocument(target(), 'mine', ABSENT, now)

    expect(flushed.documentPath).toBe(target())
    expect(readFileSync(target(), 'utf8')).toBe('mine')
  })

  it('writes a conflict copy instead of clobbering an external edit on close', () => {
    const first = saveDocument(target(), 'mine', ABSENT)
    if (first.kind !== 'saved') throw new Error('setup failed')

    writeFileSync(target(), 'theirs', 'utf8')
    const copyPath = conflictCopyPath(target(), now)
    const flushed = flushDocument(
      target(),
      'mine again',
      { exists: first.exists, mtimeMs: first.mtimeMs, hash: first.hash },
      now
    )

    expect(flushed.documentPath).toBe(copyPath)
    expect(readFileSync(flushed.documentPath, 'utf8')).toBe('mine again')
    expect(readFileSync(target(), 'utf8')).toBe('theirs')
  })
})

describe('conflict copies', () => {
  const now = new Date(2026, 11, 7, 9, 5, 3)

  it('names the copy beside the document with the local timestamp', () => {
    expect(formatConflictStamp(now)).toBe('2026-12-07 09-05-03')
    expect(conflictCopyPath(target(), now)).toBe(
      join(root, '2026-12-07 (conflict 2026-12-07 09-05-03).md')
    )
  })

  it('writes the buffer to the copy and never touches the original', () => {
    writeFileSync(target(), 'theirs', 'utf8')
    const expectedPath = conflictCopyPath(target(), now)

    const result = saveConflictCopy(target(), 'mine', now)

    expect(result.kind).toBe('saved')
    expect(result.documentPath).toBe(expectedPath)
    expect(readFileSync(result.documentPath, 'utf8')).toBe('mine')
    expect(readFileSync(target(), 'utf8')).toBe('theirs')
  })

  it('does not overwrite a copy made in the same second', () => {
    writeFileSync(target(), 'theirs', 'utf8')

    const first = saveConflictCopy(target(), 'one', now)
    const second = saveConflictCopy(target(), 'two', now)

    expect(second.documentPath).not.toBe(first.documentPath)
    expect(basename(second.documentPath)).toMatch(/ 2\.md$/)
    expect(readFileSync(first.documentPath, 'utf8')).toBe('one')
    expect(readFileSync(second.documentPath, 'utf8')).toBe('two')
    expect(existsSync(target())).toBe(true)
  })
})

describe('assertInsideWorkspace', () => {
  it('allows files inside the workspace and refuses escapes', () => {
    expect(assertInsideWorkspace(root, join(root, 'nested', 'doc.md'))).toBe(
      join(root, 'nested', 'doc.md')
    )
    expect(() => assertInsideWorkspace(root, root)).toThrow(/inside the Workspace/i)
    expect(() => assertInsideWorkspace(root, join(root, '..', 'outside.md'))).toThrow(
      /inside the Workspace/i
    )
    expect(() => assertInsideWorkspace(root, '/etc/passwd')).toThrow(/inside the Workspace/i)
  })
})
