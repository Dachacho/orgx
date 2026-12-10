import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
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

const TODAY_SOURCE = [
  '# Alpha',
  'alpha body',
  '# TODO Renew the domain',
  'id:: domain-1',
  'deadline:: 2020-01-01',
  'Porkbun invoice came through.',
  '## Child heading',
  'child body',
  '# Omega',
  'omega body',
  ''
].join('\n')

const SOURCE_AFTER = ['# Alpha', 'alpha body', '# Omega', 'omega body', ''].join('\n')

const PROJECTS_SOURCE = ['# Projects', 'project overview', ''].join('\n')

const PROJECTS_AFTER = [
  '# Projects',
  'project overview',
  '# TODO Renew the domain',
  'id:: domain-1',
  'deadline:: 2020-01-01',
  'Porkbun invoice came through.',
  '## Child heading',
  'child body',
  ''
].join('\n')

function todayText(box: Harness): string {
  return readTextOrEmpty(todayFile(box.workspace))
}

function projectsText(box: Harness): string {
  return readTextOrEmpty(join(box.workspace, 'Projects.md'))
}

/** The text of the line the caret is on, as rendered by CodeMirror. */
function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

function line(window: Page, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return window.locator('#editor .cm-line').filter({ hasText: new RegExp(`^${escaped}`) })
}

async function openRefile(window: Page): Promise<void> {
  await expect(window.locator('.overlay')).toHaveCount(0)
  await window.keyboard.press(`${mod}+Shift+m`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Move Node')
  await expect(window.locator('.overlay-input')).toBeFocused()
}

test('⌘⇧M moves a Node into a topic Document, leaves Stream open, and undoes in one step', async ({
  box
}) => {
  writeFileSync(todayFile(box.workspace), TODAY_SOURCE, 'utf8')
  writeFileSync(join(box.workspace, 'Projects.md'), PROJECTS_SOURCE, 'utf8')

  const { app, window } = await open(box)

  await line(window, '# TODO Renew the domain').click({ position: { x: 4, y: 8 } })
  expect(await caretLine(window)).toMatch(/^# TODO Renew the domain/)
  await openRefile(window)

  const input = window.locator('.overlay-input')
  await input.fill('Projects')
  await expect(window.locator('.overlay-row').filter({ hasText: 'Projects' }).first()).toBeVisible()
  await input.press('Enter')

  // Destination first, then the source save; both are on disk.
  await expect.poll(() => projectsText(box), FAST_POLL).toBe(PROJECTS_AFTER)
  await expect.poll(() => todayText(box), FAST_POLL).toBe(SOURCE_AFTER)

  // The whole subtree left the editor in place; Stream stayed open.
  await expect.poll(() => editorText(window), FAST_POLL).toBe(SOURCE_AFTER)
  await expect(window.locator('#app')).toHaveAttribute('data-view', 'stream')
  await expect(window.locator('#breadcrumb')).toHaveText('Stream')
  await expect(window.locator('#reveal')).toContainText('Moved to Projects')
  // The caret is cleanly where the Node was, not lost in the old subtree.
  expect(await caretLine(window)).toBe('# Omega')

  // The Focus rail and its completion meter point at the new Document.
  await expect(window.locator('.focus-task')).toHaveCount(1)
  await expect(window.locator('.focus-task-document').first()).toHaveText('Projects')
  await expect(window.locator('.focus-task-title').first()).toHaveText('Renew the domain')
  await expect(window.locator('#meter')).toContainText('0/1')

  // The Agenda sees the Task under its new Document too.
  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('.agenda-row').filter({ hasText: 'Renew the domain' })).toBeVisible()
  await expect(window.locator('.agenda-document').first()).toHaveText('Projects')
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeHidden()

  // `⌘Z` restores the Node in the source as one step.
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => todayText(box), FAST_POLL).toBe(TODAY_SOURCE)

  // The `⌘K` switcher offers the same action while the editor is active.
  await window.keyboard.press(`${mod}+k`)
  await expect(window.locator('.overlay')).toHaveAttribute('aria-label', 'Switch Document')
  await expect(window.locator('.overlay-row').filter({ hasText: 'Move Node…' })).toBeVisible()
  await window.keyboard.press('Escape')

  await app.close()
})

test('Esc cancels without touching either Document, and a new Document can be created by refiling', async ({
  box
}) => {
  writeFileSync(todayFile(box.workspace), TODAY_SOURCE, 'utf8')
  writeFileSync(join(box.workspace, 'Projects.md'), PROJECTS_SOURCE, 'utf8')

  const { app, window } = await open(box)

  await line(window, '# TODO Renew the domain').click({ position: { x: 4, y: 8 } })
  const caretBefore = await caretLine(window)

  await openRefile(window)
  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)

  // Neither Document moved, and the caret and scroll came back exactly.
  expect(todayText(box)).toBe(TODAY_SOURCE)
  expect(projectsText(box)).toBe(PROJECTS_SOURCE)
  expect(await caretLine(window)).toBe(caretBefore)
  expect(await caretLine(window)).toMatch(/^# TODO Renew the domain/)

  await openRefile(window)
  const input = window.locator('.overlay-input')
  await input.fill('Fresh Topic')
  await expect(
    window.locator('.overlay-row').filter({ hasText: 'Create “Fresh Topic” and move here' })
  ).toBeVisible()
  await input.press('Enter')

  await expect
    .poll(() => readTextOrEmpty(join(box.workspace, 'Fresh Topic.md')), FAST_POLL)
    .toContain('# TODO Renew the domain')
  await expect.poll(() => todayText(box), FAST_POLL).toBe(SOURCE_AFTER)
  await expect(window.locator('#reveal')).toContainText('Moved to Fresh Topic')
  await expect(window.locator('.focus-task-document').first()).toHaveText('Fresh Topic')

  await app.close()
})
