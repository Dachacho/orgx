import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inspectStoredWorkspace, MISSING_WORKSPACE_NOTICE } from '../../src/main/session'
import type { ConfigStore } from '../../src/main/workspace'

// session.ts reads `app.isPackaged` at import time and reaches for dialog when
// picking a folder. Neither is needed to inspect a remembered path.
vi.mock('electron', () => ({ app: { isPackaged: false }, dialog: {} }))

let root: string

function fakeStore(stored: string | null): ConfigStore {
  return {
    read: vi.fn(() => stored),
    write: vi.fn(),
    clear: vi.fn(),
    isWelcomed: vi.fn(() => false),
    markWelcomed: vi.fn()
  }
}

function readableDirectory(): string {
  const workspace = join(root, 'workspace')
  mkdirSync(workspace)
  return workspace
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orgx-session-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('inspectStoredWorkspace', () => {
  it('is cold when nothing was ever remembered', () => {
    const store = fakeStore(null)

    expect(inspectStoredWorkspace(store)).toEqual({ kind: 'cold' })
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('is warm for a readable directory', () => {
    const workspace = readableDirectory()
    const store = fakeStore(workspace)

    expect(inspectStoredWorkspace(store)).toEqual({ kind: 'warm', path: workspace })
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('falls back to the picker when a regular file replaced the Workspace', () => {
    const stored = join(root, 'workspace')
    writeFileSync(stored, 'not a folder', 'utf8')
    const store = fakeStore(stored)

    expect(inspectStoredWorkspace(store)).toEqual({
      kind: 'missing',
      notice: MISSING_WORKSPACE_NOTICE
    })
    expect(store.clear).toHaveBeenCalledTimes(1)
  })

  it('treats a symlink to a file as missing, not as a directory', () => {
    const file = join(root, 'notes.md')
    writeFileSync(file, '# Notes\n', 'utf8')
    const stored = join(root, 'workspace')
    symlinkSync(file, stored)
    const store = fakeStore(stored)

    expect(inspectStoredWorkspace(store)).toEqual({
      kind: 'missing',
      notice: MISSING_WORKSPACE_NOTICE
    })
    expect(store.clear).toHaveBeenCalledTimes(1)
  })

  // Root reads a 0o000 directory anyway, so there is nothing to assert there.
  it.skipIf(process.getuid?.() === 0)(
    'falls back to the picker when the Workspace is unreadable',
    () => {
      const stored = readableDirectory()
      const store = fakeStore(stored)
      chmodSync(stored, 0o000)

      try {
        expect(inspectStoredWorkspace(store)).toEqual({
          kind: 'missing',
          notice: MISSING_WORKSPACE_NOTICE
        })
        expect(store.clear).toHaveBeenCalledTimes(1)
      } finally {
        chmodSync(stored, 0o755)
      }
    }
  )
})
