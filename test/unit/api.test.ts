import { describe, expect, it } from 'vitest'
import {
  parseBootstrapState,
  parseCreateDocumentResult,
  parseDocumentSnapshot,
  parseDocumentSummaries,
  parseDocumentWriteResult,
  parseLaunchState,
  parseRenameDocumentResult,
  parseSearchRecords,
  parseSwitcherRecords,
  parseTrashDocumentResult,
  parseUiPrefs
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

describe('navigation payloads across IPC', () => {
  const stamp = { exists: true, mtimeMs: 1, hash: 'abc' }

  it('parses Document summaries', () => {
    const summaries = [{ documentPath: '/ws/a.md', title: 'a', isDaily: false, mtimeMs: 2 }]
    expect(parseDocumentSummaries(summaries)).toEqual(summaries)
    expect(() => parseDocumentSummaries([{ ...summaries[0], isDaily: 'no' }])).toThrow(/isDaily/)
  })

  it('parses switcher rows and rejects an unknown kind', () => {
    const row = {
      kind: 'node',
      documentPath: '/ws/a.md',
      title: 'Child',
      headingPath: 'Parent',
      level: 2,
      state: 'TODO',
      deadline: '2026-12-01',
      closed: null,
      line: 1,
      offset: 10,
      isDaily: false
    }
    expect(parseSwitcherRecords([row])).toEqual([row])
    expect(() => parseSwitcherRecords([{ ...row, kind: 'tag' }])).toThrow(/kind/)
    expect(() => parseSwitcherRecords([{ ...row, state: 'DOING' }])).toThrow(/state/)
    expect(() => parseSwitcherRecords([{ ...row, closed: 5 }])).toThrow(/closed/)
  })

  it('parses search hits with their snippet positions', () => {
    const hit = {
      documentPath: '/ws/a.md',
      title: 'a',
      headingPath: 'Parent',
      line: 2,
      offset: 20,
      snippet: 'Porkbun invoice',
      matchStart: 0,
      matchLength: 7
    }
    expect(parseSearchRecords([hit])).toEqual([hit])
    expect(() => parseSearchRecords([{ ...hit, matchStart: 'x' }])).toThrow(/matchStart/)
  })

  it('parses create and rename results, including refusals', () => {
    const created = {
      kind: 'created',
      documentPath: '/ws/Plan.md',
      title: 'Plan',
      stamp
    }
    expect(parseCreateDocumentResult(created)).toEqual(created)
    expect(() => parseCreateDocumentResult({ ...created, kind: 'other' })).toThrow(/kind/)

    expect(
      parseRenameDocumentResult({ kind: 'renamed', documentPath: '/ws/New.md', title: 'New', stamp })
    ).toMatchObject({ kind: 'renamed', title: 'New' })
    expect(parseRenameDocumentResult({ kind: 'refused', reason: 'collision' })).toEqual({
      kind: 'refused',
      reason: 'collision'
    })
    expect(() => parseRenameDocumentResult({ kind: 'refused', reason: 'bored' })).toThrow(/reason/)
  })

  it('parses a Trash move and its refusals', () => {
    expect(
      parseTrashDocumentResult({ kind: 'trashed', documentPath: '/ws/Alpha.md', title: 'Alpha' })
    ).toEqual({ kind: 'trashed', documentPath: '/ws/Alpha.md', title: 'Alpha' })
    expect(parseTrashDocumentResult({ kind: 'refused', reason: 'daily' })).toEqual({
      kind: 'refused',
      reason: 'daily'
    })
    expect(() => parseTrashDocumentResult({ kind: 'refused', reason: 'bored' })).toThrow(/reason/)
    expect(() => parseTrashDocumentResult({ kind: 'trashed', title: 'Alpha' })).toThrow(
      /documentPath/
    )
  })

  it('parses prefs and refuses a malformed recents list', () => {
    expect(parseUiPrefs({ sidebarCollapsed: false, recentDocuments: ['/ws/a.md'] })).toEqual({
      sidebarCollapsed: false,
      focusRailCollapsed: false,
      recentDocuments: ['/ws/a.md']
    })
    expect(
      parseUiPrefs({
        sidebarCollapsed: true,
        focusRailCollapsed: true,
        recentDocuments: ['/ws/a.md']
      })
    ).toEqual({
      sidebarCollapsed: true,
      focusRailCollapsed: true,
      recentDocuments: ['/ws/a.md']
    })
    expect(() =>
      parseUiPrefs({ sidebarCollapsed: true, recentDocuments: ['/ws/a.md', 2] })
    ).toThrow(/recentDocuments/)
  })
})
