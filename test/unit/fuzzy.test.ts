import { describe, expect, it } from 'vitest'
import { fuzzyMatch, rankFuzzy } from '../../src/shared/fuzzy'

describe('fuzzyMatch', () => {
  it('returns null for an empty query or empty text', () => {
    expect(fuzzyMatch('', 'Renew the domain')).toBeNull()
    expect(fuzzyMatch('   ', 'Renew the domain')).toBeNull()
    expect(fuzzyMatch('renew', '')).toBeNull()
  })

  it('classifies exact, prefix, substring and subsequence matches', () => {
    expect(fuzzyMatch('renew', 'Renew')?.kind).toBe('exact')
    expect(fuzzyMatch('ren', 'Renew the domain')?.kind).toBe('prefix')
    expect(fuzzyMatch('the', 'Renew the domain')?.kind).toBe('substring')
    expect(fuzzyMatch('rwd', 'Renew the domain')?.kind).toBe('subsequence')
    expect(fuzzyMatch('xyz', 'Renew the domain')).toBeNull()
  })

  it('is case-insensitive', () => {
    expect(fuzzyMatch('RENEW', 'renew')?.kind).toBe('exact')
    expect(fuzzyMatch('dOmAiN', 'Renew the domain')?.kind).toBe('substring')
  })

  it('ranks the match kinds in order', () => {
    const exact = fuzzyMatch('task', 'task')
    const prefix = fuzzyMatch('task', 'task list')
    const substring = fuzzyMatch('task', 'my task list')
    const subsequence = fuzzyMatch('rwd', 'Renew the domain')

    expect(exact).not.toBeNull()
    expect(prefix).not.toBeNull()
    expect(substring).not.toBeNull()
    expect(subsequence).not.toBeNull()

    expect(exact!.score).toBeGreaterThan(prefix!.score)
    expect(prefix!.score).toBeGreaterThan(substring!.score)
    expect(substring!.score).toBeGreaterThan(subsequence!.score)
  })

  it('prefers shorter titles when the match kind is the same', () => {
    expect(fuzzyMatch('plan', 'Plan')!.score).toBeGreaterThan(
      fuzzyMatch('plan', 'Plan for the whole year')!.score
    )
  })

  it('scores an earlier substring above a later one', () => {
    expect(fuzzyMatch('plan', 'plan b')!.score).toBeGreaterThan(
      fuzzyMatch('plan', 'the plan')!.score
    )
  })
})

describe('rankFuzzy', () => {
  const items = [
    { text: 'Renew the domain' },
    { text: 'Domain notes' },
    { text: 'Buy domain' },
    { text: 'Renew' },
    { text: 'Something else' }
  ]

  it('drops non-matches and sorts best first', () => {
    const ranked = rankFuzzy('renew', items, (item) => item.text)
    expect(ranked.map((entry) => entry.item.text)).toEqual(['Renew', 'Renew the domain'])
  })

  it('matches a subsequence across words', () => {
    const ranked = rankFuzzy('rwd', items, (item) => item.text)
    expect(ranked[0]?.item.text).toBe('Renew the domain')
  })

  it('keeps the input order when scores tie', () => {
    const ranked = rankFuzzy('a', [{ text: 'aa' }, { text: 'ab' }], (item) => item.text)
    expect(ranked.map((entry) => entry.item.text)).toEqual(['aa', 'ab'])
  })
})
