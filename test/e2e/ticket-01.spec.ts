import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type Harness = {
  root: string
  workspace: string
  userData: string
  pickLog: string
  startupLog: string
}

function harness(): Harness {
  const root = mkdtempSync(join(tmpdir(), 'orgx-e2e-'))
  const workspace = join(root, 'workspace')
  mkdirSync(workspace)
  return {
    root,
    workspace,
    userData: join(root, 'user-data'),
    pickLog: join(root, 'pick.log'),
    startupLog: join(root, 'startup.log')
  }
}

function launch(box: Harness, workspace: string = box.workspace): Promise<ElectronApplication> {
  // Some shells export ELECTRON_RUN_AS_NODE, which turns Electron into plain Node
  // and rejects the debugging flags Playwright passes.
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key === 'ELECTRON_RUN_AS_NODE' || value === undefined) continue
    env[key] = value
  }

  return electron.launch({
    args: [
      '.',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ],
    env: {
      ...env,
      ORGX_USER_DATA: box.userData,
      ORGX_WORKSPACE_DIR: workspace,
      ORGX_PICK_LOG: box.pickLog,
      ORGX_STARTUP_LOG: box.startupLog,
      ORGX_TEST_UNFOCUSED: '1',
      ORGX_HEADLESS: '1'
    }
  })
}

function todayFile(workspace: string): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return join(workspace, `${now.getFullYear()}-${month}-${day}.md`)
}

function pickCount(box: Harness): number {
  try {
    return readFileSync(box.pickLog, 'utf8').split('\n').filter(Boolean).length
  } catch {
    return 0
  }
}

function startupRuns(box: Harness): number {
  try {
    return readFileSync(box.startupLog, 'utf8').split('\n').filter(Boolean).length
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
  expect(pickCount(box)).toBe(1)
  expect(readdirSync(box.workspace)).toEqual([])
  expect(await window.locator('#editor').inputValue()).toBe('')

  // Nothing else: no tour, no modal, no copy.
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

  expect(pickCount(box)).toBe(1)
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
  expect(pickCount(box)).toBe(1)

  await window.locator('#editor').type('recovered')
  await expect
    .poll(() => readdirSync(elsewhere))
    .toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\.md$/)])

  await app.close()
})

test('a warm launch records its startup timings without blocking typing', async () => {
  const box = harness()
  boxes.push(box)

  const cold = await open(box)
  await expect.poll(() => startupRuns(box)).toBe(1)
  await cold.app.close()

  const warm = await open(box)
  await expect.poll(() => startupRuns(box)).toBe(2)
  await warm.app.close()

  const runs = readFileSync(box.startupLog, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { processStart: number; windowVisible: number; editable: number })
  const latest = runs.at(-1)!

  // The 500ms/1s budget is asserted by `npm run check:startup`, which launches
  // the built app without Playwright's debugger attached; that instrumentation
  // adds ~240ms to startup and would make this measurement dishonest.
  console.log('startup timings (ms):', latest)
  expect(latest.windowVisible).toBeGreaterThan(latest.processStart)
  expect(latest.editable).toBeGreaterThanOrEqual(latest.windowVisible)
})
