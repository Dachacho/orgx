/**
 * The first-run welcome Document.
 *
 * It is an ordinary `welcome.md` in the Workspace root: no modal, no tour, no
 * special styling. Whether a Workspace has been welcomed is remembered in
 * userData's config, never by a hidden file in the Workspace (ADR 0001), so a
 * Workspace copied to another machine carries only the user's Documents.
 */

import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatDay, type ConfigStore } from './workspace'

export const WELCOME_FILENAME = 'welcome.md'

/** A real, editable outline that names the app's first-cut features. */
export function welcomeText(now: Date): string {
  const deadline = formatDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))

  return `# Welcome to orgx

This Document is a plain Markdown outline: every heading is a Node, and the text beneath it belongs to that Node.
⌘N captures a thought into today's Daily Document; ⌘K switches Documents. Both work from anywhere.

## Start here

Write on any line and orgx saves it. Links like [[welcome#Try a Task]] jump between Nodes and Documents.

## TODO Try a Task
deadline:: ${deadline}

Click the badge or press ⌘↵ to mark it DONE; ⌘D changes the deadline.
`
}

/** True when the Workspace root already holds at least one Markdown Document. */
export function hasDocuments(workspace: string): boolean {
  try {
    return readdirSync(workspace, { withFileTypes: true }).some(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md')
    )
  } catch {
    return false
  }
}

export interface WelcomeOptions {
  /**
   * True only on a genuinely cold launch. An existing Workspace reopened after
   * an upgrade is a returning user and must not gain a Document they did not
   * write.
   */
  firstLaunch: boolean
  now?: Date
}

/**
 * Create `welcome.md` once, for a brand-new Workspace. The welcomed state is
 * recorded even when no file is written, so a later launch can never decide to
 * welcome the same Workspace again.
 */
export function ensureWelcomeDocument(
  configStore: ConfigStore,
  workspace: string,
  options: WelcomeOptions
): boolean {
  if (configStore.isWelcomed(workspace)) return false

  if (!options.firstLaunch || hasDocuments(workspace)) {
    configStore.markWelcomed(workspace)
    return false
  }

  let created = false
  try {
    mkdirSync(workspace, { recursive: true })
    writeFileSync(join(workspace, WELCOME_FILENAME), welcomeText(options.now ?? new Date()), 'utf8')
    created = true
  } catch {
    // A Workspace that cannot take the file is still usable: the editor opens
    // on today's Daily Document, exactly as it did before. Remember the
    // attempt so the next launch does not retry behind the user's back.
  }

  configStore.markWelcomed(workspace)
  return created
}
