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

test.describe('draft and title safety', () => {})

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
