import { test } from './support'

/*
 * Track C (#20) E2E regressions.
 *
 * One worker owns each block, so the file merges without conflicts. Fill only
 * your block; keep the block titles stable.
 *
 *   A — hidden-property guards: Delete over a collapsed deadline/closed line,
 *       mid-block Backspace, IME Enter/Escape in the deadline input.
 *   B — overlay keyboard safety: panel padding click then Esc/arrows, Esc
 *       during an in-flight Quick Capture write, IME Enter in Quick Capture.
 *   C — draft and title safety: ⌘⇧N then ⌘K then Esc creates no Untitled.md,
 *       IME Enter/Escape in the Inline Title.
 */

test.describe('hidden property guards', () => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const expect = test.expect

  type Page = import('@playwright/test').Page
  type Harness = import('./support').Harness

  async function start(
    box: Harness,
    source: string
  ): Promise<Awaited<ReturnType<typeof import('./support').open>>> {
    const { open, todayFile } = await import('./support')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(todayFile(box.workspace), source, 'utf8')
    return open(box)
  }

  async function text(box: Harness): Promise<string> {
    const { readTextOrEmpty, todayFile } = await import('./support')
    return readTextOrEmpty(todayFile(box.workspace))
  }

  /**
   * Put the caret after the last character of a heading. `End` treats the
   * collapsed property block as one atomic range, so walk the characters.
   */
  async function caretToHeadingEnd(window: Page, heading: string): Promise<void> {
    const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await window
      .locator('#editor .cm-line')
      .filter({ hasText: new RegExp(`^${escaped}`) })
      .click({ position: { x: 4, y: 8 } })
    for (let index = 0; index < heading.length; index += 1) {
      await window.keyboard.press('ArrowRight')
    }
  }

  test('Delete at a heading end steps over a collapsed deadline instead of deleting it', async ({
    box
  }) => {
    const { FAST_POLL } = await import('./support')
    const source = '## TODO Renew\ndeadline:: 2026-12-08\nbody\n'
    const { app, window } = await start(box, source)

    await caretToHeadingEnd(window, '## TODO Renew')
    await window.keyboard.press('Delete')

    // The raw line stays collapsed and the value is not lost to the atomic range.
    await expect(window.locator('#editor .deadline-chip')).toBeVisible()
    await expect(window.locator('#editor .cm-line').filter({ hasText: /^deadline::/ })).toHaveCount(0)
    expect(await text(box)).toBe(source)

    // The caret stepped past the hidden line to the body, so typing lands there.
    await window.keyboard.type('!')
    await expect.poll(() => text(box), FAST_POLL).toBe(
      '## TODO Renew\ndeadline:: 2026-12-08\n!body\n'
    )

    await app.close()
  })

  test('Delete at a heading end steps over a collapsed closed line instead of deleting it', async ({
    box
  }) => {
    const { FAST_POLL } = await import('./support')
    const source = '## DONE Renew\nclosed:: 2026-12-08\nbody\n'
    const { app, window } = await start(box, source)

    await caretToHeadingEnd(window, '## DONE Renew')
    await window.keyboard.press('Delete')

    await expect(window.locator('#editor .closed-chip')).toBeVisible()
    await expect(window.locator('#editor .cm-line').filter({ hasText: /^closed::/ })).toHaveCount(0)
    expect(await text(box)).toBe(source)

    await window.keyboard.type('!')
    await expect.poll(() => text(box), FAST_POLL).toBe(
      '## DONE Renew\nclosed:: 2026-12-08\n!body\n'
    )

    await app.close()
  })

  test('Backspace at a visible property below a collapsed deadline never merges into it', async ({
    box
  }) => {
    const { FAST_POLL } = await import('./support')
    const source = '## TODO Renew\ndeadline:: 2026-12-08\nid:: abc\nbody\n'
    const { app, window } = await start(box, source)

    // Heading end → down lands on `id:: abc` (column clamps to its end), then
    // Home returns to column 0 directly below the collapsed deadline line.
    await caretToHeadingEnd(window, '## TODO Renew')
    await window.keyboard.press('ArrowDown')
    await window.keyboard.press('Home')
    await window.keyboard.press('Backspace')

    // No `deadline:: 2026-12-08id:: abc` merge; the raw line stays hidden.
    expect(await text(box)).toBe(source)
    await expect(window.locator('#editor .deadline-chip')).toBeVisible()
    await expect(window.locator('#editor .cm-line').filter({ hasText: /^deadline::/ })).toHaveCount(0)
    await expect(window.locator('#editor .cm-line').filter({ hasText: /^id:: abc$/ })).toBeVisible()

    // The guard moved the caret to the heading end; typing does not touch `id::`.
    await window.keyboard.type('!')
    await expect.poll(() => text(box), FAST_POLL).toBe(
      '## TODO Renew!\ndeadline:: 2026-12-08\nid:: abc\nbody\n'
    )

    await app.close()
  })

  test('an IME-composing Enter or Escape in the deadline input does not commit or cancel it', async ({
    box
  }) => {
    const { FAST_POLL } = await import('./support')
    const source = '## TODO Renew\nbody\n'
    const { app, window } = await start(box, source)

    await caretToHeadingEnd(window, '## TODO Renew')
    await window.keyboard.press(`${mod}+d`)
    const input = window.locator('#editor .deadline-input-field')
    await expect(input).toBeVisible()

    await input.fill('2026-12-09')

    // Confirming an IME candidate arrives as Enter while composing; it must not
    // settle a partial value, and Escape must not close the widget either.
    await input.evaluate((element) => {
      element.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          isComposing: true,
          bubbles: true,
          cancelable: true
        })
      )
      element.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          isComposing: true,
          bubbles: true,
          cancelable: true
        })
      )
    })

    await expect(input).toBeVisible()
    expect(await text(box)).toBe(source)

    // A real Enter still commits exactly once.
    await input.press('Enter')
    await expect.poll(() => text(box), FAST_POLL).toBe(
      '## TODO Renew\ndeadline:: 2026-12-09\nbody\n'
    )

    await app.close()
  })
})

test.describe('overlay keyboard safety', () => {})

test.describe('draft and title safety', () => {})
