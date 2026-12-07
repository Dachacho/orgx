import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { parseDeadlineInput } from '../../src/renderer/src/dates'
import {
  cleanupBoxes,
  editorText,
  harness,
  open,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function line(window: Page, text: string): Locator {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}$`) })
}

function file(box: Harness): string {
  return readFileSync(todayFile(box.workspace), 'utf8')
}

async function start(box: Harness, source: string): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  const opened = await open(box)
  await typeInEditor(opened.window, source)
  await expect.poll(() => file(box)).toBe(source)
  return opened
}

function deadlineInput(window: Page): Locator {
  return window.locator('#editor .deadline-input-field')
}

async function openDeadline(window: Page): Promise<Locator> {
  await window.keyboard.press(`${mod}+d`)
  const input = deadlineInput(window)
  await expect(input).toBeVisible()
  return input
}

test('Ctrl/Cmd+Enter cycles none → TODO → DONE → none without moving the caret', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Renew the domain\nbody\n'

  const { app, window } = await start(box, source)

  await line(window, '## Renew the domain').click()
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box)).toBe('## TODO Renew the domain\nbody\n')

  // The caret still sits at the end of the title, so typed text lands there.
  await window.keyboard.type('!')
  await expect.poll(() => file(box)).toBe('## TODO Renew the domain!\nbody\n')

  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box)).toBe('## DONE Renew the domain!\nbody\n')

  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box)).toBe('## Renew the domain!\nbody\n')

  await app.close()
})

test('a State cycle is one undo step', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Renew\nbody\n'

  const { app, window } = await start(box, source)

  await line(window, '## Renew').click()
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box)).toBe('## TODO Renew\nbody\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box)).toBe(source)

  await window.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => file(box)).toBe('## TODO Renew\nbody\n')

  await app.close()
})

test('clicking the State badge cycles it, including from none, as one undo step', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## TODO Renew\nbody\n'

  const { app, window } = await start(box, source)

  await window.locator('#editor .state-badge[data-state="TODO"]').click()
  await expect.poll(() => file(box)).toBe('## DONE Renew\nbody\n')

  await window.locator('#editor .state-badge[data-state="DONE"]').click()
  await expect.poll(() => file(box)).toBe('## Renew\nbody\n')

  await window.locator('#editor .state-badge[data-state="none"]').click()
  await expect.poll(() => file(box)).toBe('## TODO Renew\nbody\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box)).toBe('## Renew\nbody\n')

  await app.close()
})

test('Ctrl/Cmd+D sets, edits and clears a deadline in place', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Task\nbody\n'

  const { app, window } = await start(box, source)

  await line(window, '## Task').click()
  await window.keyboard.press('End')

  const input = await openDeadline(window)
  await input.fill('dec 1')
  await input.press('Enter')

  const first = parseDeadlineInput('dec 1')
  if (first === null) throw new Error('the test date should parse')
  await expect.poll(() => file(box)).toBe(`## Task\ndeadline:: ${first}\nbody\n`)

  // One undo removes the whole line again.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box)).toBe(source)
  await window.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => file(box)).toBe(`## Task\ndeadline:: ${first}\nbody\n`)

  await line(window, '## Task').click()
  const edit = await openDeadline(window)
  await edit.fill('tomorrow')
  await edit.press('Enter')

  const second = parseDeadlineInput('tomorrow')
  if (second === null) throw new Error('the test date should parse')
  await expect.poll(() => file(box)).toBe(`## Task\ndeadline:: ${second}\nbody\n`)

  await line(window, '## Task').click()
  const clear = await openDeadline(window)
  await clear.fill('')
  await clear.press('Enter')
  await expect.poll(() => file(box)).toBe(source)

  await app.close()
})

test('clicking a deadline chip opens the inline input and edits the date', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Task\ndeadline:: 2026-12-01\nbody\n'

  const { app, window } = await start(box, source)

  const today = new Date()
  const overdue =
    new Date(2026, 11, 1) < new Date(today.getFullYear(), today.getMonth(), today.getDate())

  const chip = window.locator('#editor .deadline-chip')
  await expect(chip).toHaveAttribute('data-overdue', overdue ? 'true' : 'false')
  await chip.click()

  const input = deadlineInput(window)
  await expect(input).toBeVisible()
  await expect(input).toHaveValue('2026-12-01')

  await input.fill('next friday')
  await input.press('Enter')

  const expected = parseDeadlineInput('next friday')
  if (expected === null) throw new Error('the test date should parse')
  await expect.poll(() => file(box)).toBe(`## Task\ndeadline:: ${expected}\nbody\n`)

  await app.close()
})

test('invalid date input writes nothing and reports on the Reveal line', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Task\nbody\n'

  const { app, window } = await start(box, source)

  await line(window, '## Task').click()
  const input = await openDeadline(window)
  await input.fill('someday soon')
  await input.press('Enter')

  await expect(window.locator('#reveal')).toContainText(/could not be read/i)
  expect(file(box)).toBe(source)
  await expect(input).toBeVisible()
  await expect(input).toHaveAttribute('aria-invalid', 'true')

  await input.press('Escape')
  await expect(deadlineInput(window)).toHaveCount(0)
  expect(file(box)).toBe(source)

  await app.close()
})

test('DONE keeps the deadline and an unparseable deadline stays verbatim', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## TODO Renew\ndeadline:: someday\nbody\n'

  const { app, window } = await start(box, source)

  await line(window, '## TODO Renew').click()
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box)).toBe('## DONE Renew\ndeadline:: someday\nbody\n')

  // Off the deadline line the raw value still has a chip; it is readable, not
  // silently deleted and not mistaken for an overdue date.
  const chip = window.locator('#editor .deadline-chip')
  await expect(chip).toHaveText('someday')
  await expect(chip).toHaveAttribute('data-parseable', 'false')
  await expect(chip).toHaveAttribute('data-overdue', 'false')
  expect(await editorText(window)).toContain('someday')

  await app.close()
})

test('a deadline lands under the caret Node, ahead of body text, and is one undo step', async () => {
  const box = harness()
  boxes.push(box)
  const source = '## Parent\n### Child\nchild body\n'

  const { app, window } = await start(box, source)

  await line(window, '### Child').click()
  await window.keyboard.press('End')
  const input = await openDeadline(window)
  await input.fill('2026-12-01')
  await input.press('Enter')

  await expect
    .poll(() => file(box))
    .toBe('## Parent\n### Child\ndeadline:: 2026-12-01\nchild body\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box)).toBe(source)

  await app.close()
})
