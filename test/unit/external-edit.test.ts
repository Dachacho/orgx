import { describe, expect, it } from 'vitest'
import type { DocumentStamp } from '../../src/shared/api'
import {
  externalChange,
  stampsMatch,
  type ExternalVerdict
} from '../../src/renderer/src/external-edit'

const SAVED = { exists: true, mtimeMs: 1000, hash: 'h1' }
const TOUCHED = { exists: true, mtimeMs: 2000, hash: 'h1' }
const CHANGED = { exists: true, mtimeMs: 2000, hash: 'h2' }
const ABSENT = { exists: false, mtimeMs: null, hash: null }

function verdict(expected: DocumentStamp, actual: DocumentStamp, dirty: boolean): ExternalVerdict {
  return externalChange(expected, actual, dirty)
}

describe('stampsMatch', () => {
  it('ignores mtime when the bytes are identical', () => {
    expect(stampsMatch(SAVED, TOUCHED)).toBe(true)
    expect(stampsMatch(SAVED, CHANGED)).toBe(false)
  })

  it('treats absence as a stamp of its own', () => {
    expect(stampsMatch(ABSENT, ABSENT)).toBe(true)
    expect(stampsMatch(ABSENT, CHANGED)).toBe(false)
    expect(stampsMatch(SAVED, ABSENT)).toBe(false)
  })
})

describe('externalChange', () => {
  it('leaves a touched but byte-identical file alone', () => {
    expect(verdict(SAVED, TOUCHED, false)).toBe('unchanged')
    expect(verdict(SAVED, TOUCHED, true)).toBe('unchanged')
  })

  it('reloads a clean buffer when the disk changed', () => {
    expect(verdict(SAVED, CHANGED, false)).toBe('reload')
  })

  it('raises a conflict instead of writing over a dirty buffer', () => {
    expect(verdict(SAVED, CHANGED, true)).toBe('conflict')
  })

  it('notices a file appearing or disappearing, and never silently wipes on delete', () => {
    expect(verdict(ABSENT, CHANGED, false)).toBe('reload')
    expect(verdict(ABSENT, CHANGED, true)).toBe('conflict')
    expect(verdict(SAVED, ABSENT, false)).toBe('conflict')
    expect(verdict(SAVED, ABSENT, true)).toBe('conflict')
  })
})
