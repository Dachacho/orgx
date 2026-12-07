/**
 * Creating and renaming Documents at the Workspace root.
 *
 * Both operations are filesystem-first and use one atomic step: creation writes
 * a new file, renaming is a single `rename`. Nothing here overwrites an
 * existing Document, so an accidental collision can never lose words.
 */

import { existsSync, renameSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { CreateDocumentResult, RenameDocumentResult } from '../shared/api'
import { isDailyFilename, sanitizeTitle, titleFromFilename, uniqueDocumentTitle } from '../shared/filename'
import {
  assertInsideWorkspace,
  readDocumentSnapshot,
  stampOfSnapshot,
  writeDocumentAtomically
} from './atomic-save'

/** `<title>.md` at the Workspace root. */
function pathFor(workspace: string, title: string): string {
  return assertInsideWorkspace(workspace, join(workspace, `${title}.md`))
}

/**
 * A blank title becomes `Untitled`, `Untitled 2`, … An exact existing title
 * opens that Document when there is nothing to write; a buffer with words gets
 * a numbered sibling instead of clobbering what is already there.
 */
export function createDocument(
  workspace: string,
  rawTitle: string,
  text: string
): CreateDocumentResult {
  const exists = (filename: string): boolean => existsSync(join(workspace, filename))
  const requested = sanitizeTitle(rawTitle)

  if (requested === '') {
    const title = uniqueDocumentTitle('', exists)
    const documentPath = pathFor(workspace, title)
    writeDocumentAtomically(documentPath, text)
    return {
      kind: 'created',
      documentPath,
      title,
      stamp: stampOfSnapshot(readDocumentSnapshot(documentPath))
    }
  }

  const exactPath = pathFor(workspace, requested)
  if (existsSync(exactPath) && text === '') {
    return {
      kind: 'existing',
      documentPath: exactPath,
      title: requested,
      stamp: stampOfSnapshot(readDocumentSnapshot(exactPath))
    }
  }

  const title =
    existsSync(exactPath) && text !== '' ? uniqueDocumentTitle(requested, exists) : requested
  const documentPath = pathFor(workspace, title)
  writeDocumentAtomically(documentPath, text)

  return {
    kind: 'created',
    documentPath,
    title,
    stamp: stampOfSnapshot(readDocumentSnapshot(documentPath))
  }
}

/**
 * Rename once, on commit. A Daily Document's Title is its date; a collision is
 * refused rather than suffixed, because the person asked for that exact name.
 */
export function renameDocument(
  workspace: string,
  documentPath: string,
  rawTitle: string
): RenameDocumentResult {
  const current = assertInsideWorkspace(workspace, documentPath)

  if (isDailyFilename(basename(current))) return { kind: 'refused', reason: 'daily' }
  if (!existsSync(current)) return { kind: 'refused', reason: 'missing' }

  const title = sanitizeTitle(rawTitle)
  if (title === '') return { kind: 'refused', reason: 'invalid' }

  const target = pathFor(workspace, title)
  if (target === current) {
    return {
      kind: 'renamed',
      documentPath: current,
      title,
      stamp: stampOfSnapshot(readDocumentSnapshot(current))
    }
  }

  if (existsSync(target) && target.toLowerCase() !== current.toLowerCase()) {
    return { kind: 'refused', reason: 'collision' }
  }

  try {
    renameSync(current, target)
  } catch {
    return { kind: 'refused', reason: 'missing' }
  }

  return {
    kind: 'renamed',
    documentPath: target,
    title: titleFromFilename(basename(target)),
    stamp: stampOfSnapshot(readDocumentSnapshot(target))
  }
}
