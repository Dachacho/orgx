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

test.describe('draft and title safety', () => {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

  async function markdownFiles(workspace: string): Promise<string[]> {
    const { readdirSync } = await import('node:fs')
    return readdirSync(workspace)
      .filter((name) => name.endsWith('.md'))
      .sort()
  }

  test('⌘⇧N then ⌘K then Esc leaves no empty Document behind', async ({ box }) => {
    const { expect } = await import('@playwright/test')
    const { open } = await import('./support')

    const { app, window } = await open(box)
    const before = await markdownFiles(box.workspace)

    await window.keyboard.press(`${mod}+Shift+n`)
    const title = window.locator('#doc-title')
    await expect(title).toBeFocused()
    await expect(title).toHaveText('')

    await window.keyboard.press(`${mod}+k`)
    await expect(window.locator('.overlay-input')).toBeFocused()
    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(0)

    // Give a stray async commit a chance to land before asserting on disk.
    await window.waitForTimeout(300)
    expect(await markdownFiles(box.workspace)).toEqual(before)
    expect(await markdownFiles(box.workspace)).not.toContain('Untitled.md')

    await app.close()
  })

  test('⌘⇧N then typing the body still creates the draft when focus leaves the Title', async ({ box }) => {
    const { expect } = await import('@playwright/test')
    const { open, typeInEditor, FAST_POLL } = await import('./support')
    const { existsSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')

    const { app, window } = await open(box)
    const draftPath = join(box.workspace, 'Untitled.md')

    await window.keyboard.press(`${mod}+Shift+n`)
    await typeInEditor(window, 'draft body')

    // The untouched, empty draft must stay uncommitted after the Title blurs.
    expect(existsSync(draftPath)).toBe(false)

    // Focus the Title, then leave it: the body is no longer empty, so the
    // draft is created with that body.
    await window.locator('#doc-title').click()
    await expect(window.locator('#doc-title')).toBeFocused()
    await window.locator('#editor .cm-content').click()

    await expect.poll(() => existsSync(draftPath), FAST_POLL).toBe(true)
    await expect.poll(() => readFileSync(draftPath, 'utf8'), FAST_POLL).toBe('draft body')

    await app.close()
  })

  test('IME composition Enter and Escape do not commit or abandon the Inline Title', async ({ box }) => {
    const { expect } = await import('@playwright/test')
    const { open, FAST_POLL } = await import('./support')
    const { existsSync } = await import('node:fs')
    const { join } = await import('node:path')

    const { app, window } = await open(box)
    const title = window.locator('#doc-title')

    await window.keyboard.press(`${mod}+Shift+n`)
    await window.keyboard.type('Composing')
    await expect(title).toHaveText('Composing')

    const dispatchComposing = (key: string): Promise<void> =>
      title
        .evaluate((element, pressed) => {
          element.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: pressed,
              code: pressed,
              isComposing: true,
              bubbles: true,
              cancelable: true
            })
          )
        }, key)
        .then(() => undefined)

    await dispatchComposing('Enter')
    await window.waitForTimeout(200)
    expect(existsSync(join(box.workspace, 'Composing.md'))).toBe(false)
    await expect(title).toHaveText('Composing')

    await dispatchComposing('Escape')
    await expect(title).toHaveText('Composing')
    expect(existsSync(join(box.workspace, 'Composing.md'))).toBe(false)

    // A finished composition commits normally, so the guard is not a deadlock.
    await window.keyboard.press('Enter')
    await expect.poll(() => existsSync(join(box.workspace, 'Composing.md')), FAST_POLL).toBe(true)

    await app.close()
  })
})


// The imports for this block sit beside it so the parallel Track C workers
// never edit the same top-of-file import line. Import declarations are
// top-level either way.
import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FAST_POLL,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

test.describe('link autocomplete safety', () => {
  function dailyTitle(box: Harness): string {
    const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
    return name.replace(/\.md$/, '')
  }

  function dailyFile(box: Harness): string {
    return readTextOrEmpty(join(box.workspace, dailyTitle(box) + '.md'))
  }

  async function caretToEnd(window: Page): Promise<void> {
    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
    )
  }

  test('typing [[ never offers an untitled heading', async ({ box }) => {
    // `# ` and `### TODO` are real Nodes with an empty title. Neither can be
    // named by `Document#heading`, so neither may be offered.
    writeFileSync(join(box.workspace, 'Empty.md'), '# \n### TODO\nbody\n', 'utf8')
    writeFileSync(todayFile(box.workspace), '# Today\nToday body\n', 'utf8')

    const { app, window } = await open(box)
    await caretToEnd(window)
    await window.keyboard.type('\n[[')

    const popup = window.locator('.link-complete')
    await expect(popup).toBeVisible()
    await expect(popup.locator('.link-complete-row')).not.toHaveCount(0)
    await expect(
      popup.locator('.link-complete-row').filter({ hasText: '(untitled heading)' })
    ).toHaveCount(0)

    const labels = await popup.locator('.link-complete-title').allTextContents()
    expect(labels.length).toBeGreaterThan(0)
    expect(labels.every((label) => label.trim() !== '')).toBe(true)

    // The reachable Documents are still offered: filtering drops the dead
    // Nodes, not the whole list.
    await expect(
      popup.locator('.link-complete-row').filter({ hasText: 'Empty' }).first()
    ).toBeVisible()

    await app.close()
  })

  test('an untitled heading with a stable id inserts [[id:…]]', async ({ box }) => {
    writeFileSync(join(box.workspace, 'Ids.md'), '# \nid:: stable-1\nbody\n', 'utf8')
    writeFileSync(todayFile(box.workspace), '# Today\nToday body\n', 'utf8')

    const { app, window } = await open(box)
    await caretToEnd(window)
    await window.keyboard.type('\n[[Ids')

    const popup = window.locator('.link-complete')
    await expect(popup).toBeVisible()
    const rows = popup.locator('.link-complete-row')
    await expect(rows.first()).toContainText('Ids')

    // An empty heading is only offerable because of its id; its row says so.
    const untitled = rows.filter({ hasText: '(untitled heading)' })
    await expect(untitled).toHaveCount(1)
    await expect(rows.nth(1)).toContainText('(untitled heading)')

    await window.keyboard.press('ArrowDown')
    await window.keyboard.press('Enter')

    await expect.poll(() => dailyFile(box), FAST_POLL).toContain('[[id:stable-1]]')
    await expect.poll(() => dailyFile(box), FAST_POLL).not.toContain('[[Ids#]]')
    await expect(
      window.locator('#editor .cm-link').filter({ hasText: 'id:stable-1' })
    ).toBeVisible()

    await app.close()
  })
})
