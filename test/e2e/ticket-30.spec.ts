import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  test,
  FAST_POLL,
  open,
  readTextOrEmpty,
  todayFile,
  typeInEditor
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function cssVar(window: Page, name: string): Promise<string> {
  return window.evaluate((property) => {
    const probe = document.createElement('span')
    probe.style.color = `var(${property})`
    probe.style.backgroundColor = `var(${property})`
    document.body.append(probe)
    const computed = getComputedStyle(probe)
    const value =
      property === '--keycap-bg' || property === '--hover'
        ? computed.backgroundColor
        : computed.color
    probe.remove()
    return value
  }, name)
}

function style(window: Page, selector: string, text: string, property: string): Promise<string> {
  return window
    .locator(selector)
    .filter({ hasText: text })
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

test('inline Markdown renders subtly with dimmed raw tokens and leaves the file byte-exact', async ({ box }) => {
  const source = [
    '# Today',
    '**winner** *italic* ~~struck~~ `npm run` here.',
    '```text',
    '# not a heading',
    '- not a list',
    '**not bold** https://inside.example',
    '[[Alpha]]',
    '```',
    'Outside [[Alpha]] and https://example.com.',
    'Wiki https://en.wikipedia.org/wiki/Foo_(bar).',
    ''
  ].join('\n')
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\n', 'utf8')

  const { app, window } = await open(box)

  await expect(window.locator('#editor .cm-md-bold')).toHaveText('winner')
  await expect(window.locator('#editor .cm-md-italic')).toHaveText('italic')
  await expect(window.locator('#editor .cm-md-strike')).toHaveText('struck')
  await expect(window.locator('#editor .cm-md-code')).toHaveText('npm run')
  await expect(window.locator('#editor .cm-md-code-delimiter')).toHaveCount(2)

  expect(await style(window, '#editor .cm-md-bold', 'winner', 'font-weight')).toBe('700')
  expect(await style(window, '#editor .cm-md-italic', 'italic', 'font-style')).toBe('italic')

  const muted = await cssVar(window, '--ink-muted')
  expect(await style(window, '#editor .cm-md-strike', 'struck', 'color')).toBe(muted)
  expect(await style(window, '#editor .cm-md-strike', 'struck', 'text-decoration-line')).toContain(
    'line-through'
  )

  const keycap = await cssVar(window, '--keycap-bg')
  expect(await style(window, '#editor .cm-md-code', 'npm run', 'background-color')).toBe(keycap)
  expect(await style(window, '#editor .cm-md-code', 'npm run', 'border-radius')).toBe('3px')
  expect(await style(window, '#editor .cm-md-code', 'npm run', 'box-shadow')).toContain('inset')

  const dim = await cssVar(window, '--ink-dim')
  expect(await style(window, '#editor .cm-md-delimiter', '**', 'color')).toBe(dim)

  // The fence is one quiet surface and its contents are never parsed again.
  await expect(window.locator('#editor .cm-md-fenced')).toHaveCount(6)
  const hover = await cssVar(window, '--hover')
  expect(
    await style(window, '#editor .cm-md-fenced', '# not a heading', 'background-color')
  ).toBe(hover)
  await expect(
    window.locator('#editor .cm-line').filter({ hasText: '# not a heading' })
  ).not.toHaveClass(/cm-outline-heading/)
  await expect(window.locator('#editor .cm-md-bold')).toHaveText('winner')
  await expect(window.locator('#editor .cm-link')).toHaveCount(1)

  // URLs are decorated outside code only, with sentence punctuation stripped.
  await expect(window.locator('#editor .cm-external-url')).toHaveCount(2)
  const urlText = await window.locator('#editor .cm-external-url').allTextContents()
  expect(urlText).toEqual([
    'https://example.com',
    'https://en.wikipedia.org/wiki/Foo_(bar)'
  ])
  const link = await cssVar(window, '--link')
  expect(
    await style(window, '#editor .cm-external-url', 'https://example.com', 'color')
  ).toBe(link)

  // Presentation only: the bytes on disk are exactly the fixture.
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(source)

  await app.close()
})

test('Enter continues bullets and numbers, and clears an empty marker', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')
  const { app, window } = await open(box)

  await typeInEditor(window, '- first')
  await window.keyboard.press('Enter')
  await window.keyboard.type('second')
  await window.keyboard.press('Enter')
  // An empty marker clears instead of leaving a dangling bullet.
  await window.keyboard.press('Enter')
  await window.keyboard.type('tail')
  await window.keyboard.press('Enter')
  await window.keyboard.type('1. one')
  await window.keyboard.press('Enter')
  await window.keyboard.type('two')
  await window.keyboard.press('Enter')
  await window.keyboard.press('Enter')
  await window.keyboard.type('done')

  const expected = [
    '# Today',
    '- first',
    '- second',
    'tail',
    '1. one',
    '2. two',
    'done'
  ].join('\n')
  await expect(window.locator('#editor .cm-line')).toHaveCount(7)
  await expect(window.locator('#editor .cm-line').nth(1)).toHaveText('- first')
  await expect(window.locator('#editor .cm-line').nth(2)).toHaveText('- second')
  await expect(window.locator('#editor .cm-line').nth(4)).toHaveText('1. one')
  await expect(window.locator('#editor .cm-line').nth(5)).toHaveText('2. two')
  await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toBe(expected)

  await app.close()
})

test('external URLs open off the caret line, while an on-caret plain click places the caret', async ({ box }) => {
  writeFileSync(
    todayFile(box.workspace),
    ['# Today', 'Visit https://example.com/page now.', 'Another https://example.org/x.', ''].join(
      '\n'
    ),
    'utf8'
  )
  const { app, window } = await open(box)

  const first = window
    .locator('#editor .cm-external-url')
    .filter({ hasText: 'https://example.com/page' })
  const second = window
    .locator('#editor .cm-external-url')
    .filter({ hasText: 'https://example.org/x' })

  // The caret starts on the empty last line: clicking a URL elsewhere opens it.
  await first.click()
  await expect
    .poll(() => readTextOrEmpty(box.externalUrlLog), FAST_POLL)
    .toContain('https://example.com/page')

  // Put the caret on the second URL's line, away from the URL itself.
  await window
    .locator('#editor .cm-line')
    .filter({ hasText: 'Another https://example.org/x.' })
    .click({ position: { x: 4, y: 8 } })
  expect(await caretLine(window)).toContain('Another https://example.org/x.')

  // A plain click on the caret line only places the caret.
  await second.click()
  expect(await caretLine(window)).toContain('Another https://example.org/x.')
  expect(readTextOrEmpty(box.externalUrlLog)).toBe(
    'https://example.com/page\n'
  )

  // Mod-Enter opens the URL under the caret.
  await window.keyboard.press(`${mod}+Enter`)
  await expect
    .poll(() => readTextOrEmpty(box.externalUrlLog), FAST_POLL)
    .toContain('https://example.org/x')

  // Alt-click opens even on the caret line.
  await second.click({ modifiers: ['Alt'] })
  await expect
    .poll(() => readTextOrEmpty(box.externalUrlLog).split('\n').filter(Boolean))
    .toEqual([
      'https://example.com/page',
      'https://example.org/x',
      'https://example.org/x'
    ])

  await app.close()
})
