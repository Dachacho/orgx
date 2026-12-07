import { expect, test, type Locator, type Page } from '@playwright/test'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupBoxes,
  harness,
  open,
  readTextOrEmpty,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const boxes: Harness[] = []
test.afterEach(() => cleanupBoxes(boxes))

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

function seed(box: Harness, daily = '# Today\nToday body\n'): void {
  writeFileSync(
    join(box.workspace, 'Alpha.md'),
    '# Alpha\n## Renew the domain\nPorkbun invoice\n',
    'utf8'
  )
  writeFileSync(join(box.workspace, 'Beta.md'), '# Beta\nBeta body\n', 'utf8')
  writeFileSync(todayFile(box.workspace), daily, 'utf8')
}

function file(box: Harness, name: string): string {
  return readTextOrEmpty(join(box.workspace, name))
}

function link(window: Page, text: string | RegExp): Locator {
  return window.locator('#editor .cm-link').filter({ hasText: text })
}

function line(window: Page, text: string | RegExp): Locator {
  return window.locator('#editor .cm-line').filter({ hasText: text })
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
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

test('typing [[ offers Documents and Node headings and inserts a valid Link', async () => {
  const box = harness()
  boxes.push(box)
  seed(box)
  const { app, window } = await open(box)

  await typeInEditor(window, 'See [[Al')
  const popup = window.locator('.link-complete')
  await expect(popup).toBeVisible()
  const documentRow = popup.locator('.link-complete-row').filter({ hasText: 'Alpha' }).first()
  await expect(documentRow).toBeVisible()
  await window.keyboard.press('Enter')

  await expect.poll(() => file(box, dailyTitle(box) + '.md')).toContain('See [[Alpha]]')
  await expect(link(window, /^Alpha$/)).toBeVisible()

  // A Node heading inserts `Document Title#Heading`, not just the heading.
  await window.keyboard.type('\n[[Renew')
  const nodeRow = window
    .locator('.link-complete-row')
    .filter({ hasText: 'Renew the domain' })
    .first()
  await expect(nodeRow).toBeVisible()
  await window.keyboard.press('Enter')

  await expect
    .poll(() => file(box, dailyTitle(box) + '.md'))
    .toContain('[[Alpha#Renew the domain]]')
  await expect(link(window, 'Alpha#Renew the domain')).toBeVisible()

  await app.close()
})

test('a click follows a Link off the caret line, Mod-Enter follows inside [[...]], and Back returns', async () => {
  const box = harness()
  boxes.push(box)
  seed(box, '# Today\nSee [[Alpha]].\n## Task [[Beta]]\n')
  const { app, window } = await open(box)

  // The caret starts at the end; the Link is on another line.
  await link(window, /^Alpha$/).click()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // On the Link's line a plain click places the caret instead of following.
  await line(window, 'See [[Alpha]]').click()
  await link(window, /^Alpha$/).click()
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect.poll(() => caretLine(window)).toContain('See [[Alpha]]')

  // Mod-Enter follows only because the caret is inside the Link.
  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // A caret after `]]` is outside the Link: Mod-Enter cycles State, no follow.
  await line(window, '## Task').click()
  await window.keyboard.press('End')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => file(box, dailyTitle(box) + '.md')).toContain(
    '## TODO Task [[Beta]]'
  )
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // Alt-click follows even on the caret line.
  await window.keyboard.press(`${mod}+ArrowDown`)
  await link(window, /^Alpha$/).click({ modifiers: ['Alt'] })
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  // Esc closes an open autocomplete without also walking the back stack.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type(' [[')
  await expect(window.locator('.link-complete')).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.locator('.link-complete')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await app.close()
})

test('following an unresolved Link creates the Document without a dialog; missing headings and ids report', async () => {
  const box = harness()
  boxes.push(box)
  seed(box, '# Today\nSee [[Gamma]] and [[Alpha#Nope]] and [[id:ghost]].\n')
  const { app, window } = await open(box)

  await expect(window.locator('#editor .cm-link-unresolved')).toHaveCount(3)

  await link(window, /^Gamma$/).click()
  await expect(window.locator('#doc-title')).toHaveText('Gamma')
  await expect.poll(() => existsSync(join(box.workspace, 'Gamma.md'))).toBe(true)
  expect(file(box, 'Gamma.md')).toBe('')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // The Document exists, but the heading never did: open it and say so.
  await link(window, /^Alpha#Nope$/).click()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect(window.locator('#reveal')).toContainText(/No heading .Nope./)

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  // An id that matches nothing has no Document to create.
  await link(window, /^id:ghost$/).click()
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect(window.locator('#reveal')).toContainText(/No Node has id:: ghost/)

  await app.close()
})

test('Backlinks list incoming Links for the Document and its Nodes, jump on click and update after a save', async () => {
  const box = harness()
  boxes.push(box)
  seed(
    box,
    `# Today\nDaily body\n`
  )
  writeFileSync(
    join(box.workspace, 'Alpha.md'),
    `# Alpha\n## Renew the domain\nSee [[${dailyTitle(box)}]].\n`,
    'utf8'
  )
  writeFileSync(
    join(box.workspace, 'Beta.md'),
    '# Beta\n## Note\nGo [[Alpha#Renew the domain]]\n',
    'utf8'
  )

  const { app, window } = await open(box)
  await openDocument(window, 'Alpha')

  const panel = window.locator('#backlinks')
  await expect(panel.locator('.backlinks-label')).toHaveText('BACKLINKS')
  await expect(panel.locator('.backlinks-count')).toHaveText('1')
  await expect(panel.locator('.backlinks-list')).toBeHidden()

  await panel.locator('.backlinks-header').click()
  await expect(panel.locator('.backlinks-list')).toBeVisible()
  const row = panel.locator('.backlink-row').filter({ hasText: 'Beta' })
  await expect(row).toBeVisible()
  await expect(row).toContainText('Note')
  await expect(row).toContainText('Go [[Alpha#Renew the domain]]')

  await row.click()
  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect.poll(() => caretLine(window)).toContain('Go [[Alpha#Renew the domain]]')

  // The jump is a normal navigation step.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  // A new outgoing Link to Alpha is a new incoming Backlink after the save.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\nSelf [[Alpha]]')
  await expect.poll(() => file(box, 'Alpha.md')).toContain('Self [[Alpha]]')
  await expect.poll(() => panel.locator('.backlinks-count').textContent()).toBe('2')

  await app.close()
})

test('Links inside fenced code blocks and inline backticks are never styled, followed, or autocompleted', async () => {
  const box = harness()
  boxes.push(box)
  seed(
    box,
    [
      '# Today',
      '```',
      '[[Alpha]]',
      '```',
      'Inline `[[Alpha]]` and ```[[Alpha]]```',
      'Real [[Beta]]',
      ''
    ].join('\n')
  )
  const { app, window } = await open(box)

  // Only the real link outside code blocks/spans is decorated.
  await expect(window.locator('#editor .cm-link')).toHaveCount(1)
  await expect(window.locator('#editor .cm-link')).toHaveText('Beta')

  // Typing `[[` inside a fenced code block does not open autocomplete.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\n```\n[[')
  await expect(window.locator('.link-complete')).toBeHidden()

  // Alpha has zero backlinks since every [[Alpha]] sat inside code.
  await openDocument(window, 'Alpha')
  await expect(window.locator('#backlinks .backlinks-count')).toHaveText('0')

  await app.close()
})
