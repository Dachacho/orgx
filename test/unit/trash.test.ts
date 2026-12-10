import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUndoStore } from '../../src/main/undo-store'
import { createWorkspaceIndex } from '../../src/main/workspace-index'
import { trashDocument, type TrashItem } from '../../src/main/trash'

const roots: string[] = []

interface Box {
  root: string
  workspace: string
  trash: string
}

function box(): Box {
  const root = mkdtempSync(join(tmpdir(), 'orgx-trash-'))
  roots.push(root)
  const workspace = join(root, 'workspace')
  const trash = join(root, 'trash')
  mkdirSync(workspace)
  return { root, workspace, trash }
}

/** A deterministic stand-in for the OS Trash: move the file, never unlink it. */
function trashItemInto(directory: string): TrashItem {
  return async (documentPath) => {
    mkdirSync(directory, { recursive: true })
    renameSync(documentPath, join(directory, basename(documentPath)))
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('trashDocument', () => {
  it('moves a topic Document to the Trash and reports its Title', async () => {
    const { workspace, trash } = box()
    const documentPath = join(workspace, 'Alpha.md')
    writeFileSync(documentPath, '# Alpha\nalpha body\n', 'utf8')

    const spy = vi.fn(trashItemInto(trash))
    const result = await trashDocument({ workspace, documentPath, trashItem: spy })

    expect(result).toEqual({ kind: 'trashed', documentPath, title: 'Alpha' })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(documentPath)
    expect(existsSync(documentPath)).toBe(false)
    // Reversible: the bytes are intact in the Trash stand-in.
    expect(readFileSync(join(trash, 'Alpha.md'), 'utf8')).toBe('# Alpha\nalpha body\n')
  })

  it('uses the title:: Display Title when the filename is sanitized', async () => {
    const { workspace, trash } = box()
    const documentPath = join(workspace, 'What is this.md')
    writeFileSync(documentPath, 'title:: What is this?\n\nbody\n', 'utf8')

    const result = await trashDocument({
      workspace,
      documentPath,
      trashItem: trashItemInto(trash)
    })

    expect(result).toEqual({ kind: 'trashed', documentPath, title: 'What is this?' })
  })

  it('refuses a Daily Document and never reaches the Trash', async () => {
    const { workspace, trash } = box()
    const documentPath = join(workspace, '2026-12-10.md')
    writeFileSync(documentPath, '# Today\n', 'utf8')

    const spy = vi.fn(trashItemInto(trash))
    const result = await trashDocument({ workspace, documentPath, trashItem: spy })

    expect(result).toEqual({ kind: 'refused', reason: 'daily' })
    expect(spy).not.toHaveBeenCalled()
    expect(existsSync(documentPath)).toBe(true)
  })

  it('refuses a path that escapes the Workspace', async () => {
    const { workspace, root, trash } = box()
    const outside = join(root, 'outside.md')
    writeFileSync(outside, '# Outside\n', 'utf8')

    const spy = vi.fn(trashItemInto(trash))
    const result = await trashDocument({
      workspace,
      documentPath: join(workspace, '..', 'outside.md'),
      trashItem: spy
    })

    expect(result).toEqual({ kind: 'refused', reason: 'invalid' })
    expect(spy).not.toHaveBeenCalled()
    expect(existsSync(outside)).toBe(true)
  })

  it('refuses a missing file cleanly', async () => {
    const { workspace, trash } = box()
    const spy = vi.fn(trashItemInto(trash))

    const result = await trashDocument({
      workspace,
      documentPath: join(workspace, 'Gone.md'),
      trashItem: spy
    })

    expect(result).toEqual({ kind: 'refused', reason: 'missing' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('prunes the Workspace Index and the undo store only after the move', async () => {
    const { root, workspace, trash } = box()
    const documentPath = join(workspace, 'Alpha.md')
    writeFileSync(documentPath, '# Alpha\n', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: join(root, 'index.json') })
    expect(index.documents().map((document) => document.title)).toContain('Alpha')

    const undoStore = createUndoStore(join(root, 'undo'))
    undoStore.save(documentPath, { doc: '# Alpha\n' })

    await trashDocument({
      workspace,
      documentPath,
      trashItem: trashItemInto(trash),
      index,
      undoStore
    })

    expect(index.lookup(documentPath)).toBeNull()
    expect(index.documents().map((document) => document.title)).not.toContain('Alpha')
    expect(undoStore.load(documentPath)).toBeNull()
  })

  it('leaves the file and derived state alone when the Trash move fails', async () => {
    const { root, workspace } = box()
    const documentPath = join(workspace, 'Alpha.md')
    writeFileSync(documentPath, '# Alpha\n', 'utf8')

    const index = createWorkspaceIndex({ workspace, cacheFile: join(root, 'index.json') })
    index.documents()
    const undoStore = createUndoStore(join(root, 'undo'))
    undoStore.save(documentPath, { doc: '# Alpha\n' })

    await expect(
      trashDocument({
        workspace,
        documentPath,
        trashItem: async () => {
          throw new Error('no Trash here')
        },
        index,
        undoStore
      })
    ).rejects.toThrow('no Trash here')

    expect(existsSync(documentPath)).toBe(true)
    expect(index.lookup(documentPath)).not.toBeNull()
    expect(undoStore.load(documentPath)).toEqual({ doc: '# Alpha\n' })
  })
})
