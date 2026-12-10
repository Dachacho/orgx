import { expect, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatCalendarDayLabel, parseDeadlineInput } from '../../src/renderer/src/dates'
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

function todayText(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

async function openCapture(window: Page): Promise<void> {
  // A previous capture whose write is still settling owns the shell; wait for
  // it to close so this press opens a fresh one instead of feeding the old one.
  await expect(window.locator('.overlay')).toHaveCount(0)
  await window.keyboard.press(`${mod}+n`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Quick capture')
  await expect(window.locator('.overlay-input')).toBeFocused()
}

function stateBadge(window: Page) {
  return window.locator('.overlay-badge[data-kind="state"]')
}

function dateBadge(window: Page) {
  return window.locator('.overlay-badge[data-kind="date"]')
}

async function openAgenda(window: Page): Promise<void> {
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
}

function openTab(window: Page) {
  return window.locator('.agenda-tab[data-tab="open"]')
}

function doneTab(window: Page) {
  return window.locator('.agenda-tab[data-tab="done"]')
}

function closedLine(window: Page) {
  return window.locator('#editor .cm-line').filter({ hasText: /^closed::/ })
}

test('⌘N gives dated text a live TODO badge, the date badge, and a deadline property', async ({ box }) => {
  const { app, window } = await open(box)

  const iso = parseDeadlineInput('tomorrow')
  if (iso === null) throw new Error('the test date should parse')
  const label = formatCalendarDayLabel(iso)
  if (label === null) throw new Error('the test date label should format')

  await openCapture(window)
  await window.locator('.overlay-input').fill('pay rent tomorrow')

  await expect(stateBadge(window)).toBeVisible()
  await expect(stateBadge(window)).toHaveText('TODO')
  await expect(dateBadge(window)).toBeVisible()
  await expect(dateBadge(window)).toHaveText(label)

  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toBe(
    `# TODO pay rent\ndeadline:: ${iso}\n`
  )

  await app.close()
})

test('⌘N keeps explicit DONE, makes explicit TODO an undated Task, and leaves plain text a Node', async ({ box }) => {
  const { app, window } = await open(box)

  const iso = parseDeadlineInput('tomorrow')
  if (iso === null) throw new Error('the test date should parse')
  const label = formatCalendarDayLabel(iso)
  if (label === null) throw new Error('the test date label should format')

  // Explicit DONE survives a parsed date.
  await openCapture(window)
  await window.locator('.overlay-input').fill('DONE pay rent tomorrow')
  await expect(stateBadge(window)).toHaveText('DONE')
  await expect(dateBadge(window)).toHaveText(label)
  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toContain(
    `# DONE pay rent\ndeadline:: ${iso}\n`
  )

  // Explicit TODO without a date is an undated Task; only the State badge shows.
  await openCapture(window)
  await window.locator('.overlay-input').fill('TODO buy milk')
  await expect(stateBadge(window)).toHaveText('TODO')
  await expect(dateBadge(window)).toBeHidden()
  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toContain('# TODO buy milk\n')

  // Plain text without a date stays a plain Node, with no badges at all.
  await openCapture(window)
  await window.locator('.overlay-input').fill('book idea about outlines')
  await expect(stateBadge(window)).toBeHidden()
  await expect(dateBadge(window)).toBeHidden()
  await window.keyboard.press('Enter')
  await expect.poll(() => todayText(box), FAST_POLL).toContain('# book idea about outlines\n')

  // The explicit undated Task reaches UNDATED; the plain Node does not.
  await openAgenda(window)
  const undated = window.locator('.agenda-section[data-section="undated"]')
  await expect(undated).toContainText('buy milk')
  await expect(window.locator('.agenda-row').filter({ hasText: 'book idea' })).toHaveCount(0)

  // The explicit DONE capture waits in the Done tab.
  await expect(doneTab(window)).toHaveText('Done 1')
  await doneTab(window).click()
  await expect(
    window.locator('.agenda-done-row').filter({ hasText: 'pay rent' })
  ).toBeVisible()

  await app.close()
})

test('a closed DONE Task collapses into a Closed chip, reveals raw on entry, and reopens as one undo step', async ({ box }) => {
  const closedIso = isoDay(0)
  const closedLabel = formatCalendarDayLabel(closedIso)
  const deadlineIso = isoDay(10)
  const source =
    `# DONE Renew lease\ndeadline:: ${deadlineIso}\nclosed:: ${closedIso}\nbody\n`
  writeFileSync(todayFile(box.workspace), source, 'utf8')

  const { app, window } = await open(box)

  // Off-caret, both property lines collapse and the chip sits after the deadline.
  await expect(window.locator('#editor .closed-chip')).toHaveText(`Closed ${closedLabel}`)
  await expect(window.locator('#editor .deadline-chip')).toBeVisible()
  await expect(closedLine(window)).toHaveCount(0)
  expect(await editorText(window)).not.toContain('closed::')

  // Entering the raw line (the chip puts the caret inside it) reveals it and
  // removes the chip.
  await window.locator('#editor .closed-chip').click()
  await expect(closedLine(window)).toBeVisible()
  await expect(closedLine(window)).toContainText(`closed:: ${closedIso}`)
  await expect(window.locator('#editor .closed-chip')).toHaveCount(0)

  // Clicking the DONE badge reopens to TODO and drops closed:: in one step.
  await window.locator('#editor .state-badge[data-state="DONE"]').click()
  const reopened = `# TODO Renew lease\ndeadline:: ${deadlineIso}\nbody\n`
  await expect.poll(() => todayText(box), FAST_POLL).toBe(reopened)

  // One undo restores both the keyword and the closed property.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => todayText(box), FAST_POLL).toBe(source)

  await app.close()
})

test('a closed DONE Task is settled and hidden from Agenda, while unclosed DONE Tasks wait in Done', async ({ box }) => {
  writeFileSync(
    join(box.workspace, 'Work.md'),
    [
      '# DONE Settled',
      `closed:: ${isoDay(-1)}`,
      '',
      '# DONE Waiting',
      '',
      '# TODO Open',
      ''
    ].join('\n'),
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('.agenda-row').filter({ hasText: 'Settled' })).toHaveCount(0)
  await expect(window.locator('.agenda-row').filter({ hasText: 'Open' })).toBeVisible()
  await expect(doneTab(window)).toHaveText('Done 1')

  await doneTab(window).click()
  await expect(window.locator('.agenda-done-row').filter({ hasText: 'Waiting' })).toBeVisible()
  await expect(window.locator('.agenda-done-row').filter({ hasText: 'Settled' })).toHaveCount(0)

  await app.close()
})

test('when every Task is explicitly closed, Open says nothing is open and Done is empty', async ({ box }) => {
  writeFileSync(
    join(box.workspace, 'Settled.md'),
    `# DONE Settled\nclosed:: ${isoDay(-1)}\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('.agenda-empty')).toHaveText(
    new RegExp(`^No open Tasks\\. Capture one with (⌘N|Ctrl\\+N)\\.$`)
  )
  await expect(doneTab(window)).toHaveText('Done 0')

  await doneTab(window).click()
  await expect(window.locator('.agenda-empty')).toHaveText(
    'No finished Tasks waiting to be closed.'
  )

  await app.close()
})

test('LATER keeps long-dated open Tasks visible, nearest first, between NEXT 7 DAYS and UNDATED', async ({ box }) => {
  writeFileSync(
    join(box.workspace, 'Work.md'),
    [
      '# TODO Soon',
      `deadline:: ${isoDay(2)}`,
      '',
      '# TODO Far',
      `deadline:: ${isoDay(20)}`,
      '',
      '# TODO Far later',
      `deadline:: ${isoDay(40)}`,
      '',
      '# TODO Undated',
      ''
    ].join('\n'),
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  const labels = await window.locator('.agenda-section-header').allTextContents()
  expect(labels).toEqual(['NEXT 7 DAYS', 'LATER', 'UNDATED'])

  const later = window.locator('.agenda-section[data-section="later"]')
  const laterTitles = await later.locator('.agenda-heading').allTextContents()
  expect(laterTitles).toEqual(['Far', 'Far later'])

  await app.close()
})

test('Close all handles multiple DONE Tasks in one Document, and DONE rows never show overdue', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  const today = isoDay(0)
  writeFileSync(
    workPath,
    [
      '# DONE First finished',
      `deadline:: ${isoDay(-3)}`,
      'first body',
      '',
      '# DONE Second finished',
      `deadline:: ${isoDay(-1)}`,
      'second body',
      ''
    ].join('\n'),
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('#agenda-close-all')).toBeHidden()
  await expect(window.locator('#reveal')).toHaveAttribute('data-reveal-context', 'agenda')
  await expect(window.locator('#reveal')).toContainText('Tabs')
  await expect(window.locator('#reveal')).toContainText('Back')

  await window.keyboard.press('ArrowRight')
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  await expect(window.locator('#reveal')).toHaveAttribute('data-reveal-context', 'agenda-done')
  await expect(window.locator('#reveal')).toContainText('Close')
  await expect(window.locator('#agenda-close-all')).toBeVisible()

  // Past deadlines on finished Tasks must never wear red overdue badges.
  await expect(window.locator('.agenda-done-row')).toHaveCount(2)
  await expect(window.locator('.agenda-done-row .agenda-overdue')).toHaveCount(0)

  await window.locator('#agenda-close-all').click()
  await expect(doneTab(window)).toHaveText('Done 0')
  await expect(window.locator('#agenda-close-all')).toBeHidden()
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toBe(
    [
      '# DONE First finished',
      `deadline:: ${isoDay(-3)}`,
      `closed:: ${today}`,
      'first body',
      '',
      '# DONE Second finished',
      `deadline:: ${isoDay(-1)}`,
      `closed:: ${today}`,
      'second body',
      ''
    ].join('\n')
  )

  await app.close()
})

test('closing via keyboard C on the currently open Document preserves undo history and updates the live editor', async ({ box }) => {
  const today = isoDay(0)
  const closedLabel = formatCalendarDayLabel(today)
  if (closedLabel === null) throw new Error('today label should format')
  writeFileSync(todayFile(box.workspace), '# DONE Ship patch\n\nnotes\n', 'utf8')

  const { app, window } = await open(box)

  // Make an edit in the open Document so undo history is non-empty.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('DRAFT_LINE')
  await expect.poll(() => todayText(box), FAST_POLL).toContain('DRAFT_LINE')

  await openAgenda(window)
  await window.keyboard.press('ArrowRight')
  await expect(window.locator('.agenda-done-row').filter({ hasText: 'Ship patch' })).toBeVisible()

  // Close the active Done row with the keyboard shortcut C.
  await window.keyboard.press('c')
  await expect(doneTab(window)).toHaveText('Done 0')
  await expect.poll(() => todayText(box), FAST_POLL).toContain(`closed:: ${today}`)

  // Esc returns to the open Document with the Closed chip, no conflict banner,
  // and the prior typed edit still undoable with ⌘Z.
  await window.keyboard.press('Escape')
  await expect(window.locator('#banner')).toBeHidden()
  await expect(window.locator('#editor .closed-chip')).toHaveText(`Closed ${closedLabel}`)

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(async () => (await editorText(window)).includes('DRAFT_LINE')).toBe(false)

  await app.close()
})

test('keyboard Enter on the Done tab jumps to the selected Task, and stray closed:: on TODO stays raw', async ({ box }) => {
  const closedIso = isoDay(0)
  writeFileSync(
    todayFile(box.workspace),
    `# TODO Still open\nclosed:: ${closedIso}\n\n# DONE Jump target\n`,
    'utf8'
  )

  const { app, window } = await open(box)

  // A stray closed:: on a TODO heading stays raw (no misleading Closed chip).
  await expect(window.locator('#editor .closed-chip')).toHaveCount(0)
  await expect(closedLine(window)).toBeVisible()

  await openAgenda(window)
  await window.keyboard.press('ArrowRight')
  await expect(window.locator('.agenda-done-row.agenda-row-selected')).toContainText('Jump target')

  await window.keyboard.press('Enter')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#editor')).toContainText('Jump target')

  await app.close()
})
