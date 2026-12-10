import { describe, expect, it } from 'vitest'
import {
  externalUrlAt,
  externalUrls,
  fencedCodeLines,
  inlineMarkdownSpans,
  type InlineMarkdownKind
} from '../../src/shared/inline-markdown'

function textFor(source: string, kind: InlineMarkdownKind): string[] {
  return inlineMarkdownSpans(source)
    .filter((span) => span.kind === kind)
    .map((span) => source.slice(span.from, span.to))
}

describe('inline Markdown spans', () => {
  it('finds bold, italic and strikethrough content with dimmed delimiters', () => {
    const source = '**bold** *italic* ~~strike~~'

    expect(textFor(source, 'bold')).toEqual(['bold'])
    expect(textFor(source, 'italic')).toEqual(['italic'])
    expect(textFor(source, 'strike')).toEqual(['strike'])
    expect(textFor(source, 'emphasis-delimiter')).toEqual([
      '**',
      '**',
      '*',
      '*',
      '~~',
      '~~'
    ])
  })

  it('nests italic inside bold without losing either span', () => {
    const source = '**bold *italic* end**'

    expect(textFor(source, 'bold')).toEqual(['bold *italic* end'])
    expect(textFor(source, 'italic')).toEqual(['italic'])
    expect(textFor(source, 'emphasis-delimiter')).toEqual(['**', '*', '*', '**'])
  })

  it('treats triple asterisks as bold and italic together', () => {
    const source = '***both***'

    expect(textFor(source, 'bold')).toEqual(['both'])
    expect(textFor(source, 'italic')).toEqual(['both'])
    expect(textFor(source, 'emphasis-delimiter')).toEqual(['***', '***'])
  })

  it('styles inline code content and keeps its backticks as delimiters', () => {
    const source = 'Run `npm test` then **bold**.'

    expect(textFor(source, 'code')).toEqual(['npm test'])
    expect(textFor(source, 'code-delimiter')).toEqual(['`', '`'])
    expect(textFor(source, 'bold')).toEqual(['bold'])
  })

  it('never double-styles emphasis or URLs inside an inline code span', () => {
    const source = 'Use `**not bold** https://example.com` here.'

    expect(textFor(source, 'bold')).toEqual([])
    expect(textFor(source, 'url')).toEqual([])
    expect(textFor(source, 'code')).toEqual(['**not bold** https://example.com'])
  })

  it('leaves fenced code as one quiet block: no emphasis, URLs, links or markers', () => {
    const source = [
      '# Heading',
      '```',
      '- item',
      '**not bold** https://example.com [[Alpha]]',
      '```',
      'Outside **bold** https://example.org and [[Beta]].',
      ''
    ].join('\n')

    expect(textFor(source, 'bold')).toEqual(['bold'])
    expect(textFor(source, 'url')).toEqual(['https://example.org'])
    expect(textFor(source, 'list-marker')).toEqual([])
    expect(fencedCodeLines(source)).toHaveLength(4)
  })

  it('keeps an unclosed fence as code through the end of the file', () => {
    const source = '**before**\n```\n**inside** https://example.com\n'

    expect(textFor(source, 'bold')).toEqual(['before'])
    expect(textFor(source, 'url')).toEqual([])
  })

  it('gives [[Links]] precedence over emphasis and URL parsing', () => {
    const source = '[[**Alpha**]] and **Beta** and [[https://example.com]]'

    expect(textFor(source, 'bold')).toEqual(['Beta'])
    expect(textFor(source, 'url')).toEqual([])
  })

  it('dims only the leading list marker, including ordered numbers', () => {
    const source = ['- one', '* two', '  12. three', '*italic*', ''].join('\n')

    expect(textFor(source, 'list-marker')).toEqual(['- ', '* ', '12. '])
    expect(textFor(source, 'italic')).toEqual(['italic'])
  })

  it('finds a URL inside bold without swallowing the closing asterisks', () => {
    const source = '**https://example.com/path**'

    expect(textFor(source, 'url')).toEqual(['https://example.com/path'])
    expect(textFor(source, 'bold')).toEqual(['https://example.com/path'])
  })
})

describe('external URL detection', () => {
  it('strips trailing sentence punctuation and unbalanced parentheses', () => {
    const source = [
      'See https://example.com.',
      'Then (https://example.com/foo), done!',
      'Ask https://example.com/path?q=1;',
      'Close https://example.com/foo_(bar))',
      ''
    ].join('\n')

    expect(externalUrls(source).map((span) => span.url)).toEqual([
      'https://example.com',
      'https://example.com/foo',
      'https://example.com/path?q=1',
      'https://example.com/foo_(bar)'
    ])
  })

  it('keeps balanced parentheses in a Wikipedia-style URL', () => {
    const source = 'Read https://en.wikipedia.org/wiki/Foo_(bar).'

    expect(externalUrls(source).map((span) => span.url)).toEqual([
      'https://en.wikipedia.org/wiki/Foo_(bar)'
    ])
  })

  it('accepts http and https only, and never a malformed URL', () => {
    const source =
      'http://example.com https://example.com file:///etc/passwd javascript:alert(1) ftp://example.com https://'

    expect(externalUrls(source).map((span) => span.url)).toEqual([
      'http://example.com',
      'https://example.com'
    ])
  })

  it('locates the URL under an offset for click and Mod-Enter handling', () => {
    const source = 'Go to https://example.com now.'
    const offset = source.indexOf('example.com') + 2

    expect(externalUrlAt(source, offset)?.url).toBe('https://example.com')
    expect(externalUrlAt(source, source.indexOf('Go'))).toBeNull()
  })
})
