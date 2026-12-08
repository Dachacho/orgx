import { expect, type Page } from '@playwright/test'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  test,
  FAST_POLL,
  editorText,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

async function openBySwitcher(window: Page, query: string): Promise<void> {
  await window.keyboard.press(`${mod}+k`)
  const input = window.locator('.overlay-input')
  await expect(input).toBeVisible()
  await input.fill(query)
  await expect(window.locator('.overlay-row').first()).toBeVisible()
  await window.keyboard.press('Enter')
  await expect(window.locator('.overlay')).toHaveCount(0)
}

test('Alt+Enter then Cmd/Ctrl+Enter on a fresh heading creates an undated TODO visible in Agenda', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Existing\nbody line\n', 'utf8')
  const { app, window } = await open(box)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press('Alt+Enter')
  await window.keyboard.press(`${mod}+Enter`)
  await window.keyboard.type('Call mom')

  await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toContain('# TODO Call mom')

  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  const undated = window.locator('.agenda-section[data-section="undated"]')
  await expect(undated).toContainText('Call mom')

  await app.close()
})

test('title:: display Titles survive ⌘K creation, Agenda DONE toggle, rename to plain, and external reload', async ({ box }) => {
  writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')
  const { app, window } = await open(box)

  // Create via ⌘K with an unsafe `?` character.
  await window.keyboard.press(`${mod}+k`)
  await window.locator('.overlay-input').fill('Why not?')
  const createRow = window.locator('.overlay-row').filter({ hasText: 'Create “Why not?”' })
  await expect(createRow).toBeVisible()
  await expect(createRow).toContainText('Saved as Why not.md')
  await window.keyboard.press('Enter')

  await expect(window.locator('#doc-title')).toHaveText('Why not?')
  const docPath = join(box.workspace, 'Why not.md')
  await expect.poll(() => existsSync(docPath), FAST_POLL).toBe(true)

  // Add an undated TODO, verify Agenda shows the `?` title, toggle DONE in place.
  await window.keyboard.type('# TODO Ship it')
  await expect.poll(() => readFileSync(docPath, 'utf8'), FAST_POLL).toBe('title:: Why not?\n\n# TODO Ship it')

  await window.keyboard.press(`${mod}+Shift+a`)
  const row = window.locator('.agenda-row').filter({ hasText: 'Ship it' })
  await expect(row).toContainText('Why not?')
  await row.locator('.state-badge[data-state="TODO"]').click()

  // Toggling in Agenda must preserve line-1 `title::` verbatim.
  await expect.poll(() => readFileSync(docPath, 'utf8'), FAST_POLL).toBe('title:: Why not?\n\n# DONE Ship it')

  // Return to the doc and externally edit both title:: and body; clean reload updates both cleanly.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('Why not?')
  writeFileSync(docPath, 'title:: Still why?\n\n# DONE Ship it\nexternal note\n', 'utf8')
  await window.evaluate(() => globalThis.dispatchEvent(new Event('focus')))

  await expect(window.locator('#doc-title')).toHaveText('Still why?')
  await expect.poll(() => editorText(window)).toContain('external note')
  expect(await editorText(window)).not.toContain('title::')

  // Renaming back to a plain filename-safe Title removes `title::` from disk.
  const title = window.locator('#doc-title')
  await title.click()
  await window.keyboard.press(`${mod}+a`)
  await window.keyboard.type('Plain Again')
  await window.keyboard.press('Enter')

  const renamedPath = join(box.workspace, 'Plain Again.md')
  await expect.poll(() => existsSync(renamedPath), FAST_POLL).toBe(true)
  expect(readFileSync(renamedPath, 'utf8')).not.toContain('title::')
  expect(readFileSync(renamedPath, 'utf8')).toContain('external note')

  await app.close()
})

test('Esc closes [[ autocomplete without popping the back stack, and heading ⌘↵ respects Link vs State', async ({ box }) => {
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\nalpha body\n', 'utf8')
  writeFileSync(join(box.workspace, 'Beta.md'), '# TODO Check [[Alpha]]\nbeta body\n', 'utf8')
  writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')
  const { app, window } = await open(box)

  // Navigate Today -> Beta so back stack has Today.
  await openBySwitcher(window, 'Beta')
  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect(window.locator('#back')).toBeEnabled()

  // Open [[ autocomplete in Beta, press Esc: popup closes, still on Beta.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('\n[[')
  await expect(window.locator('.link-complete')).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.locator('.link-complete')).toBeHidden()
  await expect(window.locator('#doc-title')).toHaveText('Beta')

  // On `# TODO Check [[Alpha]]`, ⌘↵ outside `[[...]]` cycles State to DONE.
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home')
  await window.keyboard.press(`${mod}+Enter`)
  await expect.poll(() => readFileSync(join(box.workspace, 'Beta.md'), 'utf8'), FAST_POLL).toContain(
    '# DONE Check [[Alpha]]'
  )

  // Move caret inside `[[Alpha]]` and press ⌘↵: follows the Link to Alpha.
  const line = window.locator('#editor .cm-line').first()
  await line.locator('.cm-link').click()
  await window.keyboard.press(`${mod}+Enter`)
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await app.close()
})

test.describe('rapid switch and flush-on-close timing', () => {
  // Keep the production 500 ms debounce so rapid switching and close genuinely
  // hit the flush paths instead of racing a 20 ms timer.
  test.use({ timings: { saveDebounceMs: 500, undoSaveDelayMs: 300 } })

  test('chaos: deleted back-stack target, deleted index cache, rapid switching, and flush-on-close', async ({ box }) => {
    const ghostPath = join(box.workspace, 'Ghost.md')
    const alphaPath = join(box.workspace, 'Alpha.md')
    const betaPath = join(box.workspace, 'Beta.md')
    writeFileSync(ghostPath, '# Ghost\nsoon gone\n', 'utf8')
    writeFileSync(alphaPath, '# Alpha\nalpha start\n', 'utf8')
    writeFileSync(betaPath, '# Beta\nbeta start\n', 'utf8')
    writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')

    const first = await open(box)

    // 1. Rapid switch without pausing for debounced save: nothing is lost.
    await openBySwitcher(first.window, 'Alpha')
    await first.window.locator('#editor .cm-content').click()
    await first.window.keyboard.press(`${mod}+ArrowDown`)
    await first.window.keyboard.type('\nrapid alpha')
    await openBySwitcher(first.window, 'Beta')
    await first.window.locator('#editor .cm-content').click()
    await first.window.keyboard.press(`${mod}+ArrowDown`)
    await first.window.keyboard.type('\nrapid beta')
    await openBySwitcher(first.window, 'Ghost')

    expect(readFileSync(alphaPath, 'utf8')).toContain('rapid alpha')
    expect(readFileSync(betaPath, 'utf8')).toContain('rapid beta')

    // 2. Delete Ghost.md while it's on the back stack (navigate Ghost -> Alpha, delete Ghost, press Esc).
    await openBySwitcher(first.window, 'Alpha')
    unlinkSync(ghostPath)
    await first.window.keyboard.press('Escape')
    await expect(first.window.locator('#reveal')).toContainText(/no longer on disk/i)
    await expect(first.window.locator('#doc-title')).toHaveText('Alpha')

    // 3. Type right before closing the window (sync flush path).
    await first.window.locator('#editor .cm-content').click()
    await first.window.keyboard.press(`${mod}+ArrowDown`)
    await first.window.keyboard.type('\nflushed on close')
    await first.app.close()
    expect(readFileSync(alphaPath, 'utf8')).toContain('flushed on close')

    // 4. Delete the disposable index cache in userData and relaunch: search & switcher rebuild cleanly.
    const indexCache = join(box.userData, 'index.json')
    if (existsSync(indexCache)) unlinkSync(indexCache)

    const second = await open(box)
    await second.window.keyboard.press(`${mod}+f`)
    await second.window.locator('.overlay-input').fill('flushed on close')
    await expect(second.window.locator('.overlay-row').filter({ hasText: 'Alpha' })).toBeVisible()
    await second.window.keyboard.press('Escape')

    await second.app.close()
  })
})

test('layout invariants: narrow viewport keeps Reveal single-line, sidebar toggle stays pinned, editor has no focus box', async ({ box }) => {
  writeFileSync(join(box.workspace, 'Alpha.md'), '# Alpha\nbody\n', 'utf8')
  writeFileSync(todayFile(box.workspace), '# Today\n', 'utf8')
  const { app, window } = await open(box)

  await window.setViewportSize({ width: 520, height: 700 })

  const beforeToggleX = await window
    .locator('#sidebar-toggle')
    .evaluate((el) => el.getBoundingClientRect().left)
  const backLeft = await window.locator('#back').evaluate((el) => el.getBoundingClientRect().left)
  expect(beforeToggleX).toBeLessThan(backLeft)
  await expect(window.locator('#back')).toBeDisabled()

  // After navigating so Back becomes enabled, the sidebar toggle must not move by even 1px.
  await openBySwitcher(window, 'Alpha')
  await expect(window.locator('#back')).toBeEnabled()
  const afterToggleX = await window
    .locator('#sidebar-toggle')
    .evaluate((el) => el.getBoundingClientRect().left)
  expect(afterToggleX).toBe(beforeToggleX)

  // Reveal line stays a single 36px strip at narrow width.
  const revealHeight = await window
    .locator('#reveal')
    .evaluate((el) => el.getBoundingClientRect().height)
  expect(revealHeight).toBeLessThanOrEqual(40)

  // Editor focus mark is only its caret, never a box outline.
  await window.locator('#editor .cm-content').click()
  const outlineStyle = await window
    .locator('#editor .cm-content')
    .evaluate((el) => getComputedStyle(el).outlineStyle)
  expect(outlineStyle).toBe('none')

  // Back to Today dims the Back button again without hiding it.
  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect(window.locator('#back')).toBeVisible()
  await expect(window.locator('#back')).toBeDisabled()

  await app.close()
})
