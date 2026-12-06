import { app, dialog } from 'electron'
import { appendFileSync, existsSync } from 'node:fs'
import type { ConfigStore } from './workspace'
import { resolveDailyDocument } from './workspace'

/** What this launch opened. */
export interface OpenedWorkspace {
  workspace: string
  documentPath: string
  exists: boolean
  notice: string | null
}

/** Test hooks must not be reachable from a shipped build. */
const testHooks = !app.isPackaged

export const MISSING_WORKSPACE_NOTICE =
  "We can't find your workspace folder. It may have been moved or deleted. Choose it again."

export function inspectStoredWorkspace(configStore: ConfigStore): {
  workspace: string | null
  notice: string | null
} {
  const stored = configStore.read()
  if (stored === null) return { workspace: null, notice: null }

  if (!existsSync(stored)) {
    configStore.clear()
    return { workspace: null, notice: MISSING_WORKSPACE_NOTICE }
  }

  return { workspace: stored, notice: null }
}

export async function pickWorkspace(): Promise<string | null> {
  if (testHooks) {
    const pickLog = process.env.ORGX_PICK_LOG
    if (pickLog) appendFileSync(pickLog, `${Date.now()}\n`)

    const stubbed = process.env.ORGX_WORKSPACE_DIR
    if (stubbed) return existsSync(stubbed) ? stubbed : null
  }

  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Choose a folder for your writing',
    buttonLabel: 'Use this folder',
    properties: ['openDirectory', 'createDirectory']
  })
  if (canceled) return null
  return filePaths[0] ?? null
}

export function openWorkspace(workspace: string): OpenedWorkspace {
  const documentPath = resolveDailyDocument(workspace, new Date())
  return { workspace, documentPath, exists: existsSync(documentPath), notice: null }
}
