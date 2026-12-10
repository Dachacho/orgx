import { expect, type Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  test,
  FAST_POLL,
  editorText,
  isoDay,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const today = isoDay(0)
const tomorrow = isoDay(1)

function todayText(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

async function railRow(window: Page, title: string) {
  return window.locator('.focus-task').filter({ hasText: title })
}

function meter(window: Page) {
  return window.locator('#meter')
}

test('launch lands in Stream with the Focus rail, meter, and earlier days below', async ({ box }) => {
  writeFileSync(join(box.workspace, `${isoDay(-1)}.md`), '# Yesterday\nold note\n', 'utf8')
  writeFileSync(join(box.workspace, `${isoDay(-2)}.md`), '# Two days ago\nolder note\n', 'utf8')
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Plan\nalpha body\n', 'utf8')

  const { app, window } = await open(box)

  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(window.locator('#stream-view')).toBeVisible()
  await expect(window.locator('#stream-today')).toContainText('TODAY')
  await expect(window.locator('#stream-today-file')).toHaveText(`${today}.md`)
  await expect(window.locator('#stream-past')).toContainText('YESTERDAY')
  await expect(window.locator('#stream-past')).toContainText('old note')
  await expect(window.locator('#stream-past')).toContainText('older note')

  // The rail is docked on the right, open by default.
  await expect(window.locator('#focus-rail')).toBeVisible()
  await expect(window.locator('#focus-add-input')).toBeVisible()
  await expect(window.locator('#stream-tab')).toHaveClass(/workbench-tab-active/)
  await expect(meter(window)).toContainText('0/0')

  // Nothing typed means no Today file on disk.
  expect(existsSync(todayFile(box.workspace))).toBe(false)

  // A quiet `# jot...` line creates Today on the first write and renders live.
  await window.locator('#jot-input').fill('first thought')
  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toBe('# first thought\n')
  await expect.poll(() => editorText(window)).toContain('first thought')
  await expect(window.locator('#jot-input')).toHaveValue('')

  await app.close()
})

test('check-off, quick add, meter, All clear, tabs, back pill, and rail persistence', async ({ box }) => {
  writeFileSync(
    todayFile(box.workspace),
    '# TODO Existing task\n\nsee [[Alpha]]\n',
    'utf8'
  )
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\nalpha body\n', 'utf8')

  const first = await open(box)
  await expect.poll(async () => meter(first.window).textContent(), FAST_POLL).toBe('□ 0/1')
  await expect(await railRow(first.window, 'Existing task')).toBeVisible()

  // `+ Add task...` writes a real `# TODO` to Today without typing the syntax.
  await first.window.locator('#focus-add-input').fill('write tests tomorrow')
  await first.window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toContain(
    '# TODO write tests\ndeadline::' + ` ${tomorrow}`
  )
  await expect.poll(async () => meter(first.window).textContent(), FAST_POLL).toBe('□□ 0/2')
  await expect(await railRow(first.window, 'write tests')).toBeVisible()
  await expect.poll(() => editorText(first.window)).toContain('write tests')

  // Check-off flips the buffer on disk, moves the row to DONE TODAY, and ticks the meter.
  await (await railRow(first.window, 'write tests')).locator('.focus-check').click()
  await expect.poll(() => todayText(box), FAST_POLL).toContain('# DONE write tests')
  await expect(first.window.locator('#focus-done')).toContainText('write tests')
  await expect.poll(async () => meter(first.window).textContent(), FAST_POLL).toBe('■□ 1/2')
  await expect(first.window.locator('#banner')).toBeHidden()

  // The last open Task settles into a calm All clear state, with DONE TODAY kept.
  await (await railRow(first.window, 'Existing task')).locator('.focus-check').click()
  await expect.poll(() => todayText(box), FAST_POLL).toContain('# DONE Existing task')
  await expect.poll(async () => meter(first.window).textContent(), FAST_POLL).toBe('■■ 2/2')
  await expect(first.window.locator('#focus-clear')).toBeVisible()
  await expect(first.window.locator('#focus-clear')).toContainText(/All clear · .+ ✓/)
  await expect(first.window.locator('#focus-done')).toContainText('Existing task')
  await expect(first.window.locator('#focus-open .focus-task')).toHaveCount(0)

  // A [[Link]] opens the topic Document while the Focus rail stays docked.
  await first.window.locator('#editor .cm-link').first().click()
  await expect(first.window.locator('#doc-title')).toHaveText('Alpha')
  await expect(first.window.locator('#focus-rail')).toBeVisible()

  // `← Stream` returns to Today, and `⌘2` reopens the recent topic Document.
  await first.window.locator('#back-to-stream').click()
  await expect(first.window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(first.window.locator('#stream-view')).toBeVisible()
  await first.window.keyboard.press(`${mod}+2`)
  await expect(first.window.locator('#doc-title')).toHaveText('Alpha')

  // `⌘1` goes home, and `⌘\` hides the rail and remembers the choice.
  await first.window.keyboard.press(`${mod}+1`)
  await expect(first.window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await first.window.keyboard.press(`${mod}+\\`)
  await expect(first.window.locator('#focus-rail')).toBeHidden()
  await expect
    .poll(() => {
      try {
        return JSON.parse(readFileSync(join(box.userData, 'navigation.json'), 'utf8'))
          .focusRailCollapsed
      } catch {
        return false
      }
    }, FAST_POLL)
    .toBe(true)

  await first.app.close()

  const second = await open(box)
  await expect(second.window.locator('#focus-rail')).toBeHidden()
  await second.window.keyboard.press(`${mod}+\\`)
  await expect(second.window.locator('#focus-rail')).toBeVisible()
  await second.app.close()
})
