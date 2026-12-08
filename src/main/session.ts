import { app, dialog } from 'electron'
import { accessSync, appendFileSync, constants, existsSync, statSync } from 'node:fs'
import type { ConfigStore } from './workspace'
import { resolveDailyDocument } from './workspace'

/** What this launch opened. */
export interface OpenedWorkspace {
  workspace: string
  documentPath: string
  exists: boolean
}

/** What the config file remembered, as the three cases the app can act on. */
export type StoredWorkspace =
  | { kind: 'cold' }
  | { kind: 'missing'; notice: string }
  | { kind: 'warm'; path: string }

/** Test hooks must not be reachable from a shipped build. */
const testHooks = !app.isPackaged

export const MISSING_WORKSPACE_NOTICE =
  "We can't find your workspace folder. It may have been moved or deleted. Choose it again."

/**
 * A remembered path is only warm when it is still a folder this user can open.
 * A regular file or an unreadable folder would make bootstrap() throw, leaving
 * a fatal notice with no way back to the picker.
 */
function isUsableWorkspace(stored: string): boolean {
  try {
    if (!statSync(stored).isDirectory()) return false
    accessSync(stored, constants.R_OK | constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function inspectStoredWorkspace(configStore: ConfigStore): StoredWorkspace {
  const stored = configStore.read()
  if (stored === null) return { kind: 'cold' }

  if (!isUsableWorkspace(stored)) {
    configStore.clear()
    return { kind: 'missing', notice: MISSING_WORKSPACE_NOTICE }
  }

  return { kind: 'warm', path: stored }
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
  return { workspace, documentPath, exists: existsSync(documentPath) }
}
