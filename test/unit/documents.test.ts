import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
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

/** Whether this volume treats `Probe-Case.md` and `probe-case.md` as one file. */
function caseInsensitiveVolume(): boolean {
  const root = workspace()
  writeFileSync(join(root, 'Probe-Case.md'), '', 'utf8')
  return existsSync(join(root, 'probe-case.md'))
}

/** Whether this volume treats NFC and NFD spellings as one filename. */
function normalizationInsensitiveVolume(): boolean {
  const root = workspace()
  writeFileSync(join(root, 'Cafe\u0301-probe.md'), '', 'utf8')
  return existsSync(join(root, 'Caf\u00e9-probe.md'))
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

  it('returns the on-disk casing when an existing Title is typed differently', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'old', 'utf8')

    const result = createDocument(root, 'plan', '')

    if (caseInsensitiveVolume()) {
      const entry = readdirSync(root).find((name) => name.toLowerCase() === 'plan.md')
      expect(result.kind).toBe('existing')
      expect(entry).toBeDefined()
      expect(result.documentPath).toBe(join(root, entry ?? ''))
      expect(result.title).toBe('Plan')
      expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('old')
      return
    }

    // A case-sensitive volume has two Documents; typing `plan` creates `plan.md`.
    expect(result.kind).toBe('created')
    expect(result.documentPath).toBe(join(root, 'plan.md'))
  })

  it('returns the on-disk Unicode form when an existing Title is typed normalized', () => {
    const root = workspace()
    const nfd = 'Cafe\u0301.md'
    const nfc = 'Caf\u00e9.md'
    writeFileSync(join(root, nfd), 'old', 'utf8')

    const result = createDocument(root, 'Caf\u00e9', '')

    if (normalizationInsensitiveVolume()) {
      const entry = readdirSync(root).find((name) => name.normalize('NFC') === nfc)
      expect(result.kind).toBe('existing')
      expect(entry).toBeDefined()
      expect(result.documentPath).toBe(join(root, entry ?? ''))
      expect(result.title.normalize('NFC')).toBe('Caf\u00e9')
      return
    }

    // A normalization-sensitive volume keeps NFC and NFD as distinct Documents.
    expect(result.kind).toBe('created')
    expect(result.documentPath).toBe(join(root, nfc))
    expect(readFileSync(join(root, nfd), 'utf8')).toBe('old')
  })

  it('creates a numbered sibling rather than clobbering a typed Title', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'old', 'utf8')

    const result = createDocument(root, 'Plan', 'new')
    expect(result.title).toBe('Plan 2')
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('old')
    expect(readFileSync(join(root, 'Plan 2.md'), 'utf8')).toBe('new')
  })

  it('sanitizes the filename and preserves unsafe display Titles via title::', () => {
    const root = workspace()
    const created = createDocument(root, 'What is this?', '# Notes\n')
    expect(readdirSync(root)).toEqual(['What is this.md'])
    expect(created.title).toBe('What is this?')
    expect(readFileSync(created.documentPath, 'utf8')).toBe('title:: What is this?\n\n# Notes\n')
  })

  it('writes no title:: line for an ordinary filename-safe Title', () => {
    const root = workspace()
    const created = createDocument(root, 'Ordinary Note', '# Notes\n')
    expect(readdirSync(root)).toEqual(['Ordinary Note.md'])
    expect(created.title).toBe('Ordinary Note')
    expect(readFileSync(created.documentPath, 'utf8')).toBe('# Notes\n')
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

  it('refuses to rename over a symlink pointing at the Document', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'body\n', 'utf8')
    symlinkSync('Plan.md', join(root, 'New.md'))

    const result = renameDocument(root, join(root, 'Plan.md'), 'New')

    // A symlink is a distinct entry, not the Document it resolves to: renaming
    // over it would silently replace the link instead of refusing the collision.
    expect(result).toEqual({ kind: 'refused', reason: 'collision' })
    expect(lstatSync(join(root, 'New.md')).isSymbolicLink()).toBe(true)
    expect(readlinkSync(join(root, 'New.md'))).toBe('Plan.md')
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('body\n')
  })

  it('treats a case-only rename as one file only when the volume does', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'one', 'utf8')

    if (caseInsensitiveVolume()) {
      const renamed = renameDocument(root, join(root, 'Plan.md'), 'PLAN')
      expect(renamed.kind).toBe('renamed')
      if (renamed.kind !== 'renamed') throw new Error('rename was refused')
      expect(renamed.documentPath).toBe(join(root, 'PLAN.md'))
      expect(readdirSync(root)).toEqual(['PLAN.md'])
      expect(readFileSync(join(root, 'PLAN.md'), 'utf8')).toBe('one')
      return
    }

    // On a case-sensitive volume `Plan.md` and `PLAN.md` are distinct Documents.
    writeFileSync(join(root, 'PLAN.md'), 'two', 'utf8')

    const refused = renameDocument(root, join(root, 'Plan.md'), 'PLAN')
    expect(refused).toEqual({ kind: 'refused', reason: 'collision' })
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('one')
    expect(readFileSync(join(root, 'PLAN.md'), 'utf8')).toBe('two')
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

  it('adds and removes title:: when renaming to or from unsafe characters', () => {
    const root = workspace()
    writeFileSync(join(root, 'Plan.md'), 'body\n', 'utf8')

    const questioned = renameDocument(root, join(root, 'Plan.md'), 'Plan?')
    expect(questioned.kind).toBe('renamed')
    if (questioned.kind !== 'renamed') throw new Error('rename was refused')
    expect(questioned.title).toBe('Plan?')
    expect(questioned.documentPath).toBe(join(root, 'Plan.md'))
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('title:: Plan?\n\nbody\n')

    const plain = renameDocument(root, join(root, 'Plan.md'), 'Plan')
    expect(plain.kind).toBe('renamed')
    if (plain.kind !== 'renamed') throw new Error('rename was refused')
    expect(plain.title).toBe('Plan')
    expect(readFileSync(join(root, 'Plan.md'), 'utf8')).toBe('body\n')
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
