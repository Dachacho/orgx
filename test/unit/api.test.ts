import { describe, expect, it } from 'vitest'
import {
  parseBootstrapState,
  parseDocumentSnapshot,
  parseDocumentWriteResult,
  parseLaunchState
} from '../../src/shared/api'

describe('parseLaunchState', () => {
  it('accepts a notice, or its absence', () => {
    expect(parseLaunchState({ notice: null })).toEqual({ notice: null })
    expect(parseLaunchState({ notice: 'Your folder moved.' })).toEqual({
      notice: 'Your folder moved.'
    })
  })

  it('rejects a notice that is neither a string nor null', () => {
    expect(() => parseLaunchState({ notice: 42 })).toThrow(/notice/)
  })

  it('rejects a missing notice rather than passing undefined on', () => {
    expect(() => parseLaunchState({})).toThrow(/notice/)
  })

  it('rejects a value that is not an object', () => {
    expect(() => parseLaunchState(null)).toThrow(/object/)
    expect(() => parseLaunchState('not a launch')).toThrow(/object/)
  })
})

describe('parseBootstrapState', () => {
  const stamp = { exists: true, mtimeMs: 123, hash: 'abc' }
  const state = { documentPath: '/tmp/ws/2026-12-07.md', text: 'hello', exists: true, stamp }

  it('accepts a well-formed bootstrap', () => {
    expect(parseBootstrapState(state)).toEqual(state)
  })

  it('names the field that drifted', () => {
    expect(() => parseBootstrapState({ ...state, documentPath: 7 })).toThrow(/documentPath/)
    expect(() => parseBootstrapState({ ...state, text: undefined })).toThrow(/text/)
    expect(() => parseBootstrapState({ ...state, exists: 'yes' })).toThrow(/exists/)
    expect(() => parseBootstrapState({ ...state, stamp: null })).toThrow(/stamp/)
  })

  it('keeps only the fields it promises', () => {
    expect(parseBootstrapState({ ...state, extra: 'ignored' })).toEqual(state)
  })
})

describe('document stamps across IPC', () => {
  const snapshot = {
    documentPath: '/tmp/ws/2026-12-07.md',
    text: 'hello',
    exists: true,
    mtimeMs: 123,
    hash: 'abc'
  }

  it('parses a snapshot with its stamp', () => {
    expect(parseDocumentSnapshot(snapshot)).toEqual(snapshot)
  })

  it('parses a saved write and a conflict', () => {
    expect(parseDocumentWriteResult({ kind: 'saved', ...snapshot })).toEqual({
      kind: 'saved',
      ...snapshot
    })
    expect(
      parseDocumentWriteResult({
        kind: 'conflict',
        documentPath: snapshot.documentPath,
        disk: snapshot
      })
    ).toEqual({ kind: 'conflict', documentPath: snapshot.documentPath, disk: snapshot })
  })

  it('rejects a malformed stamp instead of passing undefined through', () => {
    expect(() => parseDocumentSnapshot({ ...snapshot, mtimeMs: 'now' })).toThrow(/mtimeMs/)
    expect(() => parseDocumentSnapshot({ ...snapshot, hash: 7 })).toThrow(/hash/)
    expect(() => parseDocumentWriteResult({ kind: 'other' })).toThrow(/kind/)
  })
})
