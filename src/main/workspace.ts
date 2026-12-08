import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The local calendar day, as the writer experiences it. */
export function formatDay(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** `YYYY-MM-DD.md` at the workspace root. */
export function resolveDailyDocument(workspaceRoot: string, now: Date): string {
  return join(workspaceRoot, `${formatDay(now)}.md`)
}

export interface ConfigStore {
  /** The remembered Workspace, or null when there is none readable. */
  read(): string | null
  write(workspacePath: string): void
  clear(): void
  /** True once the Workspace has been offered the first-run welcome. */
  isWelcomed(workspacePath: string): boolean
  markWelcomed(workspacePath: string): void
}

/** The part of config.json this module owns, read from untrusted JSON. */
interface RawConfig {
  workspacePath: string | null
  welcomedWorkspaces: string[]
}

function readRaw(configFile: string): RawConfig {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(configFile, 'utf8'))
  } catch {
    return { workspacePath: null, welcomedWorkspaces: [] }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { workspacePath: null, welcomedWorkspaces: [] }
  }

  const record = parsed as Record<string, unknown>
  const workspacePath =
    typeof record.workspacePath === 'string' && record.workspacePath.length > 0
      ? record.workspacePath
      : null
  const welcomedWorkspaces = Array.isArray(record.welcomedWorkspaces)
    ? record.welcomedWorkspaces.filter((path): path is string => typeof path === 'string')
    : []

  return { workspacePath, welcomedWorkspaces }
}

let tmpCounter = 0

function writeRaw(configFile: string, raw: RawConfig): void {
  mkdirSync(dirname(configFile), { recursive: true })

  const payload: Record<string, unknown> = {}
  if (raw.workspacePath !== null) payload.workspacePath = raw.workspacePath
  if (raw.welcomedWorkspaces.length > 0) {
    payload.welcomedWorkspaces = [...new Set(raw.welcomedWorkspaces)]
  }

  // Write beside the config and rename over it, so a crash mid-write cannot
  // leave a half-written file where the remembered Workspace used to be. A
  // unique temp name keeps two writers from racing on the same temp file.
  const temporary = `${configFile}.${process.pid}.${tmpCounter++}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    renameSync(temporary, configFile)
  } catch (error) {
    try {
      rmSync(temporary, { force: true })
    } catch {
      // Cleanup is best effort; the original write error is what matters.
    }
    throw error
  }
}

/**
 * The app's own config file. Lives in userData, never inside the Workspace,
 * so a Workspace can be copied or synced without carrying app state.
 */
export function createConfigStore(configFile: string): ConfigStore {
  return {
    read() {
      return readRaw(configFile).workspacePath
    },
    write(workspacePath) {
      // Keep the welcomed list: picking a Workspace again is not a first run.
      writeRaw(configFile, { ...readRaw(configFile), workspacePath })
    },
    clear() {
      rmSync(configFile, { force: true })
    },
    isWelcomed(workspacePath) {
      return readRaw(configFile).welcomedWorkspaces.includes(workspacePath)
    },
    markWelcomed(workspacePath) {
      const raw = readRaw(configFile)
      if (raw.welcomedWorkspaces.includes(workspacePath)) return
      writeRaw(configFile, {
        ...raw,
        welcomedWorkspaces: [...raw.welcomedWorkspaces, workspacePath]
      })
    }
  }
}
