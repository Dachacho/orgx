import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
}

/**
 * The app's own config file. Lives in userData, never inside the Workspace,
 * so a Workspace can be copied or synced without carrying app state.
 */
export function createConfigStore(configFile: string): ConfigStore {
  return {
    read() {
      try {
        const parsed: unknown = JSON.parse(readFileSync(configFile, 'utf8'))
        if (typeof parsed !== 'object' || parsed === null) return null
        if (!('workspacePath' in parsed)) return null
        const workspacePath = parsed.workspacePath
        return typeof workspacePath === 'string' && workspacePath.length > 0 ? workspacePath : null
      } catch {
        return null
      }
    },
    write(workspacePath) {
      mkdirSync(dirname(configFile), { recursive: true })
      writeFileSync(configFile, `${JSON.stringify({ workspacePath }, null, 2)}\n`, 'utf8')
    },
    clear() {
      rmSync(configFile, { force: true })
    }
  }
}
