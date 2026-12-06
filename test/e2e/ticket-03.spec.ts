import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import {
  cleanupBoxes,
  editorText,
  harness,
  launch,
  open,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const SOURCE = '# Project\nintro line\n## Child\ndeep line\n# Second\nlast line\n'

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

const markers = '#editor .cm-foldGutter .fold-marker:visible'

function marker(window: Page, index: number) {
  return window.locator(markers).nth(index)
}

async function startDocument(
  box: Harness
): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  const opened = await open(box)
  await typeInEditor(opened.window, SOURCE)
  await expect.poll(() => readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)
  return opened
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
  await expect(window.locator(markers)).toHaveCount(3)
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'false')

  await marker(window, 0).click()
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'true')
  await expect.poll(() => editorText(window)).not.toContain('deep line')
  expect(await editorText(window)).not.toContain('intro line')

  const foldedLines = (await editorText(window)).split('\n')
  const projectLine = foldedLines.findIndex((line) => line.startsWith('# Project'))
  expect(projectLine).toBeGreaterThanOrEqual(0)
  expect(foldedLines[projectLine + 1]).toBe('# Second')

  expect(await editorText(window)).toContain('last line')

  // Fold state is per session: it never reaches the file.
  expect(readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)

  await marker(window, 0).click()
  await expect(marker(window, 0)).toHaveAttribute('data-folded', 'false')
  await expect.poll(() => editorText(window)).toContain('deep line')

  await app.close()
})

test('the last Node folds with the caret at the end of the document', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  // typeInEditor leaves the caret on the empty line after the final newline.
  await window.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => editorText(window)).not.toContain('last line')
  expect(await editorText(window)).toContain('deep line')

  await window.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => editorText(window)).toContain('last line')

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

test('a caret on the blank line under a Node still folds that Node', async () => {
  const box = harness()
  boxes.push(box)

  const source = '# Project\nintro line\n\n# Second\nlast line\n'
  const { app, window } = await open(box)
  await typeInEditor(window, source)
  await expect.poll(() => readFileSync(todayFile(box.workspace), 'utf8')).toBe(source)

  await window.locator('#editor .cm-line', { hasText: 'intro line' }).click()
  await window.keyboard.press('End')
  await window.keyboard.press('ArrowDown')
  await window.keyboard.press('Alt+ArrowLeft')

  await expect.poll(() => editorText(window)).not.toContain('intro line')
  const lines = (await editorText(window)).split('\n')
  const projectLine = lines.findIndex((line) => line.startsWith('# Project'))
  expect(projectLine).toBeGreaterThanOrEqual(0)
  expect(lines[projectLine + 1]).toBe('# Second')

  await app.close()
})

test('nested folds survive their parent folding and unfolding', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startDocument(box)

  await window.locator('#editor .cm-line', { hasText: 'deep line' }).click()
  await window.keyboard.press('End')
  await window.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => editorText(window)).not.toContain('deep line')

  await window.locator('#editor .cm-line', { hasText: '# Project' }).click()
  await window.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => editorText(window)).not.toContain('intro line')

  await window.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => editorText(window)).toContain('intro line')
  expect(await editorText(window)).toContain('## Child')

  // The child was folded first, so the parent unfolding leaves it folded.
  await expect(marker(window, 1)).toHaveAttribute('data-folded', 'true')
  await expect.poll(() => editorText(window)).not.toContain('deep line')

  await marker(window, 1).click()
  await expect.poll(() => editorText(window)).toContain('deep line')
  expect(readFileSync(todayFile(box.workspace), 'utf8')).toBe(SOURCE)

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
  await expect(second.window.locator(markers).first()).toHaveAttribute('data-folded', 'false')
  await second.app.close()
})

test('the reveal line exists before the app is ready and cannot be dismissed', async () => {
  const box = harness()
  boxes.push(box)

  const app = await launch(box)
  const window = await app.firstWindow()

  await expect(window.locator('#reveal')).toBeAttached()
  await window.waitForSelector('#app[data-ready="true"]')

  const reveal = window.locator('#reveal')
  await expect(reveal).toBeVisible()
  await expect(reveal).toContainText('Fold')
  await expect(reveal).toContainText('Unfold')
  await expect(reveal).not.toContainText('Undo')
  await expect(reveal).toHaveAttribute('data-reveal-context', 'outline')

  await window.keyboard.press('Escape')
  await expect(reveal).toBeVisible()

  await app.close()
})

test('renders at 16 px on a 1.5 line height with a 55–80 character measure', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)

  const metrics = await window.evaluate(() => {
    const content = document.querySelector('#editor .cm-content')
    const editor = document.querySelector('#editor')
    if (!(content instanceof HTMLElement) || !(editor instanceof HTMLElement)) {
      throw new Error('editor markup is missing')
    }

    const style = getComputedStyle(content)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('no 2D canvas context')
    context.font = `${style.fontSize} ${style.fontFamily}`
    const characterWidth = context.measureText('0').width

    return {
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      measure: getComputedStyle(document.documentElement).getPropertyValue('--measure').trim(),
      characters: editor.getBoundingClientRect().width / characterWidth
    }
  })

  expect(metrics.fontSize).toBe('16px')
  expect(metrics.lineHeight).toBe('24px')
  expect(metrics.measure).toBe('68ch')
  expect(metrics.characters).toBeGreaterThanOrEqual(55)
  expect(metrics.characters).toBeLessThanOrEqual(80)

  await app.close()
})
