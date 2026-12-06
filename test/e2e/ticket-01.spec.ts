import { expect, test } from '@playwright/test'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  countLines,
  editorText,
  harness,
  open,
  rememberWorkspace,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const boxes: Harness[] = []
test.afterEach(() => {
  for (const box of boxes.splice(0)) rmSync(box.root, { recursive: true, force: true })
})

test('first launch asks for a folder and opens today with the caret live', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)

  expect(
    await window.evaluate(() => document.activeElement?.closest('#editor') !== null)
  ).toBe(true)
  expect(countLines(box.pickLog)).toBe(1)
  expect(readdirSync(box.workspace)).toEqual([])
  expect(await editorText(window)).toBe('')

  // Nothing else: one window, no dialog, no copy. The editor and the reveal
  // line are the only things on screen.
  expect(app.windows()).toHaveLength(1)
  expect(await window.evaluate(() => document.querySelectorAll('dialog,[role=dialog]').length)).toBe(0)
  expect(
    await window.evaluate(() =>
      [...document.querySelectorAll('#app > *')].flatMap((element) => {
        if (element instanceof HTMLElement && element.hidden) return []
        return [element.tagName === 'DIV' ? element.id : element.tagName]
      })
    )
  ).toEqual(['MAIN', 'reveal'])

  await app.close()
})

test('the first keystroke creates the document, not the launch', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)
  expect(readdirSync(box.workspace)).toEqual([])

  await typeInEditor(window, 'the first line')
  await expect.poll(() => editorText(window)).toContain('the first line')
  await expect
    .poll(() => readFileSync(todayFile(box.workspace), 'utf8'))
    .toContain('the first line')

  await app.close()
})

test('second launch reopens the workspace and the document without a picker', async () => {
  const box = harness()
  boxes.push(box)

  const first = await open(box)
  await typeInEditor(first.window, 'kept across launches')
  await expect
    .poll(() => readFileSync(todayFile(box.workspace), 'utf8'))
    .toContain('kept across launches')
  await first.app.close()

  const second = await open(box)

  expect(countLines(box.pickLog)).toBe(1)
  expect(await editorText(second.window)).toBe('kept across launches')
  expect(
    await second.window.evaluate(() => document.activeElement?.closest('#editor') !== null)
  ).toBe(true)

  await second.app.close()
})

test('a moved workspace produces a plain message and asks again instead of crashing', async () => {
  const box = harness()
  boxes.push(box)
  const elsewhere = join(box.root, 'workspace-elsewhere')
  mkdirSync(elsewhere)

  rememberWorkspace(box, join(box.root, 'deleted-folder'))

  const { app, window } = await open(box, elsewhere)

  await expect(window.locator('#notice')).toHaveText(/can.t find your workspace/i)
  expect(countLines(box.pickLog)).toBe(1)

  await typeInEditor(window, 'recovered')
  await expect
    .poll(() => readdirSync(elsewhere))
    .toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\.md$/)])

  await app.close()
})
