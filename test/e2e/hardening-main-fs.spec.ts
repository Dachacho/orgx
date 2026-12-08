import { expect } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FAST_POLL,
  countLines,
  open,
  rememberWorkspace,
  test,
  typeInEditor,
  type Harness
} from './support'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function cacheFile(box: Harness): string {
  return join(box.userData, 'index.json')
}

test('a semantically damaged index.json is rebuilt instead of breaking ⌘K and the Agenda', async ({
  box
}) => {
  writeFileSync(
    join(box.workspace, 'Notes.md'),
    '# Notes\n\n## TODO ship it\ndeadline:: 2030-01-01\n',
    'utf8'
  )

  const first = await open(box)
  // The first launch writes the Index cache for the Document it just scanned.
  await expect.poll(() => existsSync(cacheFile(box)), FAST_POLL).toBe(true)
  await first.app.close()

  // Keep the document's mtimeMs and size fields honest so a shallow validator
  // would happily reuse the cache: only `nodes` is semantically damaged.
  const payload = JSON.parse(readFileSync(cacheFile(box), 'utf8')) as {
    documents: Array<Record<string, unknown>>
  }
  payload.documents = payload.documents.map((document) => ({ ...document, nodes: [{}] }))
  writeFileSync(cacheFile(box), JSON.stringify(payload))

  const { app, window } = await open(box)

  // ⌘K reads the Index's switcher rows: nodes: [{}] used to crash it.
  await window.keyboard.press(`${mod}+k`)
  const overlay = window.locator('.overlay')
  await expect(overlay).toBeVisible()
  await window.locator('.overlay-input').fill('Notes')
  await expect(window.locator('.overlay-row').filter({ hasText: 'Notes' }).first()).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)

  // The Agenda sorts the same Nodes: a damaged cache hid the Task forever.
  await window.keyboard.press(`${mod}+Shift+A`)
  await expect(window.locator('#agenda-view')).toBeVisible()
  await expect(window.locator('#agenda-sections')).toContainText('ship it')

  await app.close()
})

test('a remembered Workspace replaced by a file falls back to the picker', async ({ box }) => {
  const replacement = join(box.root, 'not-a-folder')
  writeFileSync(replacement, 'a regular file where a folder used to be\n')
  const elsewhere = join(box.root, 'workspace-elsewhere')
  mkdirSync(elsewhere)
  rememberWorkspace(box, replacement)

  const { app, window } = await open(box, elsewhere)

  // The bricked path is reported the same way a moved folder is, and the
  // picker runs instead of leaving the app on a fatal notice.
  await expect(window.locator('#notice')).toHaveText(/can.t find your workspace/i)
  expect(countLines(box.pickLog)).toBe(1)

  await typeInEditor(window, 'recovered')
  await expect
    .poll(() => readdirSync(elsewhere), FAST_POLL)
    .toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\.md$/)])

  await app.close()
})

test.describe('first run', () => {
  test.use({ firstRun: true })

  test('a welcome.md symlink is never written through to its target', async ({ box }) => {
    const outside = join(box.root, 'outside.md')
    const outsideText = '# Outside\n\nthis must survive first launch\n'
    writeFileSync(outside, outsideText, 'utf8')
    symlinkSync(outside, join(box.workspace, 'welcome.md'))

    const { app } = await open(box)

    // `welcome.md` exists only as a symlink: following it would truncate a
    // file outside the Workspace. First launch must leave it byte-identical.
    expect(readFileSync(outside, 'utf8')).toBe(outsideText)
    expect(existsSync(join(box.workspace, 'welcome.md'))).toBe(true)

    await app.close()
  })
})
