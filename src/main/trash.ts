/**
 * Moving a topic Document to the OS Trash.
 *
 * The operation is deliberately reversible: `trashDocument` refuses anything
 * outside the Workspace, refuses Daily Documents, and refuses a missing file,
 * then hands the resolved path to the platform's Trash. Only after that single
 * step succeeds is the derived state (Index record and undo snapshot) pruned.
 *
 * `trashItem` is injected so the whole seam is testable without touching the
 * machine's real Trash, and so a headless test build can supply a fallback when
 * the OS Trash is unavailable.
 */

import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import type { TrashDocumentResult } from '../shared/api'
import { isDailyFilename, resolveDocumentTitle } from '../shared/filename'
import { assertInsideWorkspace, readDocumentSnapshot } from './atomic-save'

/** One filesystem move into the OS Trash (or a test substitute). */
export type TrashItem = (documentPath: string) => Promise<void>

/** The derived state that must forget a trashed Document. */
export interface TrashIndex {
  remove(documentPath: string): void
}

export interface TrashUndoStore {
  remove(documentPath: string): void
}

export interface TrashDocumentOptions {
  workspace: string
  documentPath: string
  /** The OS Trash. Injected so unit tests never touch the real one. */
  trashItem: TrashItem
  /** The Workspace Index, pruned after the file is safely in the Trash. */
  index?: TrashIndex
  /** The undo store, pruned after the file is safely in the Trash. */
  undoStore?: TrashUndoStore
}

/**
 * Move one topic Document to the Trash, then drop every derived trace of it.
 * A refusal is returned, never thrown, so the renderer can explain it on the
 * Reveal line; a genuine Trash failure still throws and changes nothing.
 */
export async function trashDocument(
  options: TrashDocumentOptions
): Promise<TrashDocumentResult> {
  let documentPath: string
  try {
    documentPath = assertInsideWorkspace(options.workspace, options.documentPath)
  } catch {
    return { kind: 'refused', reason: 'invalid' }
  }

  if (isDailyFilename(basename(documentPath))) {
    return { kind: 'refused', reason: 'daily' }
  }

  let isFile = false
  try {
    isFile = existsSync(documentPath) && statSync(documentPath).isFile()
  } catch {
    isFile = false
  }
  if (!isFile) return { kind: 'refused', reason: 'missing' }

  // Read the Title before the move: after it succeeds the file is gone from
  // the Workspace, and the Reveal line still names exactly what left.
  const snapshot = readDocumentSnapshot(documentPath)
  const title = resolveDocumentTitle(documentPath, snapshot.text)

  await options.trashItem(documentPath)

  options.index?.remove(documentPath)
  options.undoStore?.remove(documentPath)

  return { kind: 'trashed', documentPath, title }
}
