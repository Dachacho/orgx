import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, renameDocument } from '../../src/main/documents'

const roots: string[] = []

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'orgx-documents-'))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('createDocument', () => {
  it('creates <title>.md without writing into any other Document', () => {
    const root = workspace()
    const result = createDocument(root, 'Plan', 'body\n')

    expect(result.kind).toBe('created')
    expect(result.title).toBe('Plan')
    expect(result.documentPath).toBe(join(root, 'Plan.md'))
    expect(readFileSync(result.documentPath, 'utf8')).toBe('body\n')
    expect(result.stamp.exists).toBe(true)
  })

  it('falls back to Untitled and numbers without clobbering', () => {
    const root = workspace()
    writeFileSync(join(root, 'Untitled.md'), 'first', 'utf8')

    const result = createDocument(root, '   ', 'second')
    expect(result.title).toBe('Untitled 2')
    expect(readFileSync(join(root, 'Untitled.md'), 'utf8')).toBe('first')
    expect(readFileSync(join(root, 'Untitled 2.md'), 'utf8')).toBe('second')
  })

  it('opens an existing exact Title when there are no words to write', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'old', 'utf8')

    const result = createDocument(root, 'Plan', '')
    expect(result.kind).toBe('existing')
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('old')
  })

  it('creates a numbered sibling rather than clobbering a typed Title', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'old', 'utf8')

    const result = createDocument(root, 'Plan', 'new')
    expect(result.title).toBe('Plan 2')
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('old')
    expect(readFileSync(join(root, 'Plan 2.md'), 'utf8')).toBe('new')
  })

  it('sanitizes the filename', () => {
    const root = workspace()
    createDocument(root, 'a/b:c', '')
    expect(readdirSync(root)).toEqual(['a-b-c.md'])
  })
})

describe('renameDocument', () => {
  it('renames with one filesystem step and keeps the bytes', () => {
    const root = workspace()
    writeFileSync(join(root, 'Old.md'), 'body\n', 'utf8')

    const result = renameDocument(root, join(root, 'Old.md'), 'New')
    expect(result.kind).toBe('renamed')
    if (result.kind !== 'renamed') throw new Error('rename was refused')
    expect(result.documentPath).toBe(join(root, 'New.md'))
    expect(readFileSync(join(root, 'New.md'), 'utf8')).toBe('body\n')
    expect(readdirSync(root)).toEqual(['New.md'])
  })

  it('refuses a collision and leaves both files untouched', () => {
    const root = workspace()
    writeFileSync(join(root, 'Old.md'), 'one', 'utf8')
    writeFileSync(join(root, 'New.md'), 'two', 'utf8')

    const result = renameDocument(root, join(root, 'Old.md'), 'New')
    expect(result).toEqual({ kind: 'refused', reason: 'collision' })
    expect(readFileSync(join(root, 'Old.md'), 'utf8')).toBe('one')
    expect(readFileSync(join(root, 'New.md'), 'utf8')).toBe('two')
  })

  it('refuses to rename a Daily Document', () => {
    const root = workspace()
    writeFileSync(join(root, '2026-12-07.md'), 'today', 'utf8')

    const result = renameDocument(root, join(root, '2026-12-07.md'), 'Yesterday')
    expect(result).toEqual({ kind: 'refused', reason: 'daily' })
  })

  it('refuses an empty Title', () => {
    const root = workspace()
    writeFileSync(join(root, 'Old.md'), 'body', 'utf8')
    expect(renameDocument(root, join(root, 'Old.md'), '///')).toEqual({
      kind: 'refused',
      reason: 'invalid'
    })
  })

  it('refuses a path outside the Workspace', () => {
    const root = workspace()
    const outside = workspace()
    writeFileSync(join(outside, 'Outside.md'), 'body', 'utf8')

    expect(() => renameDocument(root, join(outside, 'Outside.md'), 'Stolen')).toThrow(
      /inside the Workspace/
    )
  })
})
