import { expect, test, type Page } from '@playwright/test'
import { readFileSync, rmSync } from 'node:fs'
import {
  editorText,
  harness,
  open,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const SOURCE = '# Project\nintro line\n## Child\ndeep line\n# Second\nlast line\n'

const boxes: Harness[] = []
test.afterEach(() => {
  for (const box of boxes.splice(0)) rmSync(box.root, { recursive: true, force: true })
})

async function startDocument(box: Harness): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  const opened = await open(box)
  await typeInEditor(opened.window, SOURCE)
  await expect.poll(() => readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)
  return opened
}

function marker(window: Page, index: number) {
  return window.locator('#editor .cm-foldGutter .fold-marker:visible').nth(index)
}

test('typing a heading or a body edits the Markdown buffer itself', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  expect(await editorText(window)).toContain('# Project')
  expect(await editorText(window)).toContain('deep line')

  // The buffer is the file: the parsed copy never comes back as a rewrite.
  expect(readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)

  await app.close()
})

test('a heading has a fold marker, folding hides its subtree and unfolding restores it', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  // Project (body + child), Child (body) and Second (body) all have subtrees.
  await expect(window.locator('#editor .cm-foldGutter .fold-marker:visible')).toHaveCount(3)
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'false')

  await marker(window, 0).click()
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'true')
  await expect.poll(() => editorText(window)).not.toContain('deep line')
  expect(await editorText(window)).not.toContain('intro line')
  expect(await editorText(window)).toContain('# Project')
  expect(await editorText(window)).toContain('last line')

  // Fold state is per session: it never reaches the file.
  expect(readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)

  await marker(window, 0).click()
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'false')
  await expect.poll(() => editorText(window)).toContain('deep line')

  await app.close()
})

test('Alt+Left folds and Alt+Right unfolds the current subtree, caret included', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  await window.locator('#editor .cm-line', { hasText: 'deep line' }).click()
  await window.keyboard.press('End')

  await window.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => editorText(window)).not.toContain('deep line')
  expect(await editorText(window)).toContain('## Child')

  await window.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => editorText(window)).toContain('deep line')

  // The caret comes back to where it was inside, so typing lands there.
  await window.keyboard.type('!')
  await expect
    .poll(() => readFileSync(todayFile(box.workspace), 'utf8'))
    .toContain('deep line!')

  await app.close()
})

test('a fold does not survive a relaunch, because it was never in the file', async () => {
  const box = harness()
  boxes.push(box)

  const first = await startDocument(box)
  await marker(first.window, 0).click()
  await expect.poll(() => editorText(first.window)).not.toContain('deep line')
  await first.app.close()

  const second = await open(box)
  expect(await editorText(second.window)).toContain('deep line')
  await expect(second.window.locator('#editor .cm-foldGutter .fold-marker:visible').first()).toHaveAttribute(
    'data-folded',
    'false'
  )
  await second.app.close()
})

test('the reveal line is present from the first paint and cannot be dismissed', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)
  const reveal = window.locator('#reveal')

  await expect(reveal).toBeVisible()
  await expect(reveal).toContainText('Fold')
  await expect(reveal).toContainText('Unfold')
  await expect(reveal).toHaveAttribute('data-reveal-context', 'outline')

  await window.keyboard.press('Escape')
  await expect(reveal).toBeVisible()

  await app.close()
})

test('every command on the reveal line is reachable by its key', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  // Fold and unfold are asserted above. Undo and redo are the other two
  // commands CodeMirror makes available now, and the line promises both.
  const undo = process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
  const redo = process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z'

  await window.keyboard.press(undo)
  await expect.poll(() => editorText(window)).not.toBe(SOURCE)

  await window.keyboard.press(redo)
  await expect.poll(() => editorText(window)).toBe(SOURCE)

  await app.close()
})
