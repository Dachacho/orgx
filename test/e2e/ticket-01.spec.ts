import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanEnv } from '../../scripts/env.mjs'

type Harness = {
  root: string
  workspace: string
  userData: string
  pickLog: string
}

function harness(): Harness {
  const root = mkdtempSync(join(tmpdir(), 'orgx-e2e-'))
  const workspace = join(root, 'workspace')
  mkdirSync(workspace)
  return {
    root,
    workspace,
    userData: join(root, 'user-data'),
    pickLog: join(root, 'pick.log')
  }
}

function launch(box: Harness, workspace: string = box.workspace): Promise<ElectronApplication> {
  const env = cleanEnv({
    ...process.env,
    ORGX_USER_DATA: box.userData,
    ORGX_WORKSPACE_DIR: workspace,
    ORGX_PICK_LOG: box.pickLog,
    ORGX_TEST_UNFOCUSED: '1',
    ORGX_HEADLESS: '1'
  })

  return electron.launch({
    args: [
      '.',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ],
    env
  })
}

function todayFile(workspace: string): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return join(workspace, `${now.getFullYear()}-${month}-${day}.md`)
}

function countLines(file: string): number {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).length
  } catch {
    return 0
  }
}

async function open(box: Harness, workspace: string = box.workspace) {
  const app = await launch(box, workspace)
  const window = await app.firstWindow()
  await window.waitForSelector('#app[data-ready="true"]')
  return { app, window }
}

const boxes: Harness[] = []
test.afterEach(() => {
  for (const box of boxes.splice(0)) rmSync(box.root, { recursive: true, force: true })
})

test('first launch asks for a folder and opens today with the caret live', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)

  expect(await window.evaluate(() => document.activeElement?.id)).toBe('editor')
  expect(countLines(box.pickLog)).toBe(1)
  expect(readdirSync(box.workspace)).toEqual([])
  expect(await window.locator('#editor').inputValue()).toBe('')

  // Nothing else: one window, no dialog, no copy.
  expect(app.windows()).toHaveLength(1)
  expect(await window.evaluate(() => document.querySelectorAll('dialog,[role=dialog]').length)).toBe(0)
  expect((await window.evaluate(() => document.body.innerText)).trim()).toBe('')

  await app.close()
})

test('the first keystroke creates the document, not the launch', async () => {
  const box = harness()
  boxes.push(box)

  const { app, window } = await open(box)
  expect(readdirSync(box.workspace)).toEqual([])

  await window.locator('#editor').type('the first line')
  await expect.poll(() => readFileSync(todayFile(box.workspace), 'utf8')).toContain('the first line')

  await app.close()
})

test('second launch reopens the workspace and the document without a picker', async () => {
  const box = harness()
  boxes.push(box)

  const first = await open(box)
  await first.window.locator('#editor').type('kept across launches')
  await expect
    .poll(() => readFileSync(todayFile(box.workspace), 'utf8'))
    .toContain('kept across launches')
  await first.app.close()

  const second = await open(box)

  expect(countLines(box.pickLog)).toBe(1)
  expect(await second.window.locator('#editor').inputValue()).toBe('kept across launches')
  expect(await second.window.evaluate(() => document.activeElement?.id)).toBe('editor')

  await second.app.close()
})

test('a moved workspace produces a plain message and asks again instead of crashing', async () => {
  const box = harness()
  boxes.push(box)
  const elsewhere = join(box.root, 'workspace-elsewhere')
  mkdirSync(elsewhere)

  mkdirSync(box.userData, { recursive: true })
  writeFileSync(
    join(box.userData, 'config.json'),
    JSON.stringify({ workspacePath: join(box.root, 'deleted-folder') })
  )

  const { app, window } = await open(box, elsewhere)

  await expect(window.locator('#notice')).toHaveText(/can.t find your workspace/i)
  expect(countLines(box.pickLog)).toBe(1)

  await window.locator('#editor').type('recovered')
  await expect
    .poll(() => readdirSync(elsewhere))
    .toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\.md$/)])

  await app.close()
})
