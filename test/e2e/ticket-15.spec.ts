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

function file(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

async function openCapture(window: Page): Promise<void> {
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

  await openCapture(window)
  await window.locator('.overlay-input').fill('pay rent tomorrow')

  await expect(stateBadge(window)).toBeVisible()
  await expect(stateBadge(window)).toHaveText('TODO')
  await expect(dateBadge(window)).toBeVisible()
  await expect(dateBadge(window)).toHaveText(label ?? '')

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

  // Explicit DONE survives a parsed date.
  await openCapture(window)
  await window.locator('.overlay-input').fill('DONE pay rent tomorrow')
  await expect(stateBadge(window)).toHaveText('DONE')
  await expect(dateBadge(window)).toHaveText(formatCalendarDayLabel(iso) ?? '')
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
  await expect.poll(() => file(box), FAST_POLL).toBe(reopened)

  // One undo restores both the keyword and the closed property.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)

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
