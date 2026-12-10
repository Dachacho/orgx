import { expect, type Page } from '@playwright/test'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, editorText, open, todayFile, typeInEditor, type Harness } from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

function welcomeFile(box: Harness): string {
  return join(box.workspace, 'welcome.md')
}

async function openSidebar(window: Page) {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
  return sidebar
}

test.describe('first run', () => {
  test.use({ firstRun: true })

  test('creates an editable welcome.md without opening it over today', async ({ box }) => {
    const { app, window } = await open(box)

    // A normal Document in the Workspace root, not a modal or a hidden file.
    expect(existsSync(welcomeFile(box))).toBe(true)
    expect(readdirSync(box.workspace)).toContain('welcome.md')

    const text = readFileSync(welcomeFile(box), 'utf8')
    expect(text).toMatch(/^# Welcome to orgx$/m)
    const children = text.match(/^## /gm)
    expect(children).not.toBeNull()
    expect(children).toHaveLength(2)
    expect(text).toContain('## TODO Try a Task')
    expect(text).toMatch(/^deadline:: \d{4}-\d{2}-\d{2}$/m)
    expect(text).toContain('[[welcome#Try a Task]]')
    const captureHint = text.split('\n').find((line) => line.includes('⌘N'))
    expect(captureHint).toContain('⌘K')

    // Today's Daily Document is still the one on screen; welcome is not a modal.
    expect(await window.locator('#doc-title').textContent()).toBe(dailyTitle(box))
    expect(await window.evaluate(() => document.querySelectorAll('dialog,[role=dialog]').length)).toBe(0)

    // Visible in the sidebar.
    const sidebar = await openSidebar(window)
    const welcomeRow = sidebar.locator('#sidebar-documents .sidebar-row').filter({ hasText: /^welcome$/ })
    await expect(welcomeRow).toBeVisible()

    // Opening it is ordinary navigation, and then it is a recent Document.
    await welcomeRow.click()
    await expect(window.locator('#doc-title')).toHaveText('welcome')
    await expect.poll(() => editorText(window)).toContain('Welcome to orgx')

    await window.locator('#sidebar [data-nav="today"]').click()
    await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

    await window.keyboard.press(`${mod}+k`)
    await expect(window.locator('.overlay')).toBeVisible()
    await expect(window.locator('.overlay-row').filter({ hasText: 'Recent' }).filter({ hasText: 'welcome' })).toBeVisible()
    await window.keyboard.press('Escape')

    await app.close()
  })

  test('never recreates welcome.md after the user deletes it, and an empty Workspace still works', async ({ box }) => {
    const first = await open(box)
    expect(existsSync(welcomeFile(box))).toBe(true)
    await first.app.close()

    rmSync(welcomeFile(box), { force: true })

    const second = await open(box)
    expect(existsSync(welcomeFile(box))).toBe(false)
    expect(readdirSync(box.workspace)).toEqual([])
    expect(await editorText(second.window)).toBe('')

    // The Agenda still has its one calm empty line.
    await second.window.keyboard.press(`${mod}+Shift+a`)
    await expect(second.window.locator('.agenda-empty')).toHaveText(
      new RegExp(`^No dated Tasks\\. Capture one with (⌘N|Ctrl\\+N)\\.$`)
    )
    await second.window.keyboard.press('Escape')

    // Writing today's Daily Document is unaffected.
    await typeInEditor(second.window, 'still works')
    await expect
      .poll(() => {
        try {
          return readFileSync(todayFile(box.workspace), 'utf8')
        } catch {
          return ''
        }
      })
      .toContain('still works')

    await second.app.close()
  })
})

test('a returning Workspace with no welcome.md is left exactly as it was', async ({ box }) => {
  // The default fixture is a returning user: a remembered install whose
  // Workspace was welcomed before. Existing Documents are the only files.
  writeFileSync(join(box.workspace, 'Notes.md'), '# Notes\n\nsome notes\n', 'utf8')

  const { app, window } = await open(box)

  expect(existsSync(welcomeFile(box))).toBe(false)
  expect(readdirSync(box.workspace).sort()).toEqual(['Notes.md'])
  expect(await window.locator('#doc-title').textContent()).toBe(dailyTitle(box))

  await app.close()
})
