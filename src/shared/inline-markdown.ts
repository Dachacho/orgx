/**
 * Inline Markdown presentation and external-URL detection over the raw buffer.
 *
 * The buffer is never rewritten: this module only says which character ranges
 * look like `**bold**`, `*italic*`, `~~strike~~`, `` `code` ``, a list marker
 * or an `http(s)://` URL. Code spans and fenced blocks win first, so a marker
 * or URL inside code is plain text. `[[Links]]` keep their own decoration.
 */

import { allowedExternalUrl } from './external-url'
import { extractLinks } from './links'
import { fencedCodeRanges, type SourceRange } from './markdown'

export type InlineMarkdownKind =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'emphasis-delimiter'
  | 'code'
  | 'code-delimiter'
  | 'url'
  | 'list-marker'

export interface InlineMarkdownSpan extends SourceRange {
  kind: InlineMarkdownKind
  /** The cleaned URL, for a `url` span only. */
  url?: string
}

interface SourceLine {
  from: number
  textEnd: number
  text: string
}

function sourceLines(source: string): SourceLine[] {
  const lines: SourceLine[] = []
  let from = 0

  for (let index = 0; index <= source.length; index += 1) {
    const character = source[index]
    if (character !== '\n' && character !== '\r' && index < source.length) continue

    lines.push({ from, textEnd: index, text: source.slice(from, index) })

    if (character === '\r' && source[index + 1] === '\n') index += 1
    from = index + 1
  }

  // A source ending in a terminator has one trailing empty line, exactly as
  // CodeMirror sees it. Drop it: it carries no inline span.
  return lines.filter((line, index) => index === 0 || line.text !== '' || line.from < source.length)
}

function between(ranges: readonly SourceRange[], from: number, to: number): boolean {
  return ranges.some((range) => from < range.to && to > range.from)
}

/** Every line wholly inside a fenced block, including its fence lines. */
export function fencedCodeLines(source: string): SourceRange[] {
  const fences = fencedCodeRanges(source)
  if (fences.length === 0) return []

  return sourceLines(source)
    .filter((line) =>
      fences.some((fence) => line.from >= fence.from && line.from <= fence.to)
    )
    .map((line) => ({ from: line.from, to: line.textEnd }))
}

interface InlineCodeSpan extends SourceRange {
  openFrom: number
  openTo: number
  closeFrom: number
  closeTo: number
}

/** Backtick code spans on one line, with their delimiters split out. */
function inlineCodeSpans(line: SourceLine): InlineCodeSpan[] {
  const text = line.text
  const spans: InlineCodeSpan[] = []
  let index = 0

  while (index < text.length) {
    if (text[index] !== '`') {
      index += 1
      continue
    }

    const runStart = index
    while (index < text.length && text[index] === '`') index += 1
    const tickCount = index - runStart

    let search = index
    let closeStart = -1
    while (search < text.length) {
      if (text[search] !== '`') {
        search += 1
        continue
      }
      const candidateStart = search
      while (search < text.length && text[search] === '`') search += 1
      if (search - candidateStart === tickCount) {
        closeStart = candidateStart
        break
      }
    }

    if (closeStart === -1) continue

    spans.push({
      from: line.from + runStart,
      to: line.from + search,
      openFrom: line.from + runStart,
      openTo: line.from + index,
      closeFrom: line.from + closeStart,
      closeTo: line.from + search
    })
    index = search
  }

  return spans
}

function pushEmphasis(
  spans: InlineMarkdownSpan[],
  blocked: SourceRange[],
  match: RegExpExecArray,
  lineFrom: number,
  kind: 'bold' | 'italic' | 'strike'
): void {
  const from = lineFrom + (match.index ?? 0)
  const to = from + match[0].length
  const openLength = kind === 'strike' ? 2 : kind === 'bold' ? 2 : 1
  const content = match[1] ?? ''
  const contentFrom = from + openLength
  const contentTo = to - openLength
  if (content === '' || contentFrom >= contentTo) return
  // A URL inside the content is fine (`**https://...**`); a delimiter inside a
  // code span, Link or list marker is not.
  if (
    between(blocked, from, contentFrom) ||
    between(blocked, contentTo, to)
  ) {
    return
  }

  spans.push({ from: contentFrom, to: contentTo, kind })
  spans.push({ from, to: from + openLength, kind: 'emphasis-delimiter' })
  spans.push({ from: to - openLength, to, kind: 'emphasis-delimiter' })
}

function pushTripleEmphasis(
  spans: InlineMarkdownSpan[],
  blocked: SourceRange[],
  match: RegExpExecArray,
  lineFrom: number
): void {
  const from = lineFrom + (match.index ?? 0)
  const to = from + match[0].length
  const contentFrom = from + 3
  const contentTo = to - 3
  if (contentFrom >= contentTo) return
  if (
    between(blocked, from, contentFrom) ||
    between(blocked, contentTo, to)
  ) {
    return
  }

  spans.push({ from: contentFrom, to: contentTo, kind: 'bold' })
  spans.push({ from: contentFrom, to: contentTo, kind: 'italic' })
  spans.push({ from, to: from + 3, kind: 'emphasis-delimiter' })
  spans.push({ from: to - 3, to, kind: 'emphasis-delimiter' })
}

const TRIPLE = /\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g
const BOLD = /\*\*(?=\S)([\s\S]*?\S)\*\*/g
const ITALIC = /(?<!\*)\*(?!\*)(?=\S)([\s\S]*?\S)(?<!\*)\*(?!\*)/g
const STRIKE = /~~(?=\S)([\s\S]*?\S)~~/g
const URL = /\bhttps?:\/\/[^\s<>"'`*~]+/gi
const LIST_ITEM = /^([ \t]*)([-*]|\d+\.)([ \t]+)/

function trimUrl(candidate: string): string {
  let url = candidate.replace(/[.,;:!?]+$/, '')

  while (url.endsWith(')')) {
    const opens = [...url].filter((character) => character === '(').length
    const closes = [...url].filter((character) => character === ')').length
    if (closes <= opens) break
    url = url.slice(0, -1).replace(/[.,;:!?]+$/, '')
  }

  return url
}

/** Every inline Markdown and URL span in order, excluding code and Links. */
export function inlineMarkdownSpans(source: string): InlineMarkdownSpan[] {
  const fences = fencedCodeRanges(source)
  const links = extractLinks(source).map((link) => ({ from: link.from, to: link.to }))
  const spans: InlineMarkdownSpan[] = []

  for (const line of sourceLines(source)) {
    if (fences.some((fence) => line.from >= fence.from && line.from <= fence.to)) continue

    const codeSpans = inlineCodeSpans(line)
    const blocked: SourceRange[] = [
      ...links,
      ...codeSpans.map((span) => ({ from: span.from, to: span.to }))
    ]

    for (const span of codeSpans) {
      spans.push({ from: span.openTo, to: span.closeFrom, kind: 'code' })
      spans.push({ from: span.openFrom, to: span.openTo, kind: 'code-delimiter' })
      spans.push({ from: span.closeFrom, to: span.closeTo, kind: 'code-delimiter' })
    }

    // A leading marker is list syntax, not emphasis, so it is decided before
    // the asterisk rules run.
    const list = LIST_ITEM.exec(line.text)
    if (list !== null) {
      const markerFrom = line.from + (list[1] ?? '').length
      const markerTo = markerFrom + (list[2] ?? '').length + (list[3] ?? '').length
      spans.push({ from: markerFrom, to: markerTo, kind: 'list-marker' })
      blocked.push({ from: markerFrom, to: markerTo })
    }

    // URLs are recognised before emphasis so a query string can never be
    // mistaken for a delimiter, and are blocked from later rules.
    for (const match of line.text.matchAll(URL)) {
      const from = line.from + (match.index ?? 0)
      const raw = match[0]
      const url = trimUrl(raw)
      const to = from + url.length
      if (to <= from || between(blocked, from, to)) continue
      if (allowedExternalUrl(url) === null) continue

      spans.push({ from, to, kind: 'url', url })
      blocked.push({ from, to })
    }

    const emphasisBlocked: SourceRange[] = [
      ...blocked,
      ...spans
        .filter((span) => span.kind === 'emphasis-delimiter')
        .map((span) => ({ from: span.from, to: span.to }))
    ]

    // Triple emphasis is bold + italic with one three-character delimiter.
    for (const match of line.text.matchAll(TRIPLE)) {
      pushTripleEmphasis(spans, emphasisBlocked, match, line.from)
    }
    const tripleRanges = spans
      .filter((span) => span.kind === 'emphasis-delimiter' && span.to - span.from === 3)
      .map((span) => ({ from: span.from, to: span.to }))

    for (const match of line.text.matchAll(STRIKE)) {
      pushEmphasis(spans, [...emphasisBlocked, ...tripleRanges], match, line.from, 'strike')
    }
    for (const match of line.text.matchAll(BOLD)) {
      pushEmphasis(spans, [...emphasisBlocked, ...tripleRanges], match, line.from, 'bold')
    }
    for (const match of line.text.matchAll(ITALIC)) {
      pushEmphasis(spans, [...emphasisBlocked, ...tripleRanges], match, line.from, 'italic')
    }
  }

  return spans.sort((left, right) => left.from - right.from || left.to - right.to)
}

/** Every external URL in the source, cleaned of trailing sentence punctuation. */
export function externalUrls(source: string): InlineMarkdownSpan[] {
  return inlineMarkdownSpans(source).filter((span) => span.kind === 'url')
}

/** The URL whose range contains `offset`, or null. */
export function externalUrlAt(
  source: string,
  offset: number
): InlineMarkdownSpan | null {
  return (
    externalUrls(source).find((span) => offset >= span.from && offset < span.to) ?? null
  )
}
