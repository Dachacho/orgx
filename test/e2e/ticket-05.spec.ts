import { expect, type Locator, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { parseDeadlineInput } from '../../src/renderer/src/dates'
import {
  test,
  editorText,
  FAST_POLL,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

/**
 * The rendered line that starts with `text`. A deadline chip appends its label
 * to the heading line, so an anchored prefix match is what stays stable.
 */
function heading(window: Page, text: string): Locator {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}`) })
}

async function clickHeading(window: Page, text: string): Promise<void> {
  // Clicking near the hash rail avoids the chip that may sit at the line's end.
  await heading(window, text).click({ position: { x: 4, y: 8 } })
}

/**
 * Put the caret after the last character of a heading. `End` from a freshly
 * opened document treats the collapsed `deadline::` line as one atomic range
 * and steps past it, so walk the characters instead.
 */
async function caretToHeadingEnd(window: Page, text: string): Promise<void> {
  await clickHeading(window, text)
  for (let index = 0; index < text.length; index += 1) {
    await window.keyboard.press('ArrowRight')
  }
}

function rawDeadlineLine(window: Page): Locator {
  return window.locator('#editor .cm-line').filter({ hasText: /^deadline::/ })
}

function file(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

async function start(box: Harness, source: string): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  return open(box)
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

test('Ctrl/Cmd+Enter toggles none → TODO → DONE → TODO without moving the caret', async ({ box }) => {
  const source = '## Renew the domain\nbody\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '## Renew the domain')
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#editor')).toContainText('TODO Renew the domain')

  // The caret still sits at the end of the title, so typed text lands there.
  await window.keyboard.type('!')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Renew the domain!\nbody\n')

  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#editor')).toContainText('DONE Renew the domain!')

  // DONE never drops back to a stateless heading; it reopens as TODO.
  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#editor')).toContainText('TODO Renew the domain!')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Renew the domain!\nbody\n')

  await app.close()
})

test('a State toggle is one undo step', async ({ box }) => {
  const source = '## Renew\nbody\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '## Renew')
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#editor')).toContainText('TODO Renew')

  await window.keyboard.press(`${mod}+z`)
  await expect(window.locator('#editor')).not.toContainText('TODO Renew')

  await window.keyboard.press(`${mod}+Shift+z`)
  await expect(window.locator('#editor')).toContainText('TODO Renew')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Renew\nbody\n')

  await app.close()
})

test('clicking the State badge toggles TODO ↔ DONE cleanly as one undo step', async ({ box }) => {
  const source = '## TODO Renew\nbody\n'

  const { app, window } = await start(box, source)

  await window.locator('#editor .state-badge[data-state="TODO"]').click()
  await expect.poll(() => file(box), FAST_POLL).toBe('## DONE Renew\nbody\n')

  await window.locator('#editor .state-badge[data-state="DONE"]').click()
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Renew\nbody\n')
  await expect(window.locator('#editor .state-badge[data-state="TODO"]')).toBeVisible()

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe('## DONE Renew\nbody\n')

  await app.close()
})

test('a DONE heading is muted with a subtle strikethrough on the title only', async ({ box }) => {
  const source = '## DONE Renew\ndeadline:: 2026-12-01\nbody\n'

  const { app, window } = await start(box, source)

  const line = window.locator('#editor .cm-outline-heading.cm-outline-done')
  await expect(line).toBeVisible()
  await expect(window.locator('#editor .state-badge[data-state="DONE"]')).toBeVisible()
  await expect(window.locator('#editor .deadline-chip')).toBeVisible()

  const styles = await line.evaluate((element) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--ink-muted)'
    document.body.append(probe)
    const muted = getComputedStyle(probe).color
    probe.remove()

    const decoration = (selector: string): string | null => {
      const node = element.querySelector(selector)
      return node === null ? null : getComputedStyle(node).textDecorationLine
    }

    return {
      color: getComputedStyle(element).color,
      muted,
      lineDecoration: getComputedStyle(element).textDecorationLine,
      title: decoration('.cm-outline-done-title'),
      hashes: decoration('.cm-outline-hashes'),
      badge: decoration('.state-badge'),
      chip: decoration('.deadline-chip')
    }
  })

  expect(styles.color).toBe(styles.muted)
  // Strike sits strictly on the title span, never on the whole line box.
  expect(styles.lineDecoration).toBe('none')
  expect(styles.title).toContain('line-through')
  expect(styles.hashes).not.toContain('line-through')
  expect(styles.badge).not.toContain('line-through')
  expect(styles.chip).not.toContain('line-through')

  // On the caret line, the raw DONE keyword token also stays un-struck.
  await clickHeading(window, '## DONE Renew')
  const rawTokenDecoration = await line
    .locator('.cm-state-token.cm-state-done')
    .evaluate((el) => getComputedStyle(el).textDecorationLine)
  expect(rawTokenDecoration).not.toContain('line-through')

  await app.close()
})

test('Ctrl/Cmd+D sets, edits and clears a deadline in place (and adds TODO to a plain heading)', async ({ box }) => {
  const source = '## Task\nbody\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '## Task')
  await window.keyboard.press('End')

  const input = await openDeadline(window)
  await input.fill('dec 1')
  await input.press('Enter')

  const first = parseDeadlineInput('dec 1')
  if (first === null) throw new Error('the test date should parse')
  await expect.poll(() => file(box), FAST_POLL).toBe(`## TODO Task\ndeadline:: ${first}\nbody\n`)

  // One undo removes both TODO and the deadline line together.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)
  await window.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(`## TODO Task\ndeadline:: ${first}\nbody\n`)

  await clickHeading(window, '## TODO Task')
  const edit = await openDeadline(window)
  await edit.fill('tomorrow')
  await edit.press('Enter')

  const second = parseDeadlineInput('tomorrow')
  if (second === null) throw new Error('the test date should parse')
  await expect.poll(() => file(box), FAST_POLL).toBe(`## TODO Task\ndeadline:: ${second}\nbody\n`)

  await clickHeading(window, '## TODO Task')
  const clear = await openDeadline(window)
  await clear.fill('')
  await clear.press('Enter')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Task\nbody\n')

  await app.close()
})

test('Ctrl/Cmd+D on an existing stateless deadline adds TODO in the same undo step', async ({ box }) => {
  const source = '## Task\ndeadline:: 2026-12-01\nbody\n'

  const { app, window } = await start(box, source)

  // Pressing Enter without changing the date still promotes the Node to TODO.
  await clickHeading(window, '## Task')
  const unchanged = await openDeadline(window)
  await expect(unchanged).toHaveValue('2026-12-01')
  await unchanged.press('Enter')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Task\ndeadline:: 2026-12-01\nbody\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)

  // Changing the date promotes in the same single undo step too.
  await clickHeading(window, '## Task')
  const edited = await openDeadline(window)
  await edited.fill('2026-12-09')
  await edited.press('Enter')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO Task\ndeadline:: 2026-12-09\nbody\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)

  await app.close()
})

test('clicking a deadline chip opens the inline input and edits the date', async ({ box }) => {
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
  await expect
    .poll(() => file(box), FAST_POLL)
    .toBe(`## TODO Task\ndeadline:: ${expected}\nbody\n`)

  await app.close()
})

test('invalid date input writes nothing and reports on the Reveal line', async ({ box }) => {
  const source = '## Task\nbody\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '## Task')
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

test('an unparseable deadline stays raw, never a chip, and byte-identical', async ({ box }) => {
  const source = '## TODO Renew\ndeadline:: someday\nbody\n'

  const { app, window } = await start(box, source)

  // The raw value is still its own visible line, never collapsed into a pill.
  await expect(rawDeadlineLine(window)).toBeVisible()
  await expect(rawDeadlineLine(window)).toContainText('deadline:: someday')
  await expect(window.locator('#editor .deadline-chip')).toHaveCount(0)

  const invalid = window.locator('#editor .cm-deadline-invalid')
  await expect(invalid).toHaveAttribute('data-parseable', 'false')
  await expect(invalid).toContainText('someday')
  expect(await editorText(window)).toContain('deadline:: someday')
  expect(file(box)).toBe(source)

  await clickHeading(window, '## TODO Renew')
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box), FAST_POLL).toBe('## DONE Renew\ndeadline:: someday\nbody\n')

  // A State toggle leaves the unreadable deadline exactly as written.
  await expect(window.locator('#editor .deadline-chip')).toHaveCount(0)
  await expect(rawDeadlineLine(window)).toBeVisible()
  await expect(window.locator('#editor .cm-deadline-invalid')).toHaveAttribute(
    'data-parseable',
    'false'
  )

  // ⌘D still opens the input prefilled with the raw value, so it can be fixed.
  const input = await openDeadline(window)
  await expect(input).toHaveValue('someday')
  await input.press('Escape')
  await expect(deadlineInput(window)).toHaveCount(0)
  expect(file(box)).toBe('## DONE Renew\ndeadline:: someday\nbody\n')

  await app.close()
})

test('a parseable deadline chip sits on the heading line and hides the raw line', async ({ box }) => {
  const source = '## Task\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody\n'

  const { app, window } = await start(box, source)

  const chip = window.locator('#editor .deadline-chip')
  await expect(chip).toBeVisible()
  await expect(chip).toHaveAttribute('data-parseable', 'true')

  // The chip is rendered inside the same .cm-line as the heading title.
  const headingWithChip = window
    .locator('#editor .cm-line')
    .filter({ has: window.locator('.deadline-chip') })
  await expect(headingWithChip).toHaveCount(1)
  await expect(headingWithChip).toContainText('## Task')

  // Only the deadline line is collapsed; the sibling property keeps its own line.
  await expect(rawDeadlineLine(window)).toHaveCount(0)
  await expect(window.locator('#editor .cm-line').filter({ hasText: /^id:: 7f3c1e2a$/ })).toBeVisible()
  expect(await editorText(window)).not.toContain('deadline::')
  expect(file(box)).toBe(source)

  // Clicking the chip opens the input at the heading while the raw line stays hidden.
  await chip.click()
  const input = deadlineInput(window)
  await expect(input).toBeVisible()
  await expect(input).toHaveValue('2026-12-01')
  await expect(rawDeadlineLine(window)).toHaveCount(0)

  await input.press('Escape')
  await expect(deadlineInput(window)).toHaveCount(0)
  expect(file(box)).toBe(source)

  await app.close()
})

test('Enter at the end of a heading starts the body below the deadline line', async ({ box }) => {
  const source = '## Buy milk\ndeadline:: 2026-12-08\nmilk\n'

  const { app, window } = await start(box, source)

  await caretToHeadingEnd(window, '## Buy milk')
  await window.keyboard.press('Enter')

  // The break lands after the property block, so deadline:: stays attached.
  const entered = '## Buy milk\ndeadline:: 2026-12-08\n\nmilk\n'
  await expect.poll(() => file(box), FAST_POLL).toBe(entered)

  // The caret is on the new body line, ready to type above the existing body.
  const typed = '## Buy milk\ndeadline:: 2026-12-08\n1 litre\nmilk\n'
  await window.keyboard.type('1 litre')
  await expect.poll(() => file(box), FAST_POLL).toBe(typed)

  // Each undo takes back exactly one step, and each redo puts it back.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(entered)
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)
  await window.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(entered)
  await window.keyboard.press(`${mod}+Shift+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(typed)

  await app.close()
})

test('a folded Node keeps its deadline chip on the heading line', async ({ box }) => {
  const source = '## Task\ndeadline:: 2026-12-01\nbody line\n'

  const { app, window } = await start(box, source)

  const chip = window.locator('#editor .deadline-chip')
  await expect(chip).toBeVisible()

  // Folding collapses the property and body lines; the chip stays on the heading.
  await clickHeading(window, '## Task')
  await window.keyboard.press('Alt+ArrowLeft')
  await expect(window.locator('#editor .cm-foldPlaceholder')).toBeVisible()
  await expect(chip).toBeVisible()
  await expect(heading(window, '## Task')).toContainText('Dec')

  // Unfolding returns to the collapsed-raw-line view, with the buffer untouched.
  await window.keyboard.press('Alt+ArrowRight')
  await expect(chip).toBeVisible()
  await expect(rawDeadlineLine(window)).toHaveCount(0)
  expect(file(box)).toBe(source)

  await app.close()
})

test('a deadline lands under the caret Node, ahead of body text, and is one undo step', async ({ box }) => {
  const source = '## Parent\n### Child\nchild body\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '### Child')
  await window.keyboard.press('End')
  const input = await openDeadline(window)
  await input.fill('2026-12-01')
  await input.press('Enter')

  await expect
    .poll(() => file(box), FAST_POLL)
    .toBe('## Parent\n### TODO Child\ndeadline:: 2026-12-01\nchild body\n')

  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box), FAST_POLL).toBe(source)

  await app.close()
})

test('Backspace from the new body line returns to the heading without revealing raw deadline::', async ({ box }) => {
  const source = '## TODO buy milk\ndeadline:: 2026-12-08\n'

  const { app, window } = await start(box, source)

  await clickHeading(window, '## TODO buy milk')
  await window.keyboard.press('End')
  await window.keyboard.press('Enter')
  await window.keyboard.press('Backspace')

  // The raw deadline:: line stays tucked away and the chip stays on the heading.
  await expect(window.locator('#editor .deadline-chip')).toBeVisible()
  await expect(window.locator('#editor .cm-line', { hasText: 'deadline::' })).toHaveCount(0)

  // Typing now appends to the heading title, never to the deadline line.
  await window.keyboard.type('!')
  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO buy milk!\ndeadline:: 2026-12-08\n')

  await app.close()
})

test('clicking inside the inline deadline input and moving with arrow keys edits cleanly without losing focus', async ({ box }) => {
  const source = '## TODO buy milk\ndeadline:: 2026-12-08\n'
  const { app, window } = await start(box, source)

  await window.locator('#editor .deadline-chip').click()
  const input = window.locator('#editor .deadline-input-field')
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()

  // Type a date, click inside the field, move left with arrows and edit mid-string.
  await input.fill('2026-12-09')
  await input.click()
  await expect(input).toBeFocused()
  await window.keyboard.press('ArrowLeft')
  await window.keyboard.press('Backspace')
  await window.keyboard.type('1')
  await window.keyboard.press('Enter')

  await expect.poll(() => file(box), FAST_POLL).toBe('## TODO buy milk\ndeadline:: 2026-12-19\n')
  await expect(window.locator('#editor .deadline-chip')).toHaveText('Dec 19')

  await app.close()
})
