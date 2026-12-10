import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import {
  test,
  editorText,
  FAST_POLL,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function file(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

async function start(box: Harness, source: string) {
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  return open(box)
}

function line(window: Page, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}$`) })
}

function heading(window: Page, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}`) })
}

/** The text of the line the caret is on, as rendered by CodeMirror. */
function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

const B_SOURCE = [
  '# A',
  'a body',
  '# B',
  'id:: 7f3c1e2a',
  'deadline:: 2026-12-01',
  'b body',
  '## B child',
  'child body',
  '### B grandchild',
  'grandchild body',
  '# C',
  'c body',
  ''
].join('\n')

const B_ABOVE_A = [
  '# B',
  'id:: 7f3c1e2a',
  'deadline:: 2026-12-01',
  'b body',
  '## B child',
  'child body',
  '### B grandchild',
  'grandchild body',
  '# A',
  'a body',
  '# C',
  'c body',
  ''
].join('\n')

test('Alt+ArrowUp / Alt+ArrowDown move a Node with body, Properties and descendants intact', async ({
  box
}) => {
  const { app, window } = await start(box, B_SOURCE)

  await line(window, 'b body').click()
  await window.keyboard.press('End')
  await window.keyboard.press('Alt+ArrowUp')

  await expect.poll(() => file(box), FAST_POLL).toBe(B_ABOVE_A)
  // The caret kept its place inside the moved body.
  expect(await caretLine(window)).toBe('b body')

  await window.keyboard.press('Alt+ArrowDown')
  await expect.poll(() => file(box), FAST_POLL).toBe(B_SOURCE)
  expect(await caretLine(window)).toBe('b body')

  // One more move, undone in a single step.
  await window.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => file(box), FAST_POLL).toBe(B_ABOVE_A)

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(B_SOURCE)

  await app.close()
})

test('a folded sibling stays folded when the other Node moves past it', async ({ box }) => {
  const source = '# A\na body\n# B\nid:: b1\nb body\n## B child\nchild body\n# C\nc body\n'
  const { app, window } = await start(box, source)

  const markers = '#editor .cm-foldGutter .fold-marker:visible'
  await window.locator(markers).nth(0).click()
  await expect(window.locator(markers).nth(0)).toHaveAttribute('data-folded', 'true')
  expect(await editorText(window)).not.toContain('a body')

  await heading(window, '# B').click({ position: { x: 4, y: 8 } })
  await window.keyboard.press('Alt+ArrowUp')

  await expect
    .poll(() => file(box), FAST_POLL)
    .toBe('# B\nid:: b1\nb body\n## B child\nchild body\n# A\na body\n# C\nc body\n')

  // A is still folded, now the third marker (B, B child, A, C); B's child
  // remains visible.
  await expect(window.locator(markers).nth(2)).toHaveAttribute('data-folded', 'true')
  const text = await editorText(window)
  expect(text).toContain('b body')
  expect(text).toContain('child body')
  expect(text).not.toContain('a body')

  await app.close()
})

test('sibling boundaries and preamble flash a quiet Reveal notice and never move a line', async ({
  box
}) => {
  const source = 'intro line\n# A\na body\n# B\nb body\n'
  const { app, window } = await start(box, source)

  await line(window, 'intro line').click()
  await window.keyboard.press('Alt+ArrowUp')
  await expect(window.locator('#reveal')).toContainText(/under a heading/i)
  expect(file(box)).toBe(source)

  await heading(window, '# A').click({ position: { x: 4, y: 8 } })
  await window.keyboard.press('Alt+ArrowUp')
  await expect(window.locator('#reveal')).toContainText(/first among its siblings/i)
  expect(file(box)).toBe(source)

  await heading(window, '# B').click({ position: { x: 4, y: 8 } })
  await window.keyboard.press('Alt+ArrowDown')
  await expect(window.locator('#reveal')).toContainText(/last among its siblings/i)
  expect(file(box)).toBe(source)

  await app.close()
})

test('⌘⌥← folds the whole Document and ⌘⌥→ reopens it with the caret restored', async ({
  box
}) => {
  const source = 'Intro line\n# One\none body\n## One child\nchild body\n# Two\nid:: 2\ntwo body\n'
  const { app, window } = await start(box, source)

  await line(window, 'child body').click()

  await window.keyboard.press(`${mod}+Alt+ArrowLeft`)

  await expect.poll(() => editorText(window)).not.toContain('child body')
  const folded = await editorText(window)
  expect(folded).toContain('# One')
  expect(folded).toContain('# Two')
  expect(folded).not.toContain('one body')
  expect(folded).not.toContain('two body')
  expect(await caretLine(window)).toContain('# One')

  await window.keyboard.press(`${mod}+Alt+ArrowRight`)

  await expect.poll(() => editorText(window)).toContain('child body')
  const unfolded = await editorText(window)
  expect(unfolded).toContain('one body')
  expect(unfolded).toContain('two body')
  expect(await caretLine(window)).toBe('child body')

  // Folding is presentation only: the file never changed.
  expect(file(box)).toBe(source)

  await app.close()
})
