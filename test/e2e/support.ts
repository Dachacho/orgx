import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanEnv } from '../../scripts/env.mjs'

export interface Harness {
  root: string
  workspace: string
  userData: string
  pickLog: string
}

export function harness(): Harness {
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

export function launch(
  box: Harness,
  workspace: string = box.workspace
): Promise<ElectronApplication> {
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
  return window
    .locator('#editor .cm-line')
    .evaluateAll((lines) => lines.map((line) => line.textContent ?? '').join('\n'))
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

/** Remove every temporary harness a spec created. */
export function cleanupBoxes(boxes: Harness[]): void {
  for (const box of boxes.splice(0)) rmSync(box.root, { recursive: true, force: true })
}
