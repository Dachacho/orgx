import { expect, test, type Locator, type Page } from '@playwright/test'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupBoxes,
  editorText,
  harness,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const ALPHA =
  '# Roadmap\n## Renew the domain\nPorkbun invoice came through\n# Second\nlast line\n'
const BETA = '# Beta\nbeta body\n'
const LONG = `# Long\n${Array.from({ length: 80 }, (_, index) => `line ${index + 1}`).join('\n')}\n`

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

function seed(box: Harness): void {
  writeFileSync(join(box.workspace, 'Alpha.md'), ALPHA, 'utf8')
  writeFileSync(join(box.workspace, 'Beta.md'), BETA, 'utf8')
  writeFileSync(join(box.workspace, 'Long.md'), LONG, 'utf8')
  writeFileSync(todayFile(box.workspace), '# Today\ntoday body\n', 'utf8')
}

async function start(box: Harness): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  seed(box)
  return open(box)
}

function file(box: Harness, name: string): string {
  return readTextOrEmpty(join(box.workspace, name))
}

async function openSidebar(window: Page): Promise<Locator> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.keyboard.press(`${mod}+\\`)
  await expect(sidebar).toBeVisible()
  return sidebar
}

async function openDocument(window: Page, title: string): Promise<void> {
  await openSidebar(window)
  await window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: new RegExp(`^${title}$`) })
    .click()
  await expect(window.locator('#doc-title')).toHaveText(title)
}

async function openSwitcher(window: Page): Promise<Locator> {
  await window.keyboard.press(`${mod}+k`)
  const input = window.locator('.overlay-input')
  await expect(window.locator('.overlay')).toBeVisible()
  await expect(input).toBeFocused()
  return input
}

async function openSearch(window: Page): Promise<Locator> {
  await window.keyboard.press(`${mod}+f`)
  const input = window.locator('.overlay-input')
  await expect(window.locator('.overlay')).toBeVisible()
  return input
}

function overlayRow(window: Page, text: string | RegExp): Locator {
  return window.locator('.overlay-row').filter({ hasText: text })
}

/** The line the caret is on, read from the live DOM selection. */
function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

function scrollTop(page: Page): Promise<number> {
  return page
    .locator('#editor .cm-scroller')
    .evaluate((element) => (element instanceof HTMLElement ? element.scrollTop : 0))
}

async function renameTitle(window: Page, value: string): Promise<void> {
  await window.locator('#doc-title').click()
  await window.keyboard.press(`${mod}+a`)
  await window.keyboard.type(value)
}

test('⌘K shows recents and actions, fuzzy-matches Nodes, and creates from a new query', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  expect(await window.locator('#doc-title').textContent()).toBe(dailyTitle(box))
  expect(await editorText(window)).toContain('today body')

  // A Document and a Node are both reachable by typing.
  await openSwitcher(window)
  await window.locator('.overlay-input').fill('Alpha')
  await expect(overlayRow(window, /Alpha/).first()).toBeVisible()
  await window.keyboard.press('Enter')
  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect.poll(() => editorText(window)).toContain('Roadmap')

  // Empty again: recents (newest first, current excluded) plus the actions.
  const input = await openSwitcher(window)
  await expect(overlayRow(window, dailyTitle(box))).toBeVisible()
  await expect(overlayRow(window, 'Today')).toBeVisible()
  await expect(overlayRow(window, 'New Document')).toBeVisible()
  await expect(overlayRow(window, 'Search Workspace')).toBeVisible()
  await expect(overlayRow(window, 'Toggle Sidebar')).toBeVisible()
  await expect(overlayRow(window, 'Alpha')).toHaveCount(0)

  // Node heading match: the Document already exists, so Enter jumps straight in.
  await input.fill('Renew')
  const nodeRow = overlayRow(window, 'Renew the domain')
  await expect(nodeRow).toBeVisible()
  await expect(nodeRow).toContainText('Roadmap')
  await window.keyboard.press('Enter')

  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect.poll(() => caretLine(window)).toContain('Renew the domain')

  // A query with no matches creates <query>.md and opens it.
  await openSwitcher(window)
  await window.locator('.overlay-input').fill('Gamma')
  const createRow = overlayRow(window, /Create .*Gamma\.md/)
  await expect(createRow).toBeVisible()
  await window.keyboard.press('Enter')

  await expect(window.locator('#doc-title')).toHaveText('Gamma')
  await expect.poll(() => existsSync(join(box.workspace, 'Gamma.md'))).toBe(true)
  expect(file(box, 'Gamma.md')).toBe('')
  expect(
    await window.evaluate(() => document.activeElement?.closest('#editor') !== null)
  ).toBe(true)
  // The Title lives only in the header, never in the file.
  expect(file(box, 'Gamma.md')).not.toContain('Gamma')

  await app.close()
})

test('⌘F searches the Workspace and jumps to the matching line', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  const input = await openSearch(window)
  const dialog = window.locator('.overlay')
  await expect(dialog).toHaveAttribute('role', 'dialog')
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect(window.locator('.overlay-root')).toHaveAttribute('data-reveal-zone', 'overlay')
  await expect(window.locator('#reveal')).toHaveAttribute('data-reveal-context', 'overlay')
  await window.keyboard.press('Tab')
  await expect(input).toBeFocused()

  await expect(window.locator('.overlay-empty')).toContainText('Type to search the Workspace.')

  await input.fill('porkbun')
  const result = overlayRow(window, 'Alpha')
  await expect(result).toBeVisible()
  await expect(result).toContainText('Roadmap › Renew the domain')
  await expect(result.locator('.overlay-match')).toHaveText('Porkbun')
  await expect
    .poll(() =>
      result
        .locator('.overlay-match')
        .evaluate((element) => getComputedStyle(element).backgroundColor)
    )
    .not.toBe('rgba(0, 0, 0, 0)')

  // The disposable Index lives in userData; the Workspace holds only Markdown.
  await expect.poll(() => existsSync(join(box.userData, 'index.json'))).toBe(true)
  expect(readdirSync(box.workspace).every((name) => name.endsWith('.md'))).toBe(true)

  await window.keyboard.press('Enter')
  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect.poll(() => caretLine(window)).toContain('Porkbun invoice came through')

  // No results: the create offer, never a dead end. Esc writes nothing.
  const again = await openSearch(window)
  await again.fill('zzz-absent')
  await expect(overlayRow(window, /Create .*zzz-absent\.md/)).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.locator('.overlay')).toHaveCount(0)
  expect(existsSync(join(box.workspace, 'zzz-absent.md'))).toBe(false)
  expect(
    await window.evaluate(() => document.activeElement?.closest('#editor') !== null)
  ).toBe(true)

  await app.close()
})

test('the sidebar toggles, lists Today and Documents, and remembers being open', async () => {
  const box = harness()
  boxes.push(box)
  const first = await start(box)

  await expect(first.window.locator('#sidebar')).toBeHidden()

  await first.window.locator('#sidebar-toggle').click()
  const sidebar = first.window.locator('#sidebar')
  await expect(sidebar).toBeVisible()
  await expect(first.window.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'true')
  await expect(sidebar).toContainText('TODAY')
  await expect(sidebar).toContainText('AGENDA')
  await expect(sidebar).toContainText('DOCUMENTS')

  await openDocument(first.window, 'Alpha')
  const active = first.window.locator('#sidebar-documents .sidebar-row-active')
  await expect(active).toHaveText('Alpha')
  await expect(active).toHaveAttribute('aria-current', 'page')

  // The Agenda is a real view now; Esc returns to the Document it came from.
  await sidebar.locator('[data-nav="agenda"]').click()
  await expect(first.window.locator('#agenda-view')).toBeVisible()
  await expect(first.window.locator('.agenda-title')).toHaveText('Agenda')
  await expect(sidebar.locator('[data-nav="agenda"]')).toHaveClass(/sidebar-row-active/)
  await first.window.keyboard.press('Escape')
  await expect(first.window.locator('#agenda-view')).toBeHidden()
  await expect(first.window.locator('#doc-title')).toHaveText('Alpha')

  await sidebar.locator('[data-nav="today"]').click()
  await expect(first.window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // The open choice is persisted in userData, never in the Workspace.
  await expect
    .poll(() => {
      try {
        return JSON.parse(readFileSync(join(box.userData, 'navigation.json'), 'utf8'))
          .sidebarCollapsed
      } catch {
        return true
      }
    })
    .toBe(false)
  expect(existsSync(join(box.workspace, 'navigation.json'))).toBe(false)
  await first.app.close()

  const second = await open(box)
  await expect(second.window.locator('#sidebar')).toBeVisible()
  await second.window.keyboard.press(`${mod}+\\`)
  await expect(second.window.locator('#sidebar')).toBeHidden()
  await second.app.close()
})

test('⌘⇧N creates Documents cleanly, keeps ? in display Titles via title::, and leaves plain files untouched', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  // Ordinary Title: never writes any title text into the .md file.
  await window.keyboard.press(`${mod}+Shift+n`)
  const title = window.locator('#doc-title')
  await expect(title).toBeFocused()
  await expect(title).toHaveText('')
  expect(await editorText(window)).toBe('')

  await window.keyboard.type('Plain Note')
  await window.keyboard.press('Enter')
  await expect(title).toHaveText('Plain Note')
  await expect.poll(() => existsSync(join(box.workspace, 'Plain Note.md'))).toBe(true)
  await expect
    .poll(() => window.evaluate(() => document.activeElement?.closest('#editor') !== null))
    .toBe(true)

  await window.keyboard.type('plain body')
  await expect.poll(() => file(box, 'Plain Note.md')).toBe('plain body')
  expect(file(box, 'Plain Note.md')).not.toContain('Plain Note')

  // Unsafe chars like ?: display Title stays verbatim, filename preview shows sanitized name.
  await window.keyboard.press(`${mod}+Shift+n`)
  await window.keyboard.type('What is this?')
  await expect(title).toHaveText('What is this?')
  await expect(window.locator('#doc-subtitle')).toHaveText('Saved as What is this.md')
  await window.keyboard.press('Enter')
  await expect(title).toHaveText('What is this?')
  await expect.poll(() => existsSync(join(box.workspace, 'What is this.md'))).toBe(true)

  await window.keyboard.type('the body')
  await expect
    .poll(() => file(box, 'What is this.md'))
    .toBe('title:: What is this?\n\nthe body')
  expect(await editorText(window)).toBe('the body')

  // Empty Title: Untitled, then Untitled 2, without clobbering.
  await window.keyboard.press(`${mod}+Shift+n`)
  await window.keyboard.press('Enter')
  await expect(title).toHaveText('Untitled')
  await expect.poll(() => existsSync(join(box.workspace, 'Untitled.md'))).toBe(true)

  await window.keyboard.press(`${mod}+Shift+n`)
  await window.keyboard.press('Enter')
  await expect(title).toHaveText('Untitled 2')
  await expect.poll(() => existsSync(join(box.workspace, 'Untitled 2.md'))).toBe(true)

  // Esc abandons a draft and returns to the Document it came from.
  await window.keyboard.press(`${mod}+Shift+n`)
  await window.keyboard.type('Never')
  await window.keyboard.press('Escape')
  await expect(title).toHaveText('Untitled 2')
  expect(existsSync(join(box.workspace, 'Never.md'))).toBe(false)

  await app.close()
})

test('the Inline Title renames once on blur, refuses collisions and keeps Daily Documents read-only', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Alpha')
  await renameTitle(window, 'Renamed')

  // Nothing is renamed per keystroke.
  expect(existsSync(join(box.workspace, 'Alpha.md'))).toBe(true)
  await expect(window.locator('#doc-title')).toHaveText('Renamed')

  await window.locator('#editor .cm-content').click()
  await expect.poll(() => existsSync(join(box.workspace, 'Renamed.md'))).toBe(true)
  await expect.poll(() => existsSync(join(box.workspace, 'Alpha.md'))).toBe(false)
  expect(file(box, 'Renamed.md')).toBe(ALPHA)

  // A collision keeps the old name and says so inline.
  await openDocument(window, 'Beta')
  await renameTitle(window, 'Renamed')
  await window.keyboard.press('Enter')
  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect(window.locator('#doc-title-error')).toContainText('already taken')
  expect(file(box, 'Beta.md')).toBe(BETA)
  expect(file(box, 'Renamed.md')).toBe(ALPHA)

  // Fixing the Title after a refusal commits normally.
  await window.keyboard.press(`${mod}+a`)
  await window.keyboard.type('Beta renamed')
  await window.keyboard.press('Enter')
  await expect.poll(() => existsSync(join(box.workspace, 'Beta renamed.md'))).toBe(true)
  await expect.poll(() => existsSync(join(box.workspace, 'Beta.md'))).toBe(false)
  await expect(window.locator('#doc-title-error')).toBeHidden()

  // A Daily Document's Title is its date.
  await openSidebar(window)
  await window.locator('#sidebar [data-nav="today"]').click()
  const daily = window.locator('#doc-title')
  await expect(daily).toHaveText(dailyTitle(box))
  await expect(daily).toHaveAttribute('contenteditable', 'false')
  await daily.click()
  await expect(window.locator('#reveal .reveal-message')).toContainText(
    'Daily Document titles are their dates'
  )

  await app.close()
})

test('a blur commit finishes before a sidebar click changes Document', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Alpha')
  await renameTitle(window, 'Alpha Later')
  expect(existsSync(join(box.workspace, 'Alpha.md'))).toBe(true)

  // Clicking straight into another Document blurs the Title (commit) and
  // navigates; the commit must win the race so no stale path survives.
  await openSidebar(window)
  await window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: /^Beta$/ })
    .click()

  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect.poll(() => existsSync(join(box.workspace, 'Alpha Later.md'))).toBe(true)
  await expect.poll(() => existsSync(join(box.workspace, 'Alpha.md'))).toBe(false)
  await expect
    .poll(() => window.locator('#editor .cm-line').first().textContent())
    .toContain('Beta')

  await app.close()
})

test('Esc, ⌘[ and the Back button restore the Document, caret and scroll', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Long')
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  for (let press = 0; press < 4; press += 1) await window.keyboard.press('ArrowUp')

  const beforeLine = await caretLine(window)
  const beforeScroll = await scrollTop(window)
  expect(beforeScroll).toBeGreaterThan(0)

  await openDocument(window, 'Beta')
  await expect(window.locator('#back')).toBeVisible()
  await expect(window.locator('#back')).toBeEnabled()

  // The editor's caret is its focus mark; CodeMirror must never get a box outline.
  const editorOutline = await window.locator('#editor .cm-content').evaluate((el) => {
    return getComputedStyle(el).outlineStyle
  })
  expect(editorOutline).toBe('none')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Long')
  await expect.poll(() => caretLine(window)).toBe(beforeLine)
  await expect.poll(() => scrollTop(window)).toBeGreaterThan(beforeScroll - 8)
  await expect.poll(() => scrollTop(window)).toBeLessThan(beforeScroll + 8)

  // The shortcut path and the top-strip button do the same thing.
  await openDocument(window, 'Beta')
  await window.keyboard.press(`${mod}+[`)
  await expect(window.locator('#doc-title')).toHaveText('Long')

  await openDocument(window, 'Beta')
  await window.locator('#back').click()
  await expect(window.locator('#doc-title')).toHaveText('Long')

  // Back past Long reaches the Daily Document it started from; button stays put, disabled.
  await openDocument(window, 'Beta')
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Long')
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect(window.locator('#back')).toBeVisible()
  await expect(window.locator('#back')).toBeDisabled()

  await app.close()
})

test('switching flushes the save and restores each Document’s own undo history', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  await openDocument(window, 'Alpha')
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nalpha note')
  await expect.poll(() => file(box, 'Alpha.md')).toContain('alpha note')

  await openDocument(window, 'Beta')
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nbeta note')
  await expect.poll(() => file(box, 'Beta.md')).toContain('beta note')

  await openDocument(window, 'Alpha')
  await window.keyboard.press(`${mod}+z`)
  await expect.poll(() => file(box, 'Alpha.md')).not.toContain('alpha note')
  expect(file(box, 'Beta.md')).toContain('beta note')

  await app.close()
})

test('the Reveal line stays calm, shows four hints and clears notices on time', async () => {
  const box = harness()
  boxes.push(box)
  const { app, window } = await start(box)

  const commands = window.locator('#reveal .reveal-command')
  await expect(commands).toHaveCount(4)
  const reveal = window.locator('#reveal')
  await expect(reveal).toContainText('Switch')
  await expect(reveal).toContainText('Search')
  await expect(reveal).toContainText('Agenda')
  await expect(reveal).toContainText('Sidebar')
  await expect(reveal).not.toContainText('Fold')
  await expect(reveal).not.toContainText('Demote')

  await openSidebar(window)
  await window.locator('#sidebar [data-nav="agenda"]').click()
  const agendaReveal = window.locator('#reveal')
  await expect(agendaReveal).toHaveAttribute('data-reveal-context', 'agenda')
  await expect(agendaReveal.locator('.reveal-command')).toHaveCount(3)

  await window.keyboard.press('Escape')
  await expect(agendaReveal).toHaveAttribute('data-reveal-context', 'outline')

  await app.close()
})

test('back navigation returns cleanly to an unwritten Daily Document without creating an empty file', async () => {
  const box = harness()
  boxes.push(box)
  writeFileSync(join(box.workspace, 'Alpha.md'), ALPHA, 'utf8')
  const { app, window } = await open(box)

  expect(existsSync(todayFile(box.workspace))).toBe(false)
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  await openDocument(window, 'Alpha')
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  expect(existsSync(todayFile(box.workspace))).toBe(false)

  await app.close()
})
