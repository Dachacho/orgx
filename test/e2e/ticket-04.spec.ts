import { expect, test, type Page } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupBoxes,
  editorText,
  harness,
  open,
  readTextOrEmpty,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

const markers = '#editor .cm-foldGutter .fold-marker:visible'

function marker(window: Page, index: number) {
  return window.locator(markers).nth(index)
}

function line(window: Page, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}$`) })
}

/**
 * A heading line that may carry a deadline chip at its end. The chip appends
 * its label to the line, so match the heading as a prefix and click near the
 * hash rail to stay off the chip.
 */
function heading(window: Page, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}`) })
}

async function start(box: Harness, source: string) {
  const opened = await open(box)
  await typeInEditor(opened.window, source)
  await expect.poll(() => file(box)).toBe(source)
  return opened
}

function file(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

test('Alt+Enter on a heading makes a same-level sibling beneath the whole Node', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# Project\nintro line\n## Child\ndeep line\n# Second\nlast line\n'

  const { app, window } = await start(box, source)

  await line(window, '# Project').click()
  await window.keyboard.press('End')
  await window.keyboard.press('Alt+Enter')
  await window.keyboard.type('Third')

  const expected = '# Project\nintro line\n## Child\ndeep line\n# Third\n# Second\nlast line\n'
  await expect.poll(() => file(box)).toBe(expected)
  expect(await editorText(window)).toContain('# Third')

  await app.close()
})

test('Enter at the end of a body adds a line, not a sibling Node', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# One\nbody\n# Two\ntail\n'

  const { app, window } = await start(box, source)

  await line(window, 'body').click()
  await window.keyboard.press('End')
  await window.keyboard.press('Enter')
  await window.keyboard.type('second line')

  await expect.poll(() => file(box)).toBe('# One\nbody\nsecond line\n# Two\ntail\n')

  await app.close()
})

test('Alt+Enter at the end of a body makes a sibling Node', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# One\nbody\n# Two\ntail\n'

  const { app, window } = await start(box, source)

  await line(window, 'body').click()
  await window.keyboard.press('End')
  await window.keyboard.press('Alt+Enter')
  await window.keyboard.type('Middle')

  await expect.poll(() => file(box)).toBe('# One\nbody\n# Middle\n# Two\ntail\n')

  await app.close()
})

test('Enter inside a body splits it at the caret', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# One\nbody text\n'

  const { app, window } = await start(box, source)

  await line(window, 'body text').click()
  await window.keyboard.press('Home')
  await window.keyboard.press('ArrowRight')
  await window.keyboard.press('ArrowRight')
  await window.keyboard.press('ArrowRight')
  await window.keyboard.press('ArrowRight')
  await window.keyboard.press('Enter')
  await window.keyboard.type('more ')

  await expect.poll(() => file(box)).toBe('# One\nbody\nmore text\n')

  await app.close()
})

test('Tab demotes and Shift+Tab promotes the whole subtree', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\n# B\nbody\n## B child\n# C\n'

  const { app, window } = await start(box, source)

  await line(window, '# B').click()
  await window.keyboard.press('Tab')
  await expect.poll(() => file(box)).toBe('# A\n## B\nbody\n### B child\n# C\n')

  await window.keyboard.press('Shift+Tab')
  await expect.poll(() => file(box)).toBe(source)

  await app.close()
})

test('demoting the first child says why in the reveal line', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# Parent\n## Child\n'

  const { app, window } = await start(box, source)

  await line(window, '## Child').click()
  await window.keyboard.press('Tab')

  await expect(window.locator('#reveal')).toContainText(/first among its siblings/i)
  expect(file(box)).toBe(source)
  // The commands are still there; the explanation sits in the same line.
  await expect(window.locator('#reveal [data-command="demote"]')).toBeVisible()

  await app.close()
})

test('keyboard reorder is not available yet and does not move a line', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\na body\n# B\nb body\n'

  const { app, window } = await start(box, source)

  await line(window, '# B').click()
  await window.keyboard.press('Alt+ArrowUp')

  await expect(window.locator('#reveal')).toContainText(/keyboard reorder is not in this cut/i)
  expect(file(box)).toBe(source)

  await app.close()
})

test('a structural operation is one undo step, properties and body included', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\n# B\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody line\n'

  const { app, window } = await start(box, source)

  await heading(window, '# B').click({ position: { x: 4, y: 8 } })
  await window.keyboard.press('Tab')
  await expect.poll(() => file(box)).toBe('# A\n## B\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody line\n')

  await window.keyboard.press('Meta+z')
  await expect.poll(() => file(box)).toBe(source)

  await window.keyboard.press('Meta+Shift+z')
  await expect
    .poll(() => file(box))
    .toBe('# A\n## B\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody line\n')

  await app.close()
})

test('each structural operation is its own undo step', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\n# B\n# C\n'

  const { app, window } = await start(box, source)

  await line(window, '# B').click()
  await window.keyboard.press('Tab')
  await expect.poll(() => file(box)).toBe('# A\n## B\n# C\n')

  await line(window, '# C').click()
  await window.keyboard.press('Tab')
  await expect.poll(() => file(box)).toBe('# A\n## B\n## C\n')

  await window.keyboard.press('Meta+z')
  await expect.poll(() => file(box)).toBe('# A\n## B\n# C\n')

  await window.keyboard.press('Meta+z')
  await expect.poll(() => file(box)).toBe(source)

  await app.close()
})

test('undo history survives quit and relaunch for the document', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\n# B\nbody\n'

  const first = await start(box, source)
  await line(first.window, '# B').click()
  await first.window.keyboard.press('Tab')
  await expect.poll(() => file(box)).toBe('# A\n## B\nbody\n')
  await first.app.close()

  const second = await open(box)
  expect(await editorText(second.window)).toContain('## B')

  await second.window.keyboard.press('Meta+z')
  await expect.poll(() => file(box)).toBe(source)

  await second.window.keyboard.press('Meta+Shift+z')
  await expect.poll(() => file(box)).toBe('# A\n## B\nbody\n')

  await second.app.close()
})

test('a folded subtree stays folded when it is promoted past a sibling', async () => {
  const box = harness()
  boxes.push(box)
  const source = '# A\n## B\nb body\n### B child\n## D\nd body\n# C\n'

  const { app, window } = await start(box, source)

  // A, B and D have something beneath them; B is the second marker.
  await expect(window.locator(markers)).toHaveCount(3)
  await marker(window, 1).click()
  await expect(marker(window, 1)).toHaveAttribute('data-folded', 'true')
  await expect.poll(() => editorText(window)).not.toContain('b body')

  await window.locator('#editor .cm-line').filter({ hasText: /^## B/ }).click({ position: { x: 4, y: 8 } })
  await window.keyboard.press('Shift+Tab')

  await expect
    .poll(() => file(box))
    .toBe('# A\n## D\nd body\n# B\nb body\n## B child\n# C\n')

  // B moved below D; its marker is now third (A, D, B, C).
  await expect(marker(window, 2)).toHaveAttribute('data-folded', 'true')
  expect(await editorText(window)).not.toContain('b body')
  expect(await editorText(window)).not.toContain('## B child')

  await app.close()
})

/** Wait until the debounced atomic write has reached the file, then read it. */
async function savedFile(box: Harness, expected: string): Promise<void> {
  await expect.poll(() => file(box)).toBe(expected)
}

async function startConflict(
  box: Harness
): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  const opened = await open(box)
  const { app, window } = opened

  await typeInEditor(window, 'mine')
  await savedFile(box, 'mine')

  // Move the caret before the disk changes, so the next keystroke is the only
  // thing that makes the buffer dirty.
  await window.keyboard.press('Meta+ArrowDown')
  writeFileSync(todayFile(box.workspace), 'theirs\n', 'utf8')

  await window.keyboard.type(' dirty')
  await window.evaluate(() => document.defaultView?.dispatchEvent(new Event('focus')))

  await expect(window.locator('#banner')).toBeVisible()
  await expect(window.locator('#banner')).toContainText('File changed on disk')
  await expect(window.locator('#banner [data-action="reload"]')).toBeVisible()
  await expect(window.locator('#banner [data-action="copy"]')).toBeVisible()

  return opened
}

test('the Reveal line says Saved once the atomic write lands', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)
  await typeInEditor(window, 'first line')
  await savedFile(box, 'first line')

  const save = window.locator('#reveal .reveal-save')
  await expect(save).toBeVisible()
  await expect(save).toHaveAttribute('data-state', 'saved')
  await expect(save).toHaveText('Saved')

  await app.close()
})

test('an external edit reloads silently when the buffer is clean', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)
  await typeInEditor(window, 'mine')
  await savedFile(box, 'mine')

  writeFileSync(todayFile(box.workspace), 'theirs\n', 'utf8')
  await window.evaluate(() => document.defaultView?.dispatchEvent(new Event('focus')))

  await expect.poll(() => editorText(window)).toContain('theirs')
  await expect(window.locator('#banner')).toBeHidden()

  // The reloaded bytes are the new baseline, so the next write keeps them.
  await window.keyboard.press('Meta+ArrowDown')
  await window.keyboard.type(' again')
  await expect.poll(() => file(box)).toBe('theirs\n again')

  await app.close()
})

test('an external edit never clobbers a dirty buffer, and Reload follows the disk', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startConflict(box)

  // Give the debounce timer every chance to write the wrong bytes.
  await window.waitForTimeout(1200)
  expect(file(box)).toBe('theirs\n')
  expect(await editorText(window)).toContain('mine dirty')

  await window.locator('#banner [data-action="reload"]').click()

  await expect(window.locator('#banner')).toBeHidden()
  await expect.poll(() => editorText(window)).toContain('theirs')
  expect(file(box)).toBe('theirs\n')
  await expect(window.locator('#reveal .reveal-save')).toHaveText('Saved')

  await app.close()
})

test('Save as copy keeps both the buffer and the external edit, then saves beside them', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await startConflict(box)

  await window.locator('#banner [data-action="copy"]').click()
  await expect(window.locator('#banner')).toBeHidden()

  const files = readdirSync(box.workspace)
  const copyName = files.find((name) =>
    / \(conflict \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\)\.md$/.test(name)
  )
  expect(copyName).toBeDefined()
  if (copyName === undefined) throw new Error('no conflict copy was written')

  const copyPath = join(box.workspace, copyName)
  expect(readFileSync(copyPath, 'utf8')).toBe('mine dirty')
  expect(file(box)).toBe('theirs\n')
  await expect(window.locator('#reveal .reveal-save')).toHaveText('Saved')

  // The copy is the live Document now; later writes must not touch the original.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press('Meta+ArrowDown')
  await window.keyboard.type('!')
  await expect.poll(() => readFileSync(copyPath, 'utf8')).toBe('mine dirty!')
  expect(file(box)).toBe('theirs\n')

  await app.close()
})
