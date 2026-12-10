import { expect, type Locator, type Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, FAST_POLL, open, todayFile, type Harness } from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const ALPHA = [
  '# Alpha',
  'alpha body',
  '## TODO Finish Alpha',
  'deadline:: 2020-01-01',
  'alpha task body',
  ''
].join('\n')

const BETA = ['# Beta', 'See [[Alpha]].', '## TODO Beta follow-up', 'beta body', ''].join('\n')

function seed(box: Harness): void {
  writeFileSync(join(box.workspace, 'Alpha.md'), ALPHA, 'utf8')
  writeFileSync(join(box.workspace, 'Beta.md'), BETA, 'utf8')
  writeFileSync(todayFile(box.workspace), '# Today\ntoday body\n', 'utf8')
}

async function openSidebar(window: Page): Promise<Locator> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
  return sidebar
}

function sidebarRow(window: Page, title: string): Locator {
  return window.locator('#sidebar-documents .sidebar-row').filter({ hasText: new RegExp(`^${title}$`) })
}

async function openDocument(window: Page, title: string): Promise<void> {
  await openSidebar(window)
  await sidebarRow(window, title).click()
  await expect(window.locator('#doc-title')).toHaveText(title)
}

async function trashFromSidebar(window: Page, title: string): Promise<void> {
  const row = sidebarRow(window, title)
  await expect(row).toHaveCount(1)
  await window
    .locator('#sidebar-documents')
    .getByRole('button', { name: `Move ${title} to Trash` })
    .click()
}

test('the sidebar Trash action removes an active Document and syncs the whole workbench', async ({
  box
}) => {
  seed(box)
  const { app, window } = await open(box)

  await openDocument(window, 'Alpha')
  // Two open Tasks before the move: Alpha's and Beta's.
  await expect(window.locator('.focus-task')).toHaveCount(2)
  await expect(window.locator('.focus-task-title').filter({ hasText: 'Finish Alpha' })).toHaveCount(1)

  await trashFromSidebar(window, 'Alpha')

  // The file left the Workspace for a reversible Trash, and it was the
  // active Document, so orgx lands calmly back on Stream's Today.
  await expect(window.locator('#reveal')).toContainText('Moved "Alpha" to Trash')
  await expect.poll(() => existsSync(join(box.workspace, 'Alpha.md')), FAST_POLL).toBe(false)
  expect(readFileSync(join(box.trashDir, 'Alpha.md'), 'utf8')).toBe(ALPHA)
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(window.locator('#breadcrumb')).toHaveText('Stream')
  await expect(window.locator('#stream-today #editor')).toHaveCount(1)
  await expect(sidebarRow(window, 'Alpha')).toHaveCount(0)

  // The Focus rail and its `■□□□` meter dropped Alpha's Task.
  await expect(window.locator('.focus-task')).toHaveCount(1)
  await expect(window.locator('.focus-task-title').filter({ hasText: 'Finish Alpha' })).toHaveCount(0)
  await expect(window.locator('.focus-task-title').first()).toHaveText('Beta follow-up')
  await expect(window.locator('#meter')).toContainText('0/1')

  // The Agenda and full-text Search no longer see Alpha's Task either.
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-row').filter({ hasText: 'Beta follow-up' })).toBeVisible()
  await expect(window.locator('.agenda-row').filter({ hasText: 'Finish Alpha' })).toHaveCount(0)
  await window.keyboard.press('Escape')

  await window.keyboard.press(`${mod}+f`)
  await window.locator('.overlay-input').fill('alpha task body')
  await expect(window.locator('.overlay-row-type').filter({ hasText: 'Result' })).toHaveCount(0)
  await window.keyboard.press('Escape')

  // Beta's remaining `[[Alpha]]` Link is now unresolved: `--danger` dotted.
  await openDocument(window, 'Beta')
  await expect(window.locator('#editor .cm-link-unresolved').filter({ hasText: 'Alpha' })).toBeVisible()

  await app.close()
})

test('sidebar Trash prunes the back stack, and ⌘K trashes only a persisted topic Document', async ({
  box
}) => {
  seed(box)
  const { app, window } = await open(box)

  // Alpha is behind Beta and must leave the `⌘[` history with the file.
  await openDocument(window, 'Alpha')
  await openDocument(window, 'Beta')
  await trashFromSidebar(window, 'Alpha')

  // The trash icon never navigated into Alpha first: Beta stayed open.
  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'document')
  await expect.poll(() => existsSync(join(box.workspace, 'Alpha.md')), FAST_POLL).toBe(false)

  await window.keyboard.press(`${mod}+[`)
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(window.locator('#breadcrumb')).toHaveText('Stream')
  await expect(window.locator('#reveal')).not.toContainText('no longer on disk')

  // A persisted topic Document offers the action in `⌘K`.
  await openDocument(window, 'Beta')
  await window.keyboard.press(`${mod}+k`)
  const action = window.locator('.overlay-row').filter({ hasText: 'Move current Document to Trash' })
  await expect(action).toHaveCount(1)
  await action.click()

  await expect(window.locator('#reveal')).toContainText('Moved "Beta" to Trash')
  await expect.poll(() => existsSync(join(box.workspace, 'Beta.md')), FAST_POLL).toBe(false)
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(sidebarRow(window, 'Beta')).toHaveCount(0)

  // Stream is Today: the action is absent, never shown disabled.
  await window.keyboard.press(`${mod}+k`)
  await expect(window.locator('.overlay-row').filter({ hasText: 'Move current Document to Trash' })).toHaveCount(0)
  await window.keyboard.press('Escape')

  await app.close()
})
