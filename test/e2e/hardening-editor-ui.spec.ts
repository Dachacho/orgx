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

test.describe('hidden property guards', () => {})

import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FAST_POLL, open, readTextOrEmpty, todayFile } from './support'

test.describe('overlay keyboard safety', () => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

  async function openSwitcher(window: Page): Promise<void> {
    await window.keyboard.press(`${mod}+k`)
    await expect(window.locator('.overlay')).toBeVisible()
    await expect(window.locator('.overlay-input')).toBeFocused()
    await expect(window.locator('.overlay-row').first()).toBeVisible()
  }

  /** Click empty space inside the panel, which is not focusable. */
  async function clickPanelPadding(window: Page): Promise<void> {
    await window.locator('.overlay-list').click({ position: { x: 3, y: 3 } })
  }

  async function activeRow(window: Page): Promise<string> {
    return window.locator('.overlay-row-active .overlay-row-title').innerText()
  }

  test('clicking panel padding keeps the keys alive: arrows still move and Esc closes', async ({
    box
  }) => {
    const { app, window } = await open(box)
    await openSwitcher(window)

    const before = await activeRow(window)
    await clickPanelPadding(window)
    await expect(window.locator('.overlay-input')).toBeFocused()

    await window.keyboard.press('ArrowDown')
    await expect.poll(() => activeRow(window)).not.toBe(before)

    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(0)
    await expect(window.locator('#editor .cm-content')).toBeFocused()

    await app.close()
  })

  test('Tab cycles inside the open overlay and never leaks into the page', async ({ box }) => {
    const { app, window } = await open(box)
    await openSwitcher(window)
    await clickPanelPadding(window)

    for (let step = 0; step < 6; step += 1) {
      await window.keyboard.press('Tab')
      await expect(window.locator('.overlay-input')).toBeFocused()
      expect(
        await window.evaluate(() => document.activeElement?.closest('.overlay-root') !== null)
      ).toBe(true)
    }

    for (let step = 0; step < 6; step += 1) {
      await window.keyboard.press('Shift+Tab')
      await expect(window.locator('.overlay-input')).toBeFocused()
    }

    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(0)
    await expect(window.locator('#editor .cm-content')).toBeFocused()

    await app.close()
  })

  test('Esc during an in-flight capture keeps the overlay open until the write settles', async ({
    box
  }) => {
    writeFileSync(join(box.workspace, 'Other.md'), '# Other\n\nbody\n', 'utf8')
    const { app, window } = await open(box)

    // Leave today's Document on screen, so capture appends through IPC instead
    // of the live buffer, which gives the submit a real in-flight window.
    await window.keyboard.press(`${mod}+k`)
    await window.locator('.overlay-input').fill('Other')
    await window.keyboard.press('Enter')
    await expect(window.locator('#doc-title')).toHaveText('Other')

    const today = todayFile(box.workspace)
    await app.evaluate(
      ({ ipcMain }, documentPath: string) => {
        ipcMain.removeHandler('doc:read')
        ipcMain.handle('doc:read', async () => {
          await new Promise((resolve) => setTimeout(resolve, 800))
          return { documentPath, text: '', exists: false, mtimeMs: null, hash: null }
        })
      },
      today
    )

    await window.keyboard.press(`${mod}+n`)
    const input = window.locator('.overlay-input')
    await expect(input).toBeFocused()
    await input.fill('In flight capture')
    await window.keyboard.press('Enter')

    // The overlay stays put for the whole write, even when Esc arrives.
    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(1)

    // Once the write settles the overlay closes and focus returns.
    await expect(window.locator('.overlay')).toHaveCount(0)
    await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toContain(
      '# In flight capture'
    )
    await expect(window.locator('#editor .cm-content')).toBeFocused()

    await app.close()
  })

  test('IME composition Enter never submits Quick Capture', async ({ box }) => {
    const { app, window } = await open(box)

    await window.keyboard.press(`${mod}+n`)
    const input = window.locator('.overlay-input')
    await expect(input).toBeFocused()
    await input.fill('composed words')

    await input.evaluate((element) => {
      const dispatch = (isComposing: boolean, keyCode: number): void => {
        const event = new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true
        })
        Object.defineProperty(event, 'isComposing', { value: isComposing })
        Object.defineProperty(event, 'keyCode', { value: keyCode })
        element.dispatchEvent(event)
      }
      // Confirming an IME candidate: isComposing, and the legacy keyCode 229.
      dispatch(true, 13)
      dispatch(false, 229)
    })

    await expect(window.locator('.overlay')).toHaveCount(1)
    await expect(input).toHaveValue('composed words')
    expect(readTextOrEmpty(todayFile(box.workspace))).not.toContain('composed words')

    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(0)
    expect(readTextOrEmpty(todayFile(box.workspace))).not.toContain('composed words')

    await app.close()
  })
})

test.describe('draft and title safety', () => {})
