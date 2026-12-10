import { expect, type Page } from '@playwright/test'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  test,
  FAST_POLL,
  editorText,
  isoDay,
  open,
  readTextOrEmpty,
  todayFile,
  typeInEditor
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

interface TestClockWindow {
  __orgxTestClock?: {
    now(): string
    set(iso: string): Promise<string>
  }
}

function dayFile(workspace: string, iso: string): string {
  return join(workspace, `${iso}.md`)
}

function isoOf(file: string): string {
  const name = file.split(/[/\\]/).pop() ?? file
  return name.replace(/\.md$/, '')
}

/** Move the renderer's local clock to just after the next midnight. */
async function advanceAcrossMidnight(
  window: Page
): Promise<{ previous: string; next: string }> {
  await expect(window.locator('#stream-today-file')).toHaveText(/^\d{4}-\d{2}-\d{2}\.md$/)
  const previous = isoOf(await window.locator('#stream-today-file').innerText())

  const next = await window.evaluate((iso) => {
    const [year, month, day] = iso.split('-').map(Number)
    const midnight = new Date(year ?? 0, (month ?? 1) - 1, (day ?? 1) + 1, 0, 0, 5)
    const clock = (window as unknown as TestClockWindow).__orgxTestClock
    if (clock === undefined) throw new Error('the test clock seam is missing')
    return clock.set(midnight.toISOString())
  }, previous)

  return { previous, next }
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

function allClearLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const localMonth = month ?? 1
  const localDay = day ?? 1
  const date = new Date(year ?? 0, localMonth - 1, localDay)
  const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  return `All clear · ${weekdays[date.getDay()] ?? ''} ${String(localMonth).padStart(
    2,
    '0'
  )}/${String(localDay).padStart(2, '0')} ✓`
}

interface CapturePanelBridge {
  testToggleGlobalCapture(): Promise<boolean>
}

test('clean Today in Stream rolls forward without creating the new file', async ({ box }) => {
  const oldIso = isoOf(todayFile(box.workspace))
  const source = '# Morning\nA quiet body.\n'
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  const { app, window } = await open(box)

  await expect(window.locator('#stream-today-file')).toHaveText(`${oldIso}.md`)
  await expect(window.locator('#stream-today-label')).toContainText('TODAY')

  const { next } = await advanceAcrossMidnight(window)

  await expect(window.locator('#stream-today-file')).toHaveText(`${next}.md`)
  await expect(window.locator('#stream-today-label')).toContainText('TODAY')
  await expect(window.locator('#stream-today')).toHaveAttribute('data-active', 'true')

  const oldBlock = window.locator(`#stream-past .stream-day[data-stream-day="${oldIso}"]`)
  await expect(oldBlock).toBeVisible()
  await expect(oldBlock.locator('.stream-day-label')).toHaveText(/^YESTERDAY/)
  await expect(oldBlock.locator('.stream-line-heading')).toContainText('Morning')
  await expect(oldBlock).toContainText('A quiet body.')

  // The invariant: an empty new Today lives only in the editor.
  expect(existsSync(dayFile(box.workspace, next))).toBe(false)
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(source)

  await expect(window.locator('#stream-today .stream-day-mount #editor')).toBeVisible()
  await typeInEditor(window, '# Fresh start\n')

  await expect.poll(() => existsSync(dayFile(box.workspace, next)), FAST_POLL).toBe(true)
  expect(readTextOrEmpty(dayFile(box.workspace, next))).toBe('# Fresh start\n')
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(source)

  await app.close()
})

test.describe('dirty Today', () => {
  // Keep the buffer dirty long enough to cross midnight before autosave.
  test.use({ timings: { saveDebounceMs: 5_000 } })

  test('relabels in place, keeps the caret, and never loses edits', async ({ box }) => {
    const oldIso = isoOf(todayFile(box.workspace))
    writeFileSync(todayFile(box.workspace), '# Morning\nsaved body\n', 'utf8')
    const { app, window } = await open(box)

    await typeInEditor(window, 'unsaved tail')
    const edited = await editorText(window)
    expect(edited).toContain('unsaved tail')

    const { next } = await advanceAcrossMidnight(window)

    const oldBlock = window.locator(`#stream-past .stream-day[data-stream-day="${oldIso}"]`)
    await expect(oldBlock).toHaveAttribute('data-active', 'true')
    await expect(oldBlock.locator('#editor')).toBeVisible()
    await expect(window.locator('#stream-today-file')).toHaveText(`${next}.md`)
    await expect(window.locator('#stream-today')).toHaveAttribute('data-active', 'false')
    await expect(window.locator('#reveal')).toContainText('New day — ⌘T for Today')

    // The caret and every edit stayed exactly where they were.
    expect(await editorText(window)).toBe(edited)
    expect(await caretLine(window)).toBe('unsaved tail')

    // Relabelling gave the old day a real file to keep the live buffer in.
    await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toContain(
      'unsaved tail'
    )
    expect(existsSync(dayFile(box.workspace, next))).toBe(false)

    await app.close()
  })
})

test('Focus rail and an open Agenda re-bucket immediately at midnight', async ({ box }) => {
  const source = [
    '# TODO Due today',
    `deadline:: ${isoDay(0)}`,
    '# TODO Due tomorrow',
    `deadline:: ${isoDay(1)}`,
    '# DONE Finished',
    ''
  ].join('\n')
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  const { app, window } = await open(box)

  await expect(window.locator('#focus-open .focus-section')).toHaveText(['TODAY', 'NEXT'])
  await expect(window.locator('#focus-count')).toHaveText('2')
  await expect(window.locator('#meter')).toContainText('1/3')

  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-section[data-section="today"]')).toContainText('Due today')
  await expect(window.locator('.agenda-section[data-section="next7"]')).toContainText(
    'Due tomorrow'
  )

  await advanceAcrossMidnight(window)

  // The Agenda stays open; only its buckets move.
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-section[data-section="overdue"]')).toContainText(
    'Due today'
  )
  await expect(window.locator('.agenda-section[data-section="today"]')).toContainText(
    'Due tomorrow'
  )

  await window.keyboard.press('Escape')
  await expect(window.locator('#focus-open .focus-section')).toHaveText(['OVERDUE', 'TODAY'])
  await expect(window.locator('#focus-count')).toHaveText('2')
  await expect(window.locator('#meter')).toContainText('1/3')
  await expect(window.locator('#meter')).toHaveAttribute('aria-label', '1 of 3 Tasks done')

  await app.close()
})

test('All clear follows the new day and capture targets the live local date', async ({ box }) => {
  const oldIso = isoOf(todayFile(box.workspace))
  const source = '# A plain note\nNo Tasks here.\n'
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  const { app, window } = await open(box)

  await expect(window.locator('#focus-clear')).toBeVisible()
  await expect(window.locator('#focus-clear')).toHaveText(allClearLabel(oldIso))

  const { next } = await advanceAcrossMidnight(window)

  await expect(window.locator('#focus-clear')).toBeVisible()
  await expect(window.locator('#focus-clear')).toHaveText(allClearLabel(next))
  expect(existsSync(dayFile(box.workspace, next))).toBe(false)

  // `⌘N` on the new Today writes the new day's file.
  await window.keyboard.press(`${mod}+n`)
  await window.locator('.overlay-input').fill('late thought')
  await window.keyboard.press('Enter')
  await expect.poll(() => readTextOrEmpty(dayFile(box.workspace, next)), FAST_POLL).toContain(
    '# late thought'
  )

  // Clicking Yesterday moves the editor there; `⌘T` brings the new Today back.
  await window.locator(`#stream-past .stream-day[data-stream-day="${oldIso}"]`).click()
  await expect(
    window.locator(`#stream-past .stream-day[data-stream-day="${oldIso}"] #editor`)
  ).toBeVisible()
  await window.keyboard.press(`${mod}+t`)
  await expect(window.locator('#stream-today .stream-day-mount #editor')).toBeVisible()
  await expect(window.locator('#stream-today-file')).toHaveText(`${next}.md`)

  // The Focus rail's inline add uses the same live date as the editor.
  await window.locator('#focus-add-input').fill('rail task')
  await window.locator('#focus-add-input').press('Enter')
  await expect.poll(() => readTextOrEmpty(dayFile(box.workspace, next)), FAST_POLL).toContain(
    '# TODO rail task'
  )

  // The global capture panel routes back through this window's live clock too.
  const panelPromise = app.waitForEvent('window')
  const toggled = await window.evaluate(() =>
    (window as unknown as { orgx: CapturePanelBridge }).orgx.testToggleGlobalCapture()
  )
  expect(toggled).toBe(true)
  const panel = await panelPromise
  await panel.waitForSelector('.overlay-input')
  await panel.locator('.overlay-input').fill('floating task')
  await panel.locator('.overlay-input').press('Enter')
  await expect.poll(() => readTextOrEmpty(dayFile(box.workspace, next)), FAST_POLL).toContain(
    '# floating task'
  )

  // Every late write stayed in the new day; yesterday is untouched.
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(source)

  await app.close()
})
