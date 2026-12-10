import { expect, type Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, FAST_POLL, editorText, isoDay, open, todayFile, type Harness } from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function todayText(box: Harness): string {
  const file = todayFile(box.workspace)
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function todayExists(box: Harness): boolean {
  return existsSync(todayFile(box.workspace))
}

async function openCapture(window: Page): Promise<void> {
  await window.keyboard.press(`${mod}+n`)
  const overlay = window.locator('.overlay')
  await expect(overlay).toBeVisible()
  await expect(overlay).toHaveAttribute('role', 'dialog')
  await expect(overlay).toHaveAttribute('aria-modal', 'true')
  await expect(overlay).toHaveAttribute('aria-label', 'Quick capture')
  await expect(window.locator('.overlay-input')).toBeFocused()
}

async function openSidebar(window: Page): Promise<void> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
}

function editorScrollTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const app = document.querySelector('#app')
    if (app?.getAttribute('data-view') === 'stream') {
      const stream = document.querySelector('#stream-view')
      return stream instanceof HTMLElement ? stream.scrollTop : 0
    }
    const scroller = document.querySelector('#editor .cm-scroller')
    return scroller instanceof HTMLElement ? scroller.scrollTop : 0
  })
}

function agendaScrollTop(page: Page): Promise<number> {
  return page
    .locator('#agenda-view')
    .evaluate((element) => (element instanceof HTMLElement ? element.scrollTop : 0))
}

function selectedText(page: Page): Promise<string> {
  return page.evaluate(() => window.getSelection()?.toString() ?? '')
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

test('⌘N captures one line from the editor, creates today and shows the live date badge', async ({ box }) => {
  // A second Document keeps today's Daily Document off screen, so the capture
  // must create it with the atomic write path.
  writeFileSync(join(box.workspace, 'Notes.md'), '# Notes\n\nsome notes\n', 'utf8')
  const { app, window } = await open(box)

  await openSidebar(window)
  await window.locator('#sidebar-documents .sidebar-row').filter({ hasText: 'Notes' }).click()
  await expect(window.locator('#doc-title')).toHaveText('Notes')

  await openCapture(window)

  // The shell is one input line and nothing else: no rows, no empty state.
  await expect(window.locator('.overlay-row')).toHaveCount(0)
  await expect(window.locator('.overlay-list')).toBeHidden()
  await expect(window.locator('.overlay-empty')).toBeHidden()
  await expect(window.locator('#reveal')).toHaveAttribute('data-reveal-context', 'capture')
  await expect(window.locator('#reveal .reveal-command')).toHaveCount(2)
  await expect(window.locator('#reveal')).toContainText('Add to today')
  await expect(window.locator('#reveal')).toContainText('Cancel')

  // Tab cycles inside the modal shell and cannot leave it.
  await window.keyboard.press('Tab')
  await expect(window.locator('.overlay-input')).toBeFocused()

  // No badge for a partial or impossible date; both live badges for a real one.
  const input = window.locator('.overlay-input')
  await input.fill('book flights dec 99')
  await expect(window.locator('.overlay-badge[data-kind="date"]')).toBeHidden()
  await expect(window.locator('.overlay-badge[data-kind="state"]')).toBeHidden()
  await input.fill('book flights dec 11')
  const dateBadge = window.locator('.overlay-badge[data-kind="date"]')
  await expect(dateBadge).toBeVisible()
  await expect(dateBadge).toHaveText(/^Dec 11(, \d{4})?$/)
  await expect(window.locator('.overlay-badge[data-kind="state"]')).toHaveText('TODO')

  await input.fill('book flights 2030-05-09')
  await expect(dateBadge).toHaveText('May 9, 2030')

  await window.keyboard.press('Enter')
  await expect(window.locator('.overlay')).toHaveCount(0)

  // The date phrase left the heading and became a `deadline::` property, and
  // the captured Node is a TODO Task exactly as `⌘D` would have made it.
  const expected = '# TODO book flights\ndeadline:: 2030-05-09\n'
  await expect.poll(() => todayText(box), FAST_POLL).toBe(expected)
  await expect(window.locator('#editor .cm-content')).toBeFocused()
  await expect(window.locator('#reveal')).toHaveAttribute('data-reveal-context', 'outline')

  await app.close()
})

test('⌘N from the sidebar, switcher and search restores exact focus on Esc and Enter', async ({ box }) => {
  const { app, window } = await open(box)

  // Sidebar: Esc writes nothing and hands the same row its focus back.
  await openSidebar(window)
  const todayRow = window.locator('#sidebar [data-nav="today"]')
  await todayRow.focus()
  await openCapture(window)
  await window.locator('.overlay-input').fill('never written')
  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)
  await expect(todayRow).toBeFocused()
  expect(todayExists(box)).toBe(false)

  // Sidebar: Enter writes and still returns focus to the row.
  await openCapture(window)
  await window.locator('.overlay-input').fill('TODO From the sidebar 2030-03-04')
  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toBe(
    '# TODO From the sidebar\ndeadline:: 2030-03-04\n'
  )
  await expect(todayRow).toBeFocused()

  // Switcher: ⌘N replaces an open ⌘K overlay, and Esc lands back in the editor.
  // Click the blank last line, not the content centre, so we never hit the deadline chip.
  await window.locator('#editor .cm-line').last().click()
  await window.keyboard.press(`${mod}+k`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Switch Document')
  await openCapture(window)
  await expect(window.locator('.overlay')).toHaveCount(1)
  await window.keyboard.press('Escape')
  await expect(window.locator('#editor .cm-content')).toBeFocused()

  // The switcher also offers capture as an action.
  await window.keyboard.press(`${mod}+k`)
  await window.locator('.overlay-row').filter({ hasText: 'Quick Capture' }).click()
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Quick capture')
  await window.keyboard.press('Escape')

  // Search: ⌘N replaces the ⌘F overlay.
  await window.keyboard.press(`${mod}+f`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Search Workspace')
  await openCapture(window)
  await window.keyboard.press('Escape')
  await expect(window.locator('#editor .cm-content')).toBeFocused()

  await app.close()
})

test('⌘N from the switcher and search submits with Enter and restores the editor', async ({ box }) => {
  const { app, window } = await open(box)
  await window.locator('#editor .cm-content').click()

  // Switcher: replace ⌘K with capture, then Enter writes and hands the editor back.
  await window.keyboard.press(`${mod}+k`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Switch Document')
  await openCapture(window)
  await window.locator('.overlay-input').fill('From switcher 2030-04-05')
  await window.keyboard.press('Enter')
  await expect(window.locator('.overlay')).toHaveCount(0)
  await expect
    .poll(() => todayText(box), FAST_POLL)
    .toContain('# TODO From switcher\ndeadline:: 2030-04-05\n')
  await expect(window.locator('#editor .cm-content')).toBeFocused()

  // Search: the same path from ⌘F.
  await window.keyboard.press(`${mod}+f`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Search Workspace')
  await openCapture(window)
  await window.locator('.overlay-input').fill('From search 2030-05-06')
  await window.keyboard.press('Enter')
  await expect(window.locator('.overlay')).toHaveCount(0)
  await expect.poll(() => todayText(box), FAST_POLL).toContain('# TODO From search\ndeadline:: 2030-05-06\n')
  await expect(window.locator('#editor .cm-content')).toBeFocused()

  await app.close()
})

test('⌘N from a dynamic sidebar row returns focus to that row after the list re-renders', async ({ box }) => {
  writeFileSync(join(box.workspace, 'Notes.md'), '# Notes\n\nsome notes\n', 'utf8')
  const { app, window } = await open(box)

  await openSidebar(window)
  const notesRow = window.locator('#sidebar-documents .sidebar-row').filter({ hasText: 'Notes' })
  await notesRow.click()
  await expect(window.locator('#doc-title')).toHaveText('Notes')
  await notesRow.focus()
  await expect(notesRow).toBeFocused()

  await openCapture(window)
  await window.locator('.overlay-input').fill('From a sidebar row 2030-06-07')
  await window.keyboard.press('Enter')
  await expect
    .poll(() => todayText(box), FAST_POLL)
    .toContain('# TODO From a sidebar row\ndeadline:: 2030-06-07\n')

  // The sidebar rebuilt its list during the write; focus follows the same
  // Document row, not the detached button that held it before.
  await expect(notesRow).toBeFocused()
  await expect(notesRow).toHaveAttribute('data-document-path', join(box.workspace, 'Notes.md'))

  await app.close()
})

test.describe('unsaved open-buffer capture timing', () => {
  // Keep the production 500 ms debounce so typed edits stay unsaved in the live
  // buffer when Quick Capture opens and appends.
  test.use({ timings: { saveDebounceMs: 500, undoSaveDelayMs: 300 } })

  test('capturing into an open Daily Document keeps folds, selection, scroll and undo', async ({ box }) => {
    const source = ['# Alpha', 'alpha one', 'alpha two', '', '# Omega', 'omega body']
    for (let index = 1; index <= 140; index += 1) source.push(`filler ${index}`)
    writeFileSync(todayFile(box.workspace), `${source.join('\n')}\n`, 'utf8')

    const { app, window } = await open(box)

    // Fold Alpha's subtree, then work at the end of the buffer.
    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(`${mod}+ArrowUp`)
    await window.locator('#editor .cm-line').filter({ hasText: '# Alpha' }).click()
    await window.keyboard.press('Alt+ArrowLeft')
    await expect
      .poll(() => window.locator('.fold-marker[data-folded="true"]').count())
      .toBeGreaterThan(0)

    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(`${mod}+ArrowDown`)
    await window.keyboard.type('UNSAVED')
    for (let step = 0; step < 'UNSAVED'.length; step += 1) {
      await window.keyboard.press('Shift+ArrowLeft')
    }
    const selectionBefore = await selectedText(window)
    const scrollBefore = await editorScrollTop(window)
    expect(selectionBefore).toBe('UNSAVED')
    expect(scrollBefore).toBeGreaterThan(0)

    await openCapture(window)
    await window.locator('.overlay-input').fill('Folded capture 2030-07-08')
    await window.keyboard.press('Enter')

    await expect
      .poll(() => todayText(box), FAST_POLL)
      .toContain('# TODO Folded capture\ndeadline:: 2030-07-08\n')
    await expect(window.locator('#banner')).toBeHidden()
    await expect(window.locator('#editor .cm-content')).toBeFocused()
    await expect.poll(() => selectedText(window)).toBe(selectionBefore)
    await expect.poll(() => editorScrollTop(window)).toBe(scrollBefore)

    // The append did not enter undo history, so ⌘Z still undoes the typed edit.
    await window.keyboard.press(`${mod}+z`)
    await expect.poll(async () => (await editorText(window)).includes('UNSAVED')).toBe(false)
    await expect.poll(() => todayText(box), FAST_POLL).toContain('# TODO Folded capture')

    // Scrolling back to the fold proves the subtree stayed collapsed.
    await window.evaluate(() => {
      const app = document.querySelector('#app')
      const target =
        app?.getAttribute('data-view') === 'stream'
          ? document.querySelector('#stream-view')
          : document.querySelector('#editor .cm-scroller')
      if (target instanceof HTMLElement) target.scrollTop = 0
    })
    await expect
      .poll(() => window.locator('.fold-marker[data-folded="true"]').count())
      .toBeGreaterThan(0)

    await app.close()
  })
})

test('⌘N while capture is already open keeps the typed line', async ({ box }) => {
  const { app, window } = await open(box)

  await openCapture(window)
  const input = window.locator('.overlay-input')
  await input.fill('keep these words')

  await window.keyboard.press(`${mod}+n`)
  await expect(window.locator('.overlay')).toHaveCount(1)
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('keep these words')

  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)
  expect(todayExists(box)).toBe(false)

  await app.close()
})

test('a failed open-buffer save reverts the capture instead of duplicating it', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Original\n\nbody\n', 'utf8')
  const { app, window } = await open(box)

  // The disk moves under the clean editor, so the next write is a conflict.
  writeFileSync(todayFile(box.workspace), '# External\n\nchanged on disk\n', 'utf8')

  await openCapture(window)
  const input = window.locator('.overlay-input')
  await input.fill('Conflicting capture 2030-08-09')
  await window.keyboard.press('Enter')

  // The overlay stays open, the buffer is exactly where it was, and a retry
  // cannot append the same Node a second time.
  await expect(window.locator('.overlay')).toHaveCount(1)
  await expect(window.locator('#reveal .reveal-message')).toContainText('changed on disk')
  await expect.poll(async () => (await editorText(window)).includes('Conflicting capture')).toBe(false)

  await window.keyboard.press('Enter')
  await expect(window.locator('.overlay')).toHaveCount(1)
  await expect.poll(async () => (await editorText(window)).includes('Conflicting capture')).toBe(false)

  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)
  expect(readFileSync(todayFile(box.workspace), 'utf8')).toContain('External')

  await app.close()
})

test.describe('unsaved today-buffer capture timing', () => {
  // Keep the production 500 ms debounce so `\nUNSAVED` stays in the dirty buffer
  // until Quick Capture flushes it alongside the appended Node.
  test.use({ timings: { saveDebounceMs: 500, undoSaveDelayMs: 300 } })

  test('capturing while today is open keeps unsaved edits and restores selection and scroll', async ({ box }) => {
    const longSource = ['# Existing', 'first body line', '']
    for (let index = 1; index <= 140; index += 1) longSource.push(`body line ${index}`)
    longSource.push('')
    writeFileSync(todayFile(box.workspace), longSource.join('\n'), 'utf8')

    const { app, window } = await open(box)
    await expect(window.locator('#doc-title')).toHaveText(
      todayFile(box.workspace).split(/[/\\]/).pop()!.replace(/\.md$/, '')
    )

    // An unsaved edit at the end, then a real selection range higher in the
    // buffer, where the caret and the scroll position can both be restored
    // without CodeMirror scrolling the caret back into view.
    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(`${mod}+ArrowDown`)
    await window.keyboard.type('\nUNSAVED')
    for (let step = 0; step < 25; step += 1) await window.keyboard.press('ArrowUp')
    for (let step = 0; step < 8; step += 1) await window.keyboard.press('Shift+ArrowLeft')

    const selectionBefore = await selectedText(window)
    expect(selectionBefore).not.toBe('')
    const caretLineBefore = await caretLine(window)
    const scrollBefore = await editorScrollTop(window)
    expect(scrollBefore).toBeGreaterThan(0)

    await openCapture(window)
    await window.locator('.overlay-input').fill('Captured while open 2030-01-02')
    await expect(window.locator('.overlay-badge[data-kind="date"]')).toHaveText('Jan 2, 2030')
    await window.keyboard.press('Enter')

    // The same live buffer was saved with the capture, unsaved words included.
    await expect
      .poll(() => todayText(box), FAST_POLL)
      .toContain('# TODO Captured while open\ndeadline:: 2030-01-02\n')
    await expect.poll(() => todayText(box), FAST_POLL).toContain('UNSAVED')

    // No false external-edit conflict: the save controller adopted the write.
    await expect(window.locator('#banner')).toBeHidden()
    await expect(window.locator('#reveal .reveal-save[data-state="error"]')).toHaveCount(0)

    // Focus, the exact selection range and the scroll position come back.
    await expect(window.locator('#editor .cm-content')).toBeFocused()
    await expect.poll(() => selectedText(window)).toBe(selectionBefore)
    expect(await caretLine(window)).toBe(caretLineBefore)
    await expect.poll(() => editorScrollTop(window)).toBe(scrollBefore)

    await app.close()
  })
})

test('Esc cancels capture with nothing written and restores the caret and selection', async ({ box }) => {
  const { app, window } = await open(box)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.type('keep these words')
  for (let step = 0; step < 'words'.length; step += 1) {
    await window.keyboard.press('Shift+ArrowLeft')
  }
  expect(await selectedText(window)).toBe('words')
  const scrollBefore = await editorScrollTop(window)

  await openCapture(window)
  await window.locator('.overlay-input').fill('never written 2030-02-03')
  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)

  expect(todayText(box)).not.toContain('never written')
  await expect(window.locator('#editor .cm-content')).toBeFocused()
  await expect.poll(() => selectedText(window)).toBe('words')
  expect(await editorScrollTop(window)).toBe(scrollBefore)

  await app.close()
})

test('⌘N from the Agenda refreshes the list and returns focus and scroll', async ({ box }) => {
  const source: string[] = []
  for (let index = 1; index <= 40; index += 1) {
    source.push(`# TODO Task ${index}`, `deadline:: ${isoDay(1)}`, '')
  }
  writeFileSync(join(box.workspace, 'Work.md'), source.join('\n'), 'utf8')

  const { app, window } = await open(box)
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-row').first()).toBeVisible()

  await window.locator('#agenda-view').evaluate((element) => {
    if (element instanceof HTMLElement) element.scrollTop = 200
  })
  const scrollBefore = await agendaScrollTop(window)
  expect(scrollBefore).toBeGreaterThan(0)

  await openCapture(window)
  await window.locator('.overlay-input').fill(`TODO Captured from agenda ${isoDay(2)}`)
  await expect(window.locator('.overlay-badge[data-kind="date"]')).toBeVisible()
  await window.keyboard.press('Enter')

  // The Agenda stays open, gains the new Task, and keeps its exact focus and scroll.
  await expect(window.locator('.overlay')).toHaveCount(0)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(
    window.locator('.agenda-row').filter({ hasText: 'Captured from agenda' })
  ).toBeVisible()
  await expect(window.locator('#agenda-view')).toBeFocused()
  await expect.poll(() => agendaScrollTop(window)).toBe(scrollBefore)

  // Esc from Agenda capture also leaves the view untouched.
  await openCapture(window)
  await window.locator('.overlay-input').fill('not captured')
  await window.keyboard.press('Escape')
  expect(todayText(box)).not.toContain('not captured')

  await app.close()
})
