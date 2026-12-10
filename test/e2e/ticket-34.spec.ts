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
  typeInEditor,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const today = isoDay(0)
const yesterday = isoDay(-1)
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

function streamDay(window: Page, iso: string) {
  return window.locator(`.stream-day[data-stream-day="${iso}"]`)
}

async function openSidebar(window: Page): Promise<void> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
}

test('Stream is one inline editor: no jot input, styled earlier days, clean top bar', async ({
  box
}) => {
  writeFileSync(
    join(box.workspace, `${yesterday}.md`),
    `# Yesterday\nold note\n## TODO Renew the domain\ndeadline:: ${yesterday}\n`,
    'utf8'
  )
  writeFileSync(join(box.workspace, `${isoDay(-2)}.md`), '# Two days ago\nolder note\n', 'utf8')
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Plan\nalpha body\n', 'utf8')

  const { app, window } = await open(box)

  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(window.locator('#stream-view')).toBeVisible()
  await expect(window.locator('#stream-today')).toContainText('TODAY')
  await expect(window.locator('#stream-today-file')).toHaveText(`${today}.md`)

  // No second input, no fixed 520px box, no MRU tab strip.
  await expect(window.locator('#jot-input')).toHaveCount(0)
  await expect(window.locator('#jot-form')).toHaveCount(0)
  await expect(window.locator('#tabs')).toHaveCount(0)
  await expect(window.locator('#stream-tab')).toHaveCount(0)

  // The single breadcrumb names the location; the bar has its hairline border.
  await expect(window.locator('#breadcrumb')).toHaveText('Stream')
  await expect(window.locator('#breadcrumb .breadcrumb-dot')).toBeVisible()
  const border = await window
    .locator('#topbar')
    .evaluate((element) => getComputedStyle(element).borderBottomWidth)
  expect(border).toBe('1px')

  // Today *is* the live editor, sized tightly above YESTERDAY.
  const todayEditor = window.locator('#stream-today #editor')
  await expect(todayEditor).toBeVisible()
  const todayHeight = await todayEditor.evaluate((element) => element.getBoundingClientRect().height)
  expect(todayHeight).toBeLessThan(180)
  const todayBottom = await todayEditor.evaluate((element) => element.getBoundingClientRect().bottom)
  const yesterdayTop = await streamDay(window, yesterday)
    .locator('.stream-day-header')
    .evaluate((element) => element.getBoundingClientRect().top)
  expect(todayBottom).toBeLessThan(yesterdayTop)

  // Earlier days keep the full outline presentation.
  const past = window.locator('#stream-past')
  await expect(past).toContainText('YESTERDAY')
  await expect(past).toContainText('old note')
  await expect(past).toContainText('older note')

  const yesterdayBlock = streamDay(window, yesterday)
  await expect(yesterdayBlock.locator('.stream-line-hashes').first()).toHaveText('#')
  await expect(
    yesterdayBlock.locator('.stream-line-heading').filter({ hasText: 'Renew the domain' }).locator('.stream-line-hashes')
  ).toHaveText('##')
  await expect(yesterdayBlock.locator('.state-badge[data-state="TODO"]')).toHaveText('TODO')
  await expect(yesterdayBlock.locator('.deadline-chip')).toContainText('Overdue ·')
  await expect(yesterdayBlock).not.toContainText('deadline::')

  // The rail is docked on the right, open by default; the earlier TODO counts.
  await expect(window.locator('#focus-rail')).toBeVisible()
  await expect(meter(window)).toContainText('0/1')

  // Nothing typed means no Today file on disk; typing in the inline editor creates it.
  expect(existsSync(todayFile(box.workspace))).toBe(false)
  await typeInEditor(window, 'first thought')
  await expect.poll(() => todayText(box), FAST_POLL).toContain('first thought')
  await expect.poll(() => editorText(window)).toContain('first thought')

  await app.close()
})

test('check-off, quick add, meter, All clear, breadcrumb, and rail persistence', async ({
  box
}) => {
  writeFileSync(todayFile(box.workspace), '# TODO Existing task\n\nsee [[Alpha]]\n', 'utf8')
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

  // The rail flows from the top: All clear and DONE TODAY sit directly beneath
  // `+ Add task...`, never pinned to the bottom with a blank gap.
  const addBottom = await first.window
    .locator('#focus-add')
    .evaluate((element) => element.getBoundingClientRect().bottom)
  const clearTop = await first.window
    .locator('#focus-clear')
    .evaluate((element) => element.getBoundingClientRect().top)
  const doneTop = await first.window
    .locator('#focus-done-section')
    .evaluate((element) => element.getBoundingClientRect().top)
  expect(clearTop - addBottom).toBeLessThan(60)
  expect(doneTop - addBottom).toBeLessThan(160)

  // A [[Link]] opens the topic Document while the Focus rail stays docked.
  await first.window.locator('#editor .cm-link').first().click()
  await expect(first.window.locator('#doc-title')).toHaveText('Alpha')
  await expect(first.window.locator('#focus-rail')).toBeVisible()
  await expect(first.window.locator('#breadcrumb')).toHaveText('Stream/Alpha')
  await expect(first.window.locator('#tabs')).toHaveCount(0)

  // The breadcrumb's Stream is the quiet way back; `⌘1` also lands on Today.
  await first.window.locator('#breadcrumb-stream').click()
  await expect(first.window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(first.window.locator('#stream-view')).toBeVisible()
  await expect(first.window.locator('#breadcrumb')).toHaveText('Stream')
  await first.window.keyboard.press(`${mod}+t`)
  await expect(first.window.locator('#app')).toHaveAttribute('data-view', 'stream')

  // `⌘1` goes home as well, and `⌘\` hides the rail and remembers the choice.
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

test('a past day is edited inline in Stream and saves to its own file', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Today\nsome today note\n', 'utf8')
  writeFileSync(join(box.workspace, `${yesterday}.md`), '# Yesterday\nold note\n', 'utf8')
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\nalpha body\n', 'utf8')

  const todaySource = '# Today\nsome today note\n'

  const { app, window } = await open(box)

  // Clicking an earlier day keeps Stream and moves the one editor inside it.
  await streamDay(window, yesterday).locator('.stream-day-header').click()
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(streamDay(window, yesterday).locator('#editor')).toHaveCount(1)
  await expect(window.locator('#stream-today #editor')).toHaveCount(0)
  await expect(window.locator('#breadcrumb')).toHaveText('Stream')

  // The swap rendered the previous day (Today) as a styled preview in place.
  await expect(window.locator('#stream-today-body')).toBeVisible()
  await expect(window.locator('#stream-today-body')).toContainText('some today note')

  // Typing writes that exact `YYYY-MM-DD.md`; Today is never touched.
  await typeInEditor(window, 'inline edit')
  await expect
    .poll(() => readTextOrEmpty(join(box.workspace, `${yesterday}.md`)), FAST_POLL)
    .toContain('inline edit')
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(todaySource)

  // Quick Capture from an inline past day still lands in Today and keeps the
  // editor on the past day, ready for the next thought.
  await window.keyboard.press(`${mod}+n`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Quick capture')
  await window.locator('.overlay-input').fill('captured from yesterday')
  await window.keyboard.press('Enter')
  await expect
    .poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL)
    .toContain('# captured from yesterday')
  await expect(streamDay(window, yesterday).locator('#editor')).toHaveCount(1)
  await expect(window.locator('.overlay')).toHaveCount(0)

  // Clicking Today brings the editor back to Today's block at the top of Stream.
  await window.locator('#stream-today .stream-day-header').click()
  await expect(window.locator('#stream-today #editor')).toHaveCount(1)
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect.poll(() => editorText(window)).toContain('captured from yesterday')
  const scrollTop = await window
    .locator('#stream-view')
    .evaluate((element) => element.scrollTop)
  expect(scrollTop).toBe(0)

  // `⌘T` does the same from an inline past day.
  await streamDay(window, yesterday).locator('.stream-day-header').click()
  await expect(streamDay(window, yesterday).locator('#editor')).toHaveCount(1)
  await window.keyboard.press(`${mod}+t`)
  await expect(window.locator('#stream-today #editor')).toHaveCount(1)

  // A topic Document still gets its own page and the breadcrumb leads back.
  await openSidebar(window)
  await window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: 'Alpha' })
    .click()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'document')
  await window.locator('#breadcrumb-stream').click()
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')

  await app.close()
})

test('the sidebar lists topic Documents and never Daily Documents', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')
  writeFileSync(join(box.workspace, `${yesterday}.md`), '# Yesterday\nold note\n', 'utf8')
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\nalpha body\n', 'utf8')

  const { app, window } = await open(box)
  await openSidebar(window)

  const sidebar = window.locator('#sidebar')
  await expect(sidebar).toContainText('STREAM')
  await expect(sidebar).toContainText('AGENDA')
  await expect(sidebar).toContainText('DOCUMENTS')

  const rows = window.locator('#sidebar-documents .sidebar-row')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveText('Alpha')

  await app.close()
})
