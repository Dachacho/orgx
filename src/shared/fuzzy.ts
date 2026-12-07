/**
 * Matching a typed query against Document Titles and Node headings.
 *
 * Ranking is deliberately simple and predictable: an exact title wins, then a
 * prefix, then a substring, then a subsequence. Everything is case-insensitive
 * and a shorter title wins a tie, because the thing someone typed is usually
 * the thing they want.
 */

export type MatchKind = 'exact' | 'prefix' | 'substring' | 'subsequence'

export interface FuzzyMatch {
  kind: MatchKind
  score: number
}

const EXACT = 1000
const PREFIX = 800
const SUBSTRING = 600
const SUBSEQUENCE = 400

/**
 * A small bonus for a short candidate, so `Plan` beats `Plan for the year`
 * without ever letting a weaker match kind overtake a stronger one.
 */
function lengthBonus(text: string): number {
  return Math.max(0, 40 - text.length)
}

/** Score one candidate, or null when the query's letters are not all there. */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const needle = query.trim().toLowerCase()
  if (needle === '') return null

  const haystack = text.toLowerCase()
  if (haystack === '') return null

  const bonus = lengthBonus(haystack)

  if (haystack === needle) return { kind: 'exact', score: EXACT + bonus }

  if (haystack.startsWith(needle)) return { kind: 'prefix', score: PREFIX + bonus }

  const at = haystack.indexOf(needle)
  if (at >= 0) {
    return { kind: 'substring', score: SUBSTRING + bonus - Math.min(at, 100) }
  }

  // Every character in order, not necessarily adjacent.
  let cursor = 0
  let gaps = 0
  let previous = -1

  for (const character of needle) {
    const found = haystack.indexOf(character, cursor)
    if (found === -1) return null
    if (previous >= 0) gaps += found - previous - 1
    previous = found
    cursor = found + 1
  }

  return { kind: 'subsequence', score: SUBSEQUENCE + bonus - Math.min(gaps, 100) }
}

export interface RankedMatch<T> {
  item: T
  match: FuzzyMatch
}

/** Every candidate that matches, best score first. Ties keep input order. */
export function rankFuzzy<T>(
  query: string,
  items: readonly T[],
  textOf: (item: T) => string
): RankedMatch<T>[] {
  const ranked: RankedMatch<T>[] = []

  for (const item of items) {
    const match = fuzzyMatch(query, textOf(item))
    if (match !== null) ranked.push({ item, match })
  }

  return ranked.sort((left, right) => {
    const byScore = right.match.score - left.match.score
    if (byScore !== 0) return byScore
    return textOf(left.item).length - textOf(right.item).length
  })
}
