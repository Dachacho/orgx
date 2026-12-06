import { describe, expect, it } from 'vitest'
import { parseBootstrapState, parseLaunchState } from '../../src/shared/api'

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
  const state = { documentPath: '/tmp/ws/2026-12-07.md', text: 'hello', exists: true }

  it('accepts a well-formed bootstrap', () => {
    expect(parseBootstrapState(state)).toEqual(state)
  })

  it('names the field that drifted', () => {
    expect(() => parseBootstrapState({ ...state, documentPath: 7 })).toThrow(/documentPath/)
    expect(() => parseBootstrapState({ ...state, text: undefined })).toThrow(/text/)
    expect(() => parseBootstrapState({ ...state, exists: 'yes' })).toThrow(/exists/)
  })

  it('keeps only the fields it promises', () => {
    expect(parseBootstrapState({ ...state, extra: 'ignored' })).toEqual(state)
  })
})
