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

test.describe('overlay keyboard safety', () => {})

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
