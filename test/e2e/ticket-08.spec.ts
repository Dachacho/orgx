import { expect, type Locator, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  test,
  FAST_POLL,
  isoDay,
  open,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function workSource(): string {
  return [
    '# TODO Overdue two',
    `deadline:: ${isoDay(-2)}`,
    'overdue body',
    '',
    '# TODO Due today',
    `deadline:: ${isoDay(0)}`,
    'today body',
    '',
    '# TODO Next week',
    `deadline:: ${isoDay(7)}`,
    '',
    '# TODO Too far',
    `deadline:: ${isoDay(20)}`,
    '',
    '# DONE Finished',
    `deadline:: ${isoDay(0)}`,
    '',
    '# Stateless dated',
    `deadline:: ${isoDay(1)}`,
    '',
    '# TODO Undated todo',
    '',
    '# Broken deadline',
    'deadline:: someday',
    ''
  ].join('\n')
}

function otherSource(): string {
  return [
    '# TODO Undated other',
    '',
    '# TODO Another overdue',
    `deadline:: ${isoDay(-1)}`,
    '',
    '# DONE Settled other',
    ''
  ].join('\n')
}

function seed(box: Harness): void {
  writeFileSync(join(box.workspace, 'Work.md'), workSource(), 'utf8')
  writeFileSync(join(box.workspace, 'Other.md'), otherSource(), 'utf8')
}

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

async function start(box: Harness): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  seed(box)
  return open(box)
}

async function openAgenda(window: Page): Promise<void> {
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-title')).toHaveText('Agenda')
}

function openTab(window: Page): Locator {
  return window.locator('.agenda-tab[data-tab="open"]')
}

function doneTab(window: Page): Locator {
  return window.locator('.agenda-tab[data-tab="done"]')
}

async function showDone(window: Page): Promise<Locator> {
  await doneTab(window).click()
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  return window.locator('.agenda-done-section')
}

async function selectedHeading(window: Page): Promise<string> {
  return (await window.locator('.agenda-row-selected .agenda-heading').textContent()) ?? ''
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

async function openDocument(window: Page, title: string): Promise<void> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
  await window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: new RegExp(`^${title}$`) })
    .click()
  await expect(window.locator('#doc-title')).toHaveText(title)
}

test('Ctrl/Cmd+Shift+A opens Open/Done tabs with LATER, UNDATED and broken deadlines', async ({ box }) => {
  const { app, window } = await start(box)

  await openAgenda(window)

  // The canvas replaces the editor, and the sidebar marks Agenda current.
  await expect(window.locator('#doc-header')).toBeHidden()
  await expect(window.locator('#editor')).toBeHidden()
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar.locator('[data-nav="agenda"]')).toHaveClass(/sidebar-row-active/)

  // Open is the default tab; Close all only appears once the user views Done.
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')
  await expect(doneTab(window)).toHaveText('Done 2')
  await expect(window.locator('#agenda-close-all')).toBeHidden()

  const labels = await window.locator('.agenda-section-header').allTextContents()
  expect(labels).toEqual([
    'OVERDUE',
    'TODAY',
    'NEXT 7 DAYS',
    'LATER',
    'UNDATED',
    'NEEDS FIX'
  ])

  // Overdue keeps the word beside the color.
  const overdue = window.locator('.agenda-row').filter({ hasText: 'Overdue two' })
  await expect(overdue).toContainText('2d overdue')
  await expect(overdue).toContainText('Work')

  // TODAY carries both a TODO and a stateless dated Node, but never the DONE one.
  const todaySection = window.locator('.agenda-section[data-section="today"]')
  await expect(todaySection).toContainText('Due today')
  await expect(window.locator('.agenda-row').filter({ hasText: 'Finished' })).toHaveCount(0)

  // Beyond the horizon stays visible in LATER rather than disappearing.
  const laterSection = window.locator('.agenda-section[data-section="later"]')
  await expect(laterSection).toContainText('Too far')

  // NEXT 7 DAYS includes a dated Node with no State.
  const nextSection = window.locator('.agenda-section[data-section="next7"]')
  await expect(nextSection).toContainText('Next week')
  await expect(nextSection).toContainText('Stateless dated')

  // Undated Nodes appear only when they are TODO.
  const undated = window.locator('.agenda-section[data-section="undated"]')
  await expect(undated).toContainText('Undated todo')
  await expect(undated).toContainText('Undated other')

  // A broken deadline is not dropped: its raw value surfaces in Needs fix.
  const needsFix = window.locator('.agenda-section[data-section="needsFix"]')
  await expect(needsFix).toContainText('Broken deadline')
  await expect(needsFix).toContainText('someday')
  await expect(needsFix.locator('.agenda-deadline-invalid')).toHaveText('someday')

  // The Done tab lists only unclosed DONE Tasks, muted with a strike, and reveals Close all.
  const done = await showDone(window)
  await expect(window.locator('#agenda-close-all')).toBeVisible()
  const finished = done.locator('.agenda-done-row').filter({ hasText: 'Finished' })
  await expect(finished).toBeVisible()
  await expect(finished).toContainText('Work')
  await expect(done).toContainText('Settled other')
  await expect(finished.locator('.state-badge[data-state="DONE"]')).toBeVisible()
  expect(
    await finished
      .locator('.agenda-heading')
      .evaluate((element) => getComputedStyle(element).textDecorationLine)
  ).toContain('line-through')

  // Esc returns to the Daily Document the Agenda was opened over.
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  await app.close()
})

test('the sidebar entry opens the Agenda and an empty Workspace shows one calm line', async ({ box }) => {
  const { app, window } = await open(box)

  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await sidebar.locator('[data-nav="agenda"]').click()

  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(sidebar.locator('[data-nav="agenda"]')).toHaveClass(/sidebar-row-active/)
  await expect(window.locator('.agenda-empty')).toHaveText(
    new RegExp(`^No dated Tasks\\. Capture one with (⌘N|Ctrl\\+N)\\.$`)
  )
  await expect(window.locator('.agenda-section')).toHaveCount(0)
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')
  await expect(doneTab(window)).toHaveText('Done 0')
  await expect(window.locator('#agenda-close-all')).toBeHidden()

  await showDone(window)
  await expect(window.locator('.agenda-empty')).toHaveText(
    'No finished Tasks waiting to be closed.'
  )

  await app.close()
})

test('Up/Down, Home/End and Enter move, jump to the exact Node, and Esc walks back', async ({ box }) => {
  const { app, window } = await start(box)

  await openAgenda(window)

  // Nearest overdue first: yesterday outranks two days ago.
  expect(await selectedHeading(window)).toBe('Another overdue')
  await window.keyboard.press('ArrowDown')
  expect(await selectedHeading(window)).toBe('Overdue two')
  await window.keyboard.press('ArrowUp')
  expect(await selectedHeading(window)).toBe('Another overdue')

  await window.keyboard.press('End')
  expect(await selectedHeading(window)).toBe('Broken deadline')
  await window.keyboard.press('Home')
  expect(await selectedHeading(window)).toBe('Another overdue')

  // Walk to Due today with the same keys a person would use.
  const headings = await window.locator('.agenda-heading').allTextContents()
  const dueToday = headings.indexOf('Due today')
  expect(dueToday).toBeGreaterThan(0)
  for (let step = 0; step < dueToday; step += 1) await window.keyboard.press('ArrowDown')
  expect(await selectedHeading(window)).toBe('Due today')

  await window.keyboard.press('Enter')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect.poll(() => caretLine(window)).toContain('Due today')

  // Back from a jumped Node returns to the Agenda with the same row selected;
  // a second Esc returns to the Document the Agenda was opened over.
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeVisible()
  expect(await selectedHeading(window)).toBe('Due today')
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  await app.close()
})

test('arrow keys and numbers switch between the Open and Done tabs', async ({ box }) => {
  const { app, window } = await start(box)

  await openAgenda(window)
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')

  await window.keyboard.press('ArrowRight')
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  await expect(window.locator('.agenda-done-row')).toHaveCount(2)

  await window.keyboard.press('ArrowLeft')
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')

  await window.keyboard.press('2')
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  await window.keyboard.press('1')
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')

  await app.close()
})

test('clicking a row jumps, and the Back button returns to the Agenda', async ({ box }) => {
  const { app, window } = await start(box)

  await openAgenda(window)
  await window.locator('.agenda-row').filter({ hasText: 'Next week' }).click()

  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect.poll(() => caretLine(window)).toContain('Next week')

  await expect(window.locator('#back')).toBeVisible()
  await window.locator('#back').click()
  await expect(window.locator('#agenda-view')).toBeVisible()
  expect(await selectedHeading(window)).toBe('Next week')

  await app.close()
})

test('clicking a State badge marks the Task DONE on disk and keeps the editor in step', async ({ box }) => {
  const { app, window } = await start(box)

  await openDocument(window, 'Work')
  const workPath = join(box.workspace, 'Work.md')
  const before = readFileSync(workPath, 'utf8')

  await openAgenda(window)
  const row = window.locator('.agenda-row').filter({ hasText: 'Due today' })
  await row.locator('.state-badge[data-state="TODO"]').click()

  const expected = before.replace('# TODO Due today', '# DONE Due today')
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toBe(expected)
  await expect(window.locator('.agenda-row').filter({ hasText: 'Due today' })).toHaveCount(0)
  await expect(doneTab(window)).toHaveText('Done 3')

  // Returning to the loaded Document shows the new State and saves normally;
  // there is no false external-edit conflict.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect(window.locator('#editor')).toContainText('DONE Due today')

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nstill writable')
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain('still writable')
  await expect(window.locator('#reveal .reveal-save[data-state="error"]')).toHaveCount(0)
  await expect(window.locator('#banner')).toBeHidden()

  await app.close()
})

test('clicking the state slot on a stateless dated Node in Agenda promotes it to TODO', async ({ box }) => {
  const { app, window } = await start(box)
  const workPath = join(box.workspace, 'Work.md')

  await openAgenda(window)
  const stateless = window.locator('.agenda-row').filter({ hasText: 'Stateless dated' })
  await stateless.locator('.agenda-state-slot').click()

  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain('# TODO Stateless dated')
  await expect(stateless.locator('.state-badge[data-state="TODO"]')).toBeVisible()

  await stateless.locator('.state-badge[data-state="TODO"]').click()
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain('# DONE Stateless dated')
  await expect(window.locator('.agenda-row').filter({ hasText: 'Stateless dated' })).toHaveCount(0)

  await app.close()
})

test('the Done tab jumps, and clicking DONE reopens the Task to TODO in place', async ({ box }) => {
  const { app, window } = await start(box)

  await openDocument(window, 'Work')
  const workPath = join(box.workspace, 'Work.md')
  const before = readFileSync(workPath, 'utf8')

  await openAgenda(window)
  const done = await showDone(window)
  const row = done.locator('.agenda-done-row').filter({ hasText: 'Finished' })

  // Clicking the row jumps to the Node.
  await row.locator('.agenda-heading').click()
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect.poll(() => caretLine(window)).toContain('Finished')

  // Back from a jumped finished Task returns to the Agenda (Open is default).
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')

  // Reopen it; the file changes and it moves back into Open.
  await showDone(window)
  await window
    .locator('.agenda-done-row')
    .filter({ hasText: 'Finished' })
    .locator('.state-badge[data-state="DONE"]')
    .click()

  const expected = before.replace('# DONE Finished', '# TODO Finished')
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toBe(expected)
  await expect(doneTab(window)).toHaveText('Done 1')

  await openTab(window).click()
  const active = window.locator('.agenda-row').filter({ hasText: 'Finished' })
  await expect(active).toBeVisible()
  await expect(active.locator('.state-badge[data-state="TODO"]')).toBeVisible()

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect(window.locator('#editor')).toContainText('TODO Finished')

  await app.close()
})

test('Close writes closed:: with the local date, and Close all settles every finished Task', async ({ box }) => {
  const { app, window } = await start(box)
  const workPath = join(box.workspace, 'Work.md')
  const otherPath = join(box.workspace, 'Other.md')
  const today = isoDay(0)

  await openAgenda(window)
  await showDone(window)

  await window
    .locator('.agenda-done-row')
    .filter({ hasText: 'Finished' })
    .locator('.agenda-close')
    .click()

  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain(
    `closed:: ${today}`
  )
  await expect(doneTab(window)).toHaveText('Done 1')
  await expect(window.locator('.agenda-done-row').filter({ hasText: 'Finished' })).toHaveCount(0)

  await window.locator('#agenda-close-all').click()
  await expect.poll(() => readFileSync(otherPath, 'utf8'), FAST_POLL).toContain(
    `closed:: ${today}`
  )
  await expect(doneTab(window)).toHaveText('Done 0')
  await expect(window.locator('#agenda-close-all')).toBeHidden()
  await expect(window.locator('.agenda-empty')).toHaveText(
    'No finished Tasks waiting to be closed.'
  )

  await app.close()
})

test('when every Task is finished, Open shows a calm line and Done carries the work', async ({ box }) => {
  writeFileSync(
    join(box.workspace, 'Only.md'),
    `# DONE Finished\ndeadline:: ${isoDay(0)}\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('.agenda-section')).toHaveCount(0)
  await expect(window.locator('.agenda-empty')).toHaveText(
    new RegExp(`^No open Tasks\\. Capture one with (⌘N|Ctrl\\+N)\\.$`)
  )
  await expect(doneTab(window)).toHaveText('Done 1')

  const done = await showDone(window)
  await expect(done.locator('.agenda-done-row').filter({ hasText: 'Finished' })).toBeVisible()

  await app.close()
})

test('reopening a DONE Task dated beyond 7 days puts it back in LATER', async ({ box }) => {
  writeFileSync(
    join(box.workspace, 'Future.md'),
    `# DONE Distant milestone\ndeadline:: ${isoDay(20)}\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  const done = await showDone(window)
  await done
    .locator('.agenda-done-row')
    .filter({ hasText: 'Distant milestone' })
    .locator('.state-badge[data-state="DONE"]')
    .click()

  await expect
    .poll(() => readFileSync(join(box.workspace, 'Future.md'), 'utf8'), FAST_POLL)
    .toContain('# TODO Distant milestone')
  await expect(doneTab(window)).toHaveText('Done 0')

  await openTab(window).click()
  const later = window.locator('.agenda-section[data-section="later"]')
  await expect(later).toContainText('Distant milestone')

  await app.close()
})
