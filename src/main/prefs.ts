/**
 * Light UI preferences: sidebar state and the recent Documents list.
 *
 * They live in userData beside the config, never in the Workspace (ADR 0001),
 * and a missing or corrupt file is simply the defaults.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseUiPrefs, type UiPrefs } from '../shared/api'

/** How many recent Documents the switcher and sidebar keep. */
export const RECENT_LIMIT = 10

export function defaultPrefs(): UiPrefs {
  return { sidebarCollapsed: true, focusRailCollapsed: false, recentDocuments: [] }
}

export interface PrefsStore {
  read(): UiPrefs
  write(prefs: UiPrefs): UiPrefs
}

export function createPrefsStore(file: string): PrefsStore {
  return {
    read() {
      try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
        const prefs = parseUiPrefs(parsed)
        return {
          sidebarCollapsed: prefs.sidebarCollapsed,
          focusRailCollapsed: prefs.focusRailCollapsed,
          recentDocuments: prefs.recentDocuments.slice(0, RECENT_LIMIT)
        }
      } catch {
        return defaultPrefs()
      }
    },

    write(prefs) {
      const bounded: UiPrefs = {
        sidebarCollapsed: prefs.sidebarCollapsed,
        focusRailCollapsed: prefs.focusRailCollapsed,
        recentDocuments: [...new Set(prefs.recentDocuments)].slice(0, RECENT_LIMIT)
      }

      try {
        mkdirSync(dirname(file), { recursive: true })
        const temporary = `${file}.tmp`
        writeFileSync(temporary, `${JSON.stringify(bounded, null, 2)}\n`, 'utf8')
        renameSync(temporary, file)
      } catch {
        // Prefs are a convenience; a read-only userData must not break writing.
      }

      return bounded
    }
  }
}
