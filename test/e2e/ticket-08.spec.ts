import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupBoxes,
  harness,
  open,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

/** A local calendar day offset, built without parsing `YYYY-MM-DD` as UTC. */
function isoDay(offset: number): string {
  const now = new Date()
  const base =
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) + offset * 24 * 60 * 60 * 1000
  const day = new Date(base)
  const month = String(day.getUTCMonth() + 1).padStart(2, '0')
  const date = String(day.getUTCDate()).padStart(2, '0')
  return `${day.getUTCFullYear()}-${month}-${date}`
}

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

/** Expand the quiet DONE drawer and return it. */
async function expandDone(window: Page): Promise<Locator> {
  const drawer = window.locator('.agenda-done')
  await expect(drawer).toBeVisible()
  const list = drawer.locator('.agenda-done-list')
  if (await list.isHidden()) await drawer.locator('.agenda-done-header').click()
  await expect(list).toBeVisible()
  return drawer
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
  if (await sidebar.isHidden()) await window.keyboard.press(`${mod}+\\`)
  await expect(sidebar).toBeVisible()
  await window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: new RegExp(`^${title}$`) })
    .click()
  await expect(window.locator('#doc-title')).toHaveText(title)
}

test('Ctrl/Cmd+Shift+A opens the Agenda with fixed sections, settled DONE drawer and broken deadlines', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openAgenda(window)

  // The canvas replaces the editor, and the sidebar marks Agenda current.
  await expect(window.locator('#doc-header')).toBeHidden()
  await expect(window.locator('#editor')).toBeHidden()
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.keyboard.press(`${mod}+\\`)
  await expect(sidebar.locator('[data-nav="agenda"]')).toHaveClass(/sidebar-row-active/)

  const labels = await window.locator('.agenda-section-header').allTextContents()
  expect(labels).toEqual([
    'OVERDUE',
    'TODAY',
    'NEXT 7 DAYS',
    'UNDATED TODO',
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

  // DONE Tasks settle into a quiet, collapsed drawer with a tabular count.
  const drawer = window.locator('.agenda-done')
  await expect(drawer).toBeVisible()
  await expect(drawer.locator('.agenda-done-label')).toHaveText('DONE')
  await expect(drawer.locator('.agenda-done-count')).toHaveText('2')
  await expect(drawer.locator('.agenda-done-list')).toBeHidden()

  await drawer.locator('.agenda-done-header').click()
  await expect(drawer.locator('.agenda-done-list')).toBeVisible()
  const finished = window.locator('.agenda-done-row').filter({ hasText: 'Finished' })
  await expect(finished).toBeVisible()
  await expect(finished.locator('.state-badge[data-state="DONE"]')).toBeVisible()
  await expect(finished).toContainText('Work')

  // NEXT 7 DAYS includes a dated Node with no State, and nothing past day seven.
  const nextSection = window.locator('.agenda-section[data-section="next7"]')
  await expect(nextSection).toContainText('Next week')
  await expect(nextSection).toContainText('Stateless dated')
  await expect(window.locator('.agenda-row').filter({ hasText: 'Too far' })).toHaveCount(0)

  // Undated Nodes appear only when they are TODO.
  const undated = window.locator('.agenda-section[data-section="undated"]')
  await expect(undated).toContainText('Undated todo')
  await expect(undated).toContainText('Undated other')

  // A broken deadline is not dropped: its raw value surfaces in Needs fix.
  const needsFix = window.locator('.agenda-section[data-section="needsFix"]')
  await expect(needsFix).toContainText('Broken deadline')
  await expect(needsFix).toContainText('someday')
  await expect(needsFix.locator('.agenda-deadline-invalid')).toHaveText('someday')

  // Esc returns to the Daily Document the Agenda was opened over.
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  await app.close()
})

test('the sidebar entry opens the Agenda and an empty Workspace shows one calm line', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await open(box)

  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.keyboard.press(`${mod}+\\`)
  await sidebar.locator('[data-nav="agenda"]').click()

  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(sidebar.locator('[data-nav="agenda"]')).toHaveClass(/sidebar-row-active/)
  await expect(window.locator('.agenda-empty')).toHaveText(
    new RegExp(`^No dated Tasks\\. Capture one with (⌘N|Ctrl\\+N)\\.$`)
  )
  await expect(window.locator('.agenda-section')).toHaveCount(0)
  await expect(window.locator('.agenda-done')).toHaveCount(0)

  await app.close()
})

test('Up/Down, Home/End and Enter move, jump to the exact Node, and Esc walks back', async () => {
  const box = harness()
  boxes.push(box)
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

test('clicking a row jumps, and the Back button returns to the Agenda', async () => {
  const box = harness()
  boxes.push(box)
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

test('clicking a State badge marks the Task DONE on disk and keeps the editor in step', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Work')
  const workPath = join(box.workspace, 'Work.md')
  const before = readFileSync(workPath, 'utf8')

  await openAgenda(window)
  const row = window.locator('.agenda-row').filter({ hasText: 'Due today' })
  await row.locator('.state-badge[data-state="TODO"]').click()

  const expected = before.replace('# TODO Due today', '# DONE Due today')
  await expect.poll(() => readFileSync(workPath, 'utf8')).toBe(expected)
  await expect(window.locator('.agenda-row').filter({ hasText: 'Due today' })).toHaveCount(0)

  // Returning to the loaded Document shows the new State and saves normally;
  // there is no false external-edit conflict.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect(window.locator('#editor')).toContainText('DONE Due today')

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nstill writable')
  await expect.poll(() => readFileSync(workPath, 'utf8')).toContain('still writable')
  await expect(window.locator('#reveal .reveal-save[data-state="error"]')).toHaveCount(0)
  await expect(window.locator('#banner')).toBeHidden()

  await app.close()
})

test('clicking the state slot on a stateless dated Node in Agenda promotes it to TODO', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)
  const workPath = join(box.workspace, 'Work.md')

  await openAgenda(window)
  const stateless = window.locator('.agenda-row').filter({ hasText: 'Stateless dated' })
  await stateless.locator('.agenda-state-slot').click()

  await expect.poll(() => readFileSync(workPath, 'utf8')).toContain('# TODO Stateless dated')
  await expect(stateless.locator('.state-badge[data-state="TODO"]')).toBeVisible()

  await stateless.locator('.state-badge[data-state="TODO"]').click()
  await expect.poll(() => readFileSync(workPath, 'utf8')).toContain('# DONE Stateless dated')
  await expect(window.locator('.agenda-row').filter({ hasText: 'Stateless dated' })).toHaveCount(0)

  await app.close()
})

test('the DONE drawer expands, shows settled rows, jumps to the Node and Esc returns', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openAgenda(window)
  const drawer = window.locator('.agenda-done')
  await expect(drawer).toBeVisible()
  await expect(drawer.locator('.agenda-done-list')).toBeHidden()
  // The DONE drawer sits outside the active listbox so ARIA roles stay valid.
  expect(await window.locator('#agenda-sections .agenda-done').count()).toBe(0)
  await expect(drawer.locator('.agenda-done-header')).toHaveAttribute(
    'aria-controls',
    'agenda-done-list'
  )

  await expandDone(window)
  const row = window.locator('.agenda-done-row').filter({ hasText: 'Finished' })
  await expect(row).toBeVisible()
  await expect(row.locator('.state-badge[data-state="DONE"]')).toBeVisible()

  const decoration = await row
    .locator('.agenda-heading')
    .evaluate((element) => getComputedStyle(element).textDecorationLine)
  expect(decoration).toContain('line-through')

  // Keyboard Enter on a focused settled row jumps cleanly.
  await row.focus()
  await window.keyboard.press('Enter')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect.poll(() => caretLine(window)).toContain('Finished')

  // Back from a jumped settled Task returns to the Agenda.
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeVisible()
  // A fresh Agenda open collapses the drawer again.
  await expect(window.locator('.agenda-done-list')).toBeHidden()

  await app.close()
})

test('clicking DONE in the settled drawer reopens the Task to TODO on disk without a false conflict', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Work')
  const workPath = join(box.workspace, 'Work.md')
  const before = readFileSync(workPath, 'utf8')

  await openAgenda(window)
  await expandDone(window)
  const row = window.locator('.agenda-done-row').filter({ hasText: 'Finished' })
  await row.locator('.state-badge[data-state="DONE"]').click()

  const expected = before.replace('# DONE Finished', '# TODO Finished')
  await expect.poll(() => readFileSync(workPath, 'utf8')).toBe(expected)

  // The drawer stays expanded across the in-place refresh and keeps the other
  // settled Task; the reopened Task moves back into an active section.
  const drawer = window.locator('.agenda-done')
  await expect(drawer).toBeVisible()
  await expect(drawer.locator('.agenda-done-list')).toBeVisible()
  await expect(drawer.locator('.agenda-done-count')).toHaveText('1')

  const active = window.locator('.agenda-row').filter({ hasText: 'Finished' })
  await expect(active).toBeVisible()
  await expect(active.locator('.state-badge[data-state="TODO"]')).toBeVisible()

  // Returning to the loaded Document shows TODO and saves normally: no false
  // external-edit conflict from the atomic Agenda write.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Work')
  await expect(window.locator('#editor')).toContainText('TODO Finished')

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nstill writable after reopen')
  await expect.poll(() => readFileSync(workPath, 'utf8')).toContain('still writable after reopen')
  await expect(window.locator('#reveal .reveal-save[data-state="error"]')).toHaveCount(0)
  await expect(window.locator('#banner')).toBeHidden()

  await app.close()
})

test('when every Task is settled, a calm empty-open line sits above the DONE drawer', async () => {
  const box = harness()
  boxes.push(box)
  writeFileSync(
    join(box.workspace, 'Only.md'),
    `# DONE Finished\ndeadline:: ${isoDay(0)}\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('.agenda-section')).toHaveCount(0)
  await expect(window.locator('.agenda-empty')).toHaveText('No open Tasks.')
  await expect(window.locator('.agenda-done')).toBeVisible()
  await expect(window.locator('.agenda-done-count')).toHaveText('1')
  await expect(window.locator('.agenda-done-list')).toBeHidden()

  await expandDone(window)
  await expect(window.locator('.agenda-done-row').filter({ hasText: 'Finished' })).toBeVisible()

  await app.close()
})

test('reopening a DONE Task dated beyond 7 days explains why it left the active Agenda', async () => {
  const box = harness()
  boxes.push(box)
  writeFileSync(
    join(box.workspace, 'Future.md'),
    `# DONE Distant milestone\ndeadline:: ${isoDay(20)}\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expandDone(window)
  await window
    .locator('.agenda-done-row')
    .filter({ hasText: 'Distant milestone' })
    .locator('.state-badge[data-state="DONE"]')
    .click()

  await expect
    .poll(() => readFileSync(join(box.workspace, 'Future.md'), 'utf8'))
    .toContain('# TODO Distant milestone')
  await expect(window.locator('#reveal')).toContainText(/due beyond the next 7 days/i)

  await app.close()
})
