import { expect, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatCalendarDayLabel, parseDeadlineInput } from '../../src/renderer/src/dates'
import { test, FAST_POLL, isoDay, open, todayFile } from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

async function openAgenda(window: Page): Promise<void> {
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-title')).toHaveText('Agenda')
}

function openTab(window: Page) {
  return window.locator('.agenda-tab[data-tab="open"]')
}

function doneTab(window: Page) {
  return window.locator('.agenda-tab[data-tab="done"]')
}

function dateInput(window: Page) {
  return window.locator('.agenda-deadline-input')
}

function row(window: Page, title: string) {
  return window.locator('.agenda-row').filter({ hasText: title })
}

function selectedHeading(window: Page): Promise<string> {
  return window.locator('.agenda-row-selected .agenda-heading').innerText()
}

test('D on an OVERDUE row opens the inline input and next friday re-buckets the Task', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(
    workPath,
    `# TODO Overdue chore\ndeadline:: ${isoDay(-3)}\n\n# TODO Undated chore\n`,
    'utf8'
  )
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(row(window, 'Overdue chore')).toHaveClass(/agenda-row-selected/)
  await expect(window.locator('.agenda-section[data-section="overdue"]')).toContainText(
    'Overdue chore'
  )

  await window.keyboard.press('d')
  const input = dateInput(window)
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue(isoDay(-3))
  await expect(input).toHaveAttribute('placeholder', 'dec 1, tomorrow, next friday')

  const nextFriday = parseDeadlineInput('next friday')
  if (nextFriday === null) throw new Error('next friday should parse')

  await input.fill('next friday')
  await input.press('Enter')

  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain(
    `deadline:: ${nextFriday}`
  )
  await expect(dateInput(window)).toHaveCount(0)
  await expect(window.locator('.agenda-section[data-section="overdue"]')).toHaveCount(0)
  await expect(window.locator('.agenda-section[data-section="next7"]')).toContainText(
    'Overdue chore'
  )
  // The keyboard selection stays in the Agenda, on the row that moved.
  await expect(window.locator('#agenda-view')).toBeVisible()
  expect(await selectedHeading(window)).toBe('Overdue chore')

  await app.close()
})

test('clicking the blank deadline slot on an UNDATED row opens the input and tomorrow schedules it', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(workPath, '# TODO Undated chore\n', 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await row(window, 'Undated chore').locator('.agenda-deadline').click()

  const input = dateInput(window)
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')

  const tomorrow = parseDeadlineInput('tomorrow')
  if (tomorrow === null) throw new Error('tomorrow should parse')

  await input.fill('tomorrow')
  await input.press('Enter')

  await expect
    .poll(() => readFileSync(workPath, 'utf8'), FAST_POLL)
    .toBe(`# TODO Undated chore\ndeadline:: ${tomorrow}\n`)
  await expect(window.locator('.agenda-section[data-section="next7"]')).toContainText(
    'Undated chore'
  )
  await expect(window.locator('.agenda-section[data-section="undated"]')).toHaveCount(0)

  await app.close()
})

test('D with an empty ↵ clears deadline:: and moves the Task to UNDATED', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(workPath, `# TODO Dated chore\ndeadline:: ${isoDay(3)}\n`, 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await window.keyboard.press('d')
  const input = dateInput(window)
  await expect(input).toHaveValue(isoDay(3))

  await input.fill('')
  await input.press('Enter')

  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toBe('# TODO Dated chore\n')
  await expect(window.locator('.agenda-section[data-section="undated"]')).toContainText(
    'Dated chore'
  )
  await expect(window.locator('.agenda-section[data-section="next7"]')).toHaveCount(0)

  await app.close()
})

test('fixing a NEEDS FIX row with D heals the raw value and promotes it to TODO', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(workPath, '# Broken chore\ndeadline:: someday\n', 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(window.locator('.agenda-section[data-section="needsFix"]')).toContainText('someday')

  await window.keyboard.press('d')
  const input = dateInput(window)
  await expect(input).toHaveValue('someday')

  const tomorrow = parseDeadlineInput('tomorrow')
  if (tomorrow === null) throw new Error('tomorrow should parse')

  await input.fill('tomorrow')
  await input.press('Enter')

  await expect
    .poll(() => readFileSync(workPath, 'utf8'), FAST_POLL)
    .toBe(`# TODO Broken chore\ndeadline:: ${tomorrow}\n`)
  await expect(window.locator('.agenda-section[data-section="needsFix"]')).toHaveCount(0)
  await expect(window.locator('.agenda-section[data-section="next7"]')).toContainText(
    'Broken chore'
  )

  await app.close()
})

test('D then Esc cancels the input, keeps Agenda open, and leaves the same row selected', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  const source = '# TODO First task\n\n# TODO Second task\n'
  writeFileSync(workPath, source, 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await window.keyboard.press('ArrowDown')
  expect(await selectedHeading(window)).toBe('Second task')

  await window.keyboard.press('d')
  await expect(dateInput(window)).toBeFocused()

  await window.keyboard.press('Escape')

  await expect(dateInput(window)).toHaveCount(0)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('#agenda-view')).toBeFocused()
  expect(await selectedHeading(window)).toBe('Second task')
  expect(readFileSync(workPath, 'utf8')).toBe(source)

  await app.close()
})

test('an unparseable date refuses cleanly, flashes the Reveal line, and keeps the input open', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(workPath, '# TODO Careful chore\n', 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await window.keyboard.press('d')
  const input = dateInput(window)

  await input.fill('notadate')
  await input.press('Enter')

  await expect(window.locator('#reveal')).toContainText('That date could not be read')
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(readFileSync(workPath, 'utf8')).toBe('# TODO Careful chore\n')

  // The same input heals on the next valid attempt.
  const tomorrow = parseDeadlineInput('tomorrow')
  if (tomorrow === null) throw new Error('tomorrow should parse')
  await input.fill('tomorrow')
  await input.press('Enter')

  await expect
    .poll(() => readFileSync(workPath, 'utf8'), FAST_POLL)
    .toBe(`# TODO Careful chore\ndeadline:: ${tomorrow}\n`)
  await expect(window.locator('#reveal')).not.toContainText('That date could not be read')

  await app.close()
})

test('rescheduling a Task in the loaded Document behind Agenda writes once with no conflict banner', async ({ box }) => {
  const todayPath = todayFile(box.workspace)
  writeFileSync(todayPath, '# TODO Ship patch\nnotes\n', 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await window.keyboard.press('d')
  const input = dateInput(window)

  const tomorrow = parseDeadlineInput('tomorrow')
  if (tomorrow === null) throw new Error('tomorrow should parse')
  const label = formatCalendarDayLabel(tomorrow)
  if (label === null) throw new Error('tomorrow should label')

  await input.fill('tomorrow')
  await input.press('Enter')
  await expect.poll(() => readFileSync(todayPath, 'utf8'), FAST_POLL).toBe(
    `# TODO Ship patch\ndeadline:: ${tomorrow}\nnotes\n`
  )

  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeHidden()
  await expect(window.locator('#banner')).toBeHidden()
  await expect(window.locator('#editor .deadline-chip')).toHaveText(label)
  await expect(window.locator('#reveal .reveal-save[data-state="error"]')).toHaveCount(0)

  await app.close()
})

test('D does nothing on the Done tab', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  const source = `# DONE Finished chore\ndeadline:: ${isoDay(-1)}\n`
  writeFileSync(workPath, source, 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await window.keyboard.press('ArrowRight')
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  await expect(window.locator('.agenda-done-row')).toHaveCount(1)

  await window.keyboard.press('d')

  await expect(dateInput(window)).toHaveCount(0)
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  expect(readFileSync(workPath, 'utf8')).toBe(source)

  await openTab(window).click()
  await expect(openTab(window)).toHaveAttribute('aria-selected', 'true')

  await app.close()
})

test('Cmd+D reschedules and Cmd+Enter toggles Task state inside Agenda', async ({ box }) => {
  const workPath = join(box.workspace, 'Work.md')
  writeFileSync(workPath, `# TODO Ship agenda keys\ndeadline:: ${isoDay(-2)}\n`, 'utf8')
  const { app, window } = await open(box)

  await openAgenda(window)
  await expect(row(window, 'Ship agenda keys')).toHaveClass(/agenda-row-selected/)

  await window.keyboard.press(`${mod}+d`)
  const input = dateInput(window)
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()

  const tomorrow = isoDay(1)
  await input.fill('tomorrow')
  await input.press('Enter')

  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain(
    `deadline:: ${tomorrow}`
  )
  await expect(dateInput(window)).toHaveCount(0)

  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain(
    '# DONE Ship agenda keys'
  )
  await expect(doneTab(window)).toHaveText('Done 1')

  await window.keyboard.press('ArrowRight')
  await expect(doneTab(window)).toHaveAttribute('aria-selected', 'true')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => readFileSync(workPath, 'utf8'), FAST_POLL).toContain(
    '# TODO Ship agenda keys'
  )

  await app.close()
})
