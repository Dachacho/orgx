import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanEnv } from '../../scripts/env.mjs'

/** The save clock an E2E test runs on unless it asks for the real one. */
export const FAST_TIMER_MS = 20

export interface HarnessOptions {
  /** Conflict-timing tests opt back into the production 500 ms debounce. */
  saveDebounceMs?: number
  undoSaveDelayMs?: number
  /**
   * A brand-new install with no remembered Workspace. Most tests want the
   * opposite: a returning user whose Workspace already has its welcome behind
   * it, so the fixture stays exactly the Documents the test seeded.
   */
  firstRun?: boolean
}

export interface Harness {
  root: string
  workspace: string
  userData: string
  pickLog: string
  /** Where a test build records external URL dispatches instead of opening one. */
  externalUrlLog: string
  /** Where a test build moves a trashed Document instead of the real OS Trash. */
  trashDir: string
  saveDebounceMs: number
  undoSaveDelayMs: number
}

export function harness(options: HarnessOptions = {}): Harness {
  const root = mkdtempSync(join(tmpdir(), 'orgx-e2e-'))
  const workspace = join(root, 'workspace')
  const userData = join(root, 'user-data')
  mkdirSync(workspace)

  // No remembered `workspacePath`, so the picker still runs on a cold launch,
  // but this Workspace is already welcomed: the fixture is a returning user.
  if (options.firstRun !== true) {
    mkdirSync(userData, { recursive: true })
    writeFileSync(join(userData, 'config.json'), JSON.stringify({ welcomedWorkspaces: [workspace] }))
  }

  return {
    root,
    workspace,
    userData,
    pickLog: join(root, 'pick.log'),
    externalUrlLog: join(root, 'external-urls.log'),
    trashDir: join(root, 'trash'),
    saveDebounceMs: options.saveDebounceMs ?? FAST_TIMER_MS,
    undoSaveDelayMs: options.undoSaveDelayMs ?? FAST_TIMER_MS
  }
}

/**
 * A per-test sandbox, torn down after the test whatever it does. Playwright
 * creates one per test even with `fullyParallel`, so no spec needs a module
 * level list shared by workers.
 */
export const test = base.extend<{ box: Harness; timings: HarnessOptions; firstRun: boolean }>({
  timings: [{}, { option: true }],
  firstRun: [false, { option: true }],
  box: async ({ timings, firstRun }, use) => {
    const box = harness({ ...timings, firstRun })
    try {
      await use(box)
    } finally {
      rmSync(box.root, { recursive: true, force: true })
    }
  }
})

/**
 * Fast polling for disk-save assertions. Playwright's default backoff starts
 * at 100 ms and climbs to a full second, which dwarfs a 20 ms debounce.
 */
export const FAST_POLL: { intervals: number[] } = { intervals: [20, 50, 100] }

export function launch(
  box: Harness,
  workspace: string = box.workspace
): Promise<ElectronApplication> {
  const env = cleanEnv({
    ...process.env,
    ORGX_USER_DATA: box.userData,
    ORGX_WORKSPACE_DIR: workspace,
    ORGX_PICK_LOG: box.pickLog,
    ORGX_EXTERNAL_URL_LOG: box.externalUrlLog,
    ORGX_TRASH_DIR: box.trashDir,
    ORGX_TEST_UNFOCUSED: '1',
    ORGX_HEADLESS: '1',
    ORGX_SAVE_DEBOUNCE_MS: String(box.saveDebounceMs),
    ORGX_UNDO_SAVE_DELAY_MS: String(box.undoSaveDelayMs)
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

export function todayFile(workspace: string): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return join(workspace, `${now.getFullYear()}-${month}-${day}.md`)
}

/** A local calendar day offset, built without parsing `YYYY-MM-DD` as UTC. */
export function isoDay(offset: number): string {
  const now = new Date()
  const base =
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) + offset * 24 * 60 * 60 * 1000
  const day = new Date(base)
  const month = String(day.getUTCMonth() + 1).padStart(2, '0')
  const date = String(day.getUTCDate()).padStart(2, '0')
  return `${day.getUTCFullYear()}-${month}-${date}`
}

export function countLines(file: string): number {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).length
  } catch {
    return 0
  }
}

/**
 * A Document's text, or '' while its debounced save has not created the file
 * yet. Polling a path that may not exist is a timing detail, not a failed
 * assertion.
 */
export function readTextOrEmpty(file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export async function open(
  box: Harness,
  workspace: string = box.workspace
): Promise<{ app: ElectronApplication; window: Page }> {
  const app = await launch(box, workspace)
  const window = await app.firstWindow()
  await window.waitForSelector('#app[data-ready="true"]')
  return { app, window }
}

/** The buffer as CodeMirror renders it, one line per editor line. */
export function editorText(window: Page): Promise<string> {
  return window.locator('#editor .cm-line').evaluateAll((lines) =>
    lines
      .map((line) => {
        const copy = line.cloneNode(true) as HTMLElement
        for (const placeholder of copy.querySelectorAll('.cm-placeholder')) {
          placeholder.remove()
        }
        return copy.textContent ?? ''
      })
      .join('\n')
  )
}

/** Focus the editor, go to the end of the buffer, and type. */
export async function typeInEditor(window: Page, text: string): Promise<void> {
  await window.locator('#editor .cm-content').click()
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')

  const lines = text.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) await window.keyboard.press('Enter')
    if (lines[index] !== '') await window.keyboard.type(lines[index]!)
  }
}

/** Write the remembered workspace config directly, as a previous launch would have. */
export function rememberWorkspace(box: Harness, path: string): void {
  mkdirSync(box.userData, { recursive: true })
  writeFileSync(join(box.userData, 'config.json'), JSON.stringify({ workspacePath: path }))
}
