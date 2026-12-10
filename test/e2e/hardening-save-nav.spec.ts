import { expect, type ElectronApplication, type Page } from '@playwright/test'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import {
  FAST_POLL,
  editorText,
  open,
  readTextOrEmpty,
  rememberWorkspace,
  test,
  todayFile,
  typeInEditor,
  type Harness
} from './support'

/*
 * Track B (#19) E2E regressions: the save pipeline, undo integrity, conflict
 * recovery and navigation races. Each test drives the real Electron app and
 * asserts on disk bytes, because every one of these bugs ended in the wrong
 * bytes reaching the Workspace.
 */

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

const CONFLICT_COPY = / \(conflict \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}(?: \d+)?\)\.md$/

function dailyTitle(box: Harness): string {
  const name = todayFile(box.workspace).split(/[/\\]/).pop() ?? 'today.md'
  return name.replace(/\.md$/, '')
}

function conflictCopies(workspace: string): string[] {
  return readdirSync(workspace).filter((name) => CONFLICT_COPY.test(name))
}

function copyText(workspace: string, name: string): string {
  return readFileSync(join(workspace, name), 'utf8')
}

async function openSidebar(window: Page): Promise<void> {
  const sidebar = window.locator('#sidebar')
  if (await sidebar.isHidden()) await window.locator('#sidebar-toggle').click()
  await expect(sidebar).toBeVisible()
}

function sidebarRow(window: Page, title: string) {
  return window
    .locator('#sidebar-documents .sidebar-row')
    .filter({ hasText: new RegExp(`^${title}$`) })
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

/** A window focus is how the app notices an external change. */
async function reloadWhenClean(window: Page, text: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await window.evaluate(() => globalThis.dispatchEvent(new Event('focus')))
        return editorText(window)
      },
      FAST_POLL
    )
    .toContain(text)
}

function caretLine(page: Page): Promise<string> {
  return page.evaluate(() => {
    // `document` is not shadowed by the Playwright page argument.
    const selection = document.getSelection()
    const node = selection?.anchorNode
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest('.cm-line')?.textContent ?? ''
  })
}

/**
 * Replace `doc:write` with a main handler that writes the bytes immediately but
 * only answers after `delayMs`. That gives the renderer a genuine in-flight
 * save to race, with the bytes on disk exactly as the real handler would leave
 * them.
 */
async function delayWriteReplies(app: ElectronApplication, delayMs: number): Promise<void> {
  await app.evaluate(
    ({ ipcMain }, delay) => {
      const nodeProcess = process as unknown as {
        getBuiltinModule: (id: string) => unknown
      }
      const fs = nodeProcess.getBuiltinModule('node:fs') as typeof import('node:fs')
      const crypto = nodeProcess.getBuiltinModule('node:crypto') as typeof import('node:crypto')

      ipcMain.removeHandler('doc:write')
      ipcMain.handle(
        'doc:write',
        async (_event, documentPath: string, text: string) => {
          fs.writeFileSync(documentPath, text, 'utf8')
          const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex')
          await new Promise((resolve) => setTimeout(resolve, delay))
          return {
            kind: 'saved',
            documentPath,
            text,
            exists: true,
            mtimeMs: Date.now(),
            hash
          }
        }
      )
    },
    delayMs
  )
}

/** Make every write hang, so a dirty buffer never reaches disk during a test. */
async function stallWrites(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('doc:write')
    ipcMain.handle('doc:write', () => new Promise(() => {}))
  })
}

/**
 * Delay the write itself, not just its reply: the disk stays on the old bytes
 * while the renderer believes a save is in flight. That is the window in which
 * the switcher can capture Index offsets that are stale by the time it opens.
 */
async function delayWriting(app: ElectronApplication, delayMs: number): Promise<void> {
  await app.evaluate(
    ({ ipcMain }, delay) => {
      const nodeProcess = process as unknown as {
        getBuiltinModule: (id: string) => unknown
      }
      const fs = nodeProcess.getBuiltinModule('node:fs') as typeof import('node:fs')
      const crypto = nodeProcess.getBuiltinModule('node:crypto') as typeof import('node:crypto')
      const state = globalThis as unknown as { __orgxWriteLanded?: boolean }
      state.__orgxWriteLanded = false

      ipcMain.removeHandler('doc:write')
      ipcMain.handle(
        'doc:write',
        async (_event, documentPath: string, text: string) => {
          await new Promise((resolve) => setTimeout(resolve, delay))
          fs.writeFileSync(documentPath, text, 'utf8')
          state.__orgxWriteLanded = true
          const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex')
          return {
            kind: 'saved',
            documentPath,
            text,
            exists: true,
            mtimeMs: Date.now(),
            hash
          }
        }
      )
    },
    delayMs
  )
}

/** Wait until the delayed write has reached disk and its reply is on the way. */
async function waitForWriteLanded(app: ElectronApplication): Promise<void> {
  await expect
    .poll(
      () =>
        app.evaluate(
          () =>
            (globalThis as unknown as { __orgxWriteLanded?: boolean }).__orgxWriteLanded === true
        ),
      FAST_POLL
    )
    .toBe(true)
}

function seed(box: Harness, name: string, text: string): string {
  const path = join(box.workspace, name)
  writeFileSync(path, text, 'utf8')
  return path
}

test.describe('a Document removed on disk', () => {
  // Keep the typed words dirty in memory: they are the only copy once the
  // file disappears, and the debounce must not rescue them first.
  test.use({ timings: { saveDebounceMs: 5_000 } })

  test('offers only Save as copy, and the copy holds the dirty buffer', async ({ box }) => {
    const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
    const { app, window } = await open(box)

    await typeInEditor(window, 'only copy words')
    expect(readTextOrEmpty(today)).not.toContain('only copy words')

    unlinkSync(today)
    await expect
      .poll(
        async () => {
          await window.evaluate(() => globalThis.dispatchEvent(new Event('focus')))
          return window.locator('#banner').isVisible()
        },
        FAST_POLL
      )
      .toBe(true)

    await expect(window.locator('#banner')).toContainText('File removed on disk')
    await expect(window.locator('#banner [data-action="reload"]')).toBeHidden()
    await expect(window.locator('#banner [data-action="copy"]')).toBeVisible()

    await window.locator('#banner [data-action="copy"]').click()
    await expect(window.locator('#banner')).toBeHidden()

    await expect.poll(() => conflictCopies(box.workspace).length, FAST_POLL).toBe(1)
    const [copy] = conflictCopies(box.workspace)
    expect(copy).toBeDefined()
    expect(copyText(box.workspace, copy!)).toContain('only copy words')
    expect(existsSync(today)).toBe(false)

    await app.close()
  })

  test('closing without clicking copy still writes the words as a conflict copy', async ({
    box
  }) => {
    const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
    const { app, window } = await open(box)

    await typeInEditor(window, 'the words survive')
    expect(readTextOrEmpty(today)).not.toContain('the words survive')

    unlinkSync(today)
    await app.close()

    // The window is gone, but the words still became a file.
    await expect.poll(() => conflictCopies(box.workspace).length, FAST_POLL).toBe(1)
    const [copy] = conflictCopies(box.workspace)
    expect(copy).toBeDefined()
    expect(copyText(box.workspace, copy!)).toContain('the words survive')
    expect(existsSync(today)).toBe(false)
  })
})

test('a keystroke racing an in-flight save flushes the latest text without a bogus copy', async ({
  box
}) => {
  const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
  const { app, window } = await open(box)
  await delayWriteReplies(app, 1_500)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('V1')

  // Main has written T1 but has not answered yet: the save is genuinely in
  // flight while the next keystroke lands.
  await expect.poll(() => readTextOrEmpty(today), FAST_POLL).toContain('V1')
  await window.keyboard.type('V2')

  await app.close()

  // The close path must expect its own in-flight T1 stamp, not rewrite a
  // conflict against it, and must land the latest buffer.
  expect(readTextOrEmpty(today)).toBe('# Today\nV1V2')
  expect(conflictCopies(box.workspace)).toEqual([])

  const second = await open(box)
  expect(await editorText(second.window)).toContain('V1V2')
  expect(conflictCopies(box.workspace)).toEqual([])
  await second.app.close()
})

test('a genuine external edit during an in-flight save keeps its bytes and still gets a copy', async ({
  box
}) => {
  const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
  const { app, window } = await open(box)
  await delayWriteReplies(app, 1_500)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('V1')
  await expect.poll(() => readTextOrEmpty(today), FAST_POLL).toContain('V1')

  // Someone else writes while our T1 save is still unanswered.
  writeFileSync(today, 'their bytes\n', 'utf8')
  await window.keyboard.type('V2')

  await app.close()

  // The external bytes stay in the original; the buffer becomes a copy.
  expect(readTextOrEmpty(today)).toBe('their bytes\n')
  await expect.poll(() => conflictCopies(box.workspace).length, FAST_POLL).toBe(1)
  const [copy] = conflictCopies(box.workspace)
  expect(copy).toBeDefined()
  expect(copyText(box.workspace, copy!)).toContain('V1V2')
})

test('⌘[ never dedents the line and walks Back one Document per press', async ({ box }) => {
  seed(box, dailyTitle(box) + '.md', '# Today\n')
  seed(box, 'Alpha.md', '# Alpha\nalpha body\n')
  const betaSource = '  indented line\n# Beta\nbeta body\n'
  const beta = seed(box, 'Beta.md', betaSource)

  const { app, window } = await open(box)
  await openSidebar(window)

  await sidebarRow(window, 'Alpha').click()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await sidebarRow(window, 'Beta').click()
  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect.poll(() => editorText(window)).toContain('  indented line')

  await window
    .locator('#editor .cm-line')
    .filter({ hasText: /^ {2}indented line$/ })
    .click()

  const back = process.platform === 'darwin' ? 'Meta+BracketLeft' : 'Control+BracketLeft'

  await window.keyboard.press(back)
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  // The chord is Back only: no dedent ever reached the buffer or the file.
  expect(readFileSync(beta, 'utf8')).toBe(betaSource)

  await window.keyboard.press(back)
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  expect(readFileSync(beta, 'utf8')).toBe(betaSource)
  await app.close()
})

test('an external reload clears undo so ⌘Z and the next save keep the reloaded bytes', async ({
  box
}) => {
  const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
  const { app, window } = await open(box)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('before reload')
  await expect.poll(() => readTextOrEmpty(today), FAST_POLL).toContain('before reload')

  const external = '# Today\nexternal bytes\n'
  writeFileSync(today, external, 'utf8')
  await reloadWhenClean(window, 'external bytes')
  expect(await editorText(window)).not.toContain('before reload')

  // A stale pre-reload history would undo into these bytes here.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+z`)
  expect(await editorText(window)).not.toContain('before reload')
  expect(await editorText(window)).toContain('external bytes')

  // The next write is based on the reloaded bytes alone.
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type('AFTER')
  await expect
    .poll(() => readTextOrEmpty(today), FAST_POLL)
    .toBe('# Today\nexternal bytes\nAFTER')
  expect(readTextOrEmpty(today)).not.toContain('before reload')

  await app.close()
})

test.describe('undo after an external reload', () => {
  // Long enough to type, undo and let the reverted buffer save in one test.
  test.use({ timings: { saveDebounceMs: 1_000 } })

  test('a new edit is the only thing ⌘Z takes back, never a pre-reload edit', async ({ box }) => {
    const today = seed(box, dailyTitle(box) + '.md', '# Today\n')
    const { app, window } = await open(box)

    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(`${mod}+ArrowDown`)
    await window.keyboard.type('OLD EDIT')
    await expect.poll(() => readTextOrEmpty(today), FAST_POLL).toContain('OLD EDIT')

    const external = '# Today\nexternal bytes\n'
    writeFileSync(today, external, 'utf8')
    await reloadWhenClean(window, 'external bytes')

    // One new edit after the reload, then take it back.
    await window.locator('#editor .cm-content').click()
    await window.keyboard.press(`${mod}+ArrowDown`)
    await window.keyboard.type('NEW')
    expect(await editorText(window)).toContain('NEW')

    await window.keyboard.press(`${mod}+z`)
    expect(await editorText(window)).not.toContain('NEW')
    expect(await editorText(window)).toContain('external bytes')
    expect(await editorText(window)).not.toContain('OLD EDIT')

    // A second undo has nothing older to reach: pre-reload history is gone.
    await window.keyboard.press(`${mod}+z`)
    expect(await editorText(window)).toContain('external bytes')
    expect(await editorText(window)).not.toContain('OLD EDIT')

    await expect.poll(() => readTextOrEmpty(today), FAST_POLL).toBe(external)

    await app.close()
  })
})

test('leaving a re-entered Agenda for C keeps the earlier A back-stack entry', async ({ box }) => {
  seed(box, dailyTitle(box) + '.md', '# Today\n')
  seed(box, 'A.md', '# TODO Task A\n')
  seed(box, 'B.md', '# TODO Task B\n')
  seed(box, 'C.md', '# TODO Task C\n')

  const { app, window } = await open(box)
  await openSidebar(window)

  await sidebarRow(window, 'A').click()
  await expect(window.locator('#doc-title')).toHaveText('A')

  await window.keyboard.press(`${mod}+Shift+a`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await window.locator('.agenda-row').filter({ hasText: 'Task B' }).click()
  await expect(window.locator('#doc-title')).toHaveText('B')

  // Back to the Agenda: this re-entry pushed no return entry of its own.
  await window.keyboard.press('Escape')
  await expect(window.locator('#agenda-view')).toBeVisible()

  // Leave that Agenda for C through ordinary navigation, the path that used to
  // pop the unrelated A entry.
  await sidebarRow(window, 'C').click()
  await expect(window.locator('#doc-title')).toHaveText('C')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('B')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText('A')

  await app.close()
})

test('a dirty same-Document Node jump lands on the live heading, not the stale offset', async ({
  box
}) => {
  const today = seed(
    box,
    dailyTitle(box) + '.md',
    '# Alpha\nalpha body\n\n## Target\ntarget body\n'
  )
  const { app, window } = await open(box)

  // Keep every write hanging so the buffer stays dirty while the Index still
  // holds the offsets from the bytes on disk.
  await stallWrites(app)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowUp`)
  await window.keyboard.press('Enter')
  await expect.poll(() => editorText(window)).toContain('\n# Alpha')

  // The Index still believes Target starts where it did before the new blank
  // line; the jump must resolve the heading against the live buffer.
  await openBySwitcher(window, 'Target')

  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect.poll(() => caretLine(window)).toBe('## Target')
  expect(readFileSync(today, 'utf8')).toBe('# Alpha\nalpha body\n\n## Target\ntarget body\n')

  await app.close()
})

test.describe('a draft typed in must never be lost', () => {
  test('⌘⇧N → ⌘K → Esc → typing the body creates Untitled.md and keeps later keystrokes', async ({
    box
  }) => {
    const { app, window } = await open(box)
    const draftPath = join(box.workspace, 'Untitled.md')

    await window.keyboard.press(`${mod}+Shift+n`)
    await expect(window.locator('#doc-title')).toBeFocused()

    await window.keyboard.press(`${mod}+k`)
    await expect(window.locator('.overlay-input')).toBeFocused()
    await window.keyboard.press('Escape')
    await expect(window.locator('.overlay')).toHaveCount(0)

    await typeInEditor(window, 'body after overlay')
    await expect.poll(() => readTextOrEmpty(draftPath), FAST_POLL).toBe('body after overlay')

    // Typing that races the lazy create is still queued for the normal save.
    await typeInEditor(window, ' plus more')
    await expect.poll(() => readTextOrEmpty(draftPath), FAST_POLL).toBe(
      'body after overlay plus more'
    )

    await app.close()
  })

  test('⌘⇧N → ⌘⇧A leaves no empty Untitled.md and returns to the previous Document', async ({
    box
  }) => {
    seed(box, 'Alpha.md', '# Alpha\nalpha body\n')
    const { app, window } = await open(box)

    await window.keyboard.press(`${mod}+Shift+n`)
    await expect(window.locator('#doc-title')).toBeFocused()

    await window.keyboard.press(`${mod}+Shift+a`)
    await expect(window.locator('#agenda-view')).toBeVisible()

    await window.keyboard.press('Escape')
    await expect(window.locator('#agenda-view')).toBeHidden()
    await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

    // No stray async commit may create the empty draft after the fact.
    await window.waitForTimeout(300)
    expect(existsSync(join(box.workspace, 'Untitled.md'))).toBe(false)

    await app.close()
  })

  test('⌘⇧N → clicking a sidebar Document leaves no empty Untitled.md', async ({ box }) => {
    seed(box, 'Alpha.md', '# Alpha\nalpha body\n')
    const { app, window } = await open(box)

    await window.keyboard.press(`${mod}+Shift+n`)
    await expect(window.locator('#doc-title')).toBeFocused()

    await openSidebar(window)
    await sidebarRow(window, 'Alpha').click()
    await expect(window.locator('#doc-title')).toHaveText('Alpha')

    await window.waitForTimeout(300)
    expect(existsSync(join(box.workspace, 'Untitled.md'))).toBe(false)

    await app.close()
  })
})

test('a same-Document jump whose autosave lands while ⌘K is open still uses the live heading', async ({
  box
}) => {
  seed(box, dailyTitle(box) + '.md', '# Alpha\nalpha body\n\n## Target\ntarget body\n')
  const { app, window } = await open(box)

  // The write waits, so the Index (and the switcher) captures the pre-edit
  // offsets while the save is in flight.
  await delayWriting(app, 700)

  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(`${mod}+ArrowUp`)
  await window.keyboard.press('Enter')
  await expect.poll(() => editorText(window)).toContain('\n# Alpha')

  await window.keyboard.press(`${mod}+k`)
  await expect(window.locator('.overlay-input')).toBeFocused()

  // Let the save finish while the switcher is open: `isDirty()` is now false,
  // but the captured rows still point at the old offsets.
  await waitForWriteLanded(app)

  await window.locator('.overlay-input').fill('Target')
  await expect(window.locator('.overlay-row').filter({ hasText: 'Target' }).first()).toBeVisible()
  await window.keyboard.press('Enter')

  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))
  await expect.poll(() => caretLine(window)).toBe('## Target')
  expect(readTextOrEmpty(join(box.workspace, dailyTitle(box) + '.md'))).toContain('\n# Alpha')

  await app.close()
})

test.describe('missing Workspace notice', () => {
  function missingWorkspace(box: Harness): string {
    const elsewhere = join(box.root, 'workspace-elsewhere')
    mkdirSync(elsewhere)
    rememberWorkspace(box, join(box.root, 'deleted-folder'))
    return elsewhere
  }

  test('stays visible at launch, then hides on the first keystroke', async ({ box }) => {
    const elsewhere = missingWorkspace(box)
    const { app, window } = await open(box, elsewhere)

    // ticket-01's initial-visibility assertion still holds.
    await expect(window.locator('#notice')).toBeVisible()
    await expect(window.locator('#notice')).toHaveText(/can.t find your workspace/i)

    await window.keyboard.press('x')
    await expect(window.locator('#notice')).toBeHidden()

    await expect
      .poll(() => readdirSync(elsewhere), FAST_POLL)
      .toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\.md$/)])

    await app.close()
  })

  test('can be dismissed by clicking it', async ({ box }) => {
    const elsewhere = missingWorkspace(box)
    const { app, window } = await open(box, elsewhere)

    await expect(window.locator('#notice')).toBeVisible()
    // The notice sits under the drag strip, so send the click straight to it
    // rather than fight pointer interception.
    await window.locator('#notice').dispatchEvent('click')
    await expect(window.locator('#notice')).toBeHidden()

    // The recovered Workspace is still fully usable afterwards.
    await typeInEditor(window, 'after dismissal')
    await expect
      .poll(() => readTextOrEmpty(todayFile(elsewhere)), FAST_POLL)
      .toContain('after dismissal')

    await app.close()
  })
})

test('an IME Escape never navigates Back, while a real Escape still does', async ({ box }) => {
  seed(box, dailyTitle(box) + '.md', '# Today\n')
  seed(box, 'Alpha.md', '# Alpha\nalpha body\n')

  const { app, window } = await open(box)
  await openBySwitcher(window, 'Alpha')
  await expect(window.locator('#doc-title')).toHaveText('Alpha')
  await expect(window.locator('#back')).toBeEnabled()

  await window.evaluate(() => {
    const composing = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      isComposing: true,
      bubbles: true,
      cancelable: true
    })
    document.dispatchEvent(composing)

    // The legacy IME path: keyCode 229 without isComposing.
    const legacy = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true
    })
    Object.defineProperty(legacy, 'keyCode', { value: 229 })
    document.dispatchEvent(legacy)
  })

  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  await window.keyboard.press('Escape')
  await expect(window.locator('#doc-title')).toHaveText(dailyTitle(box))

  await app.close()
})

test('a rejected rename reverts the Title, reports the error, and queued navigation completes', async ({
  box
}) => {
  seed(box, 'Alpha.md', '# Alpha\nalpha body\n')
  seed(box, 'Beta.md', '# Beta\nbeta body\n')

  const { app, window } = await open(box)
  await openSidebar(window)
  await sidebarRow(window, 'Alpha').click()
  await expect(window.locator('#doc-title')).toHaveText('Alpha')

  // A filesystem rename failure is the case the Title used to lie about: the
  // IPC call rejects rather than returning a refusal.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('doc:rename')
    ipcMain.handle('doc:rename', async () => {
      throw new Error('EACCES: permission denied')
    })
  })

  const title = window.locator('#doc-title')
  await title.click()
  await window.keyboard.press(`${mod}+a`)
  await window.keyboard.type('Renamed')
  await window.keyboard.press('Enter')

  await expect(title).toHaveText('Alpha')
  await expect(window.locator('#doc-title-error')).toBeVisible()
  await expect(window.locator('#doc-title-error')).toContainText(/Could not rename/i)
  await expect(window.locator('#reveal')).toContainText(/Could not rename/i)

  // Type a new Title, then navigate away immediately. The failed rename must
  // not swallow the navigation that was waiting on the Title to settle.
  await title.click()
  await window.keyboard.press(`${mod}+a`)
  await window.keyboard.type('Renamed again')
  await sidebarRow(window, 'Beta').click()

  await expect(window.locator('#doc-title')).toHaveText('Beta')
  await expect.poll(() => editorText(window)).toContain('beta body')

  await app.close()
})
