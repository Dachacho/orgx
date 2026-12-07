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
import {
  composeDocumentText,
  isDailyFilename,
  needsTitleProperty,
  normalizeDisplayTitle,
  resolveDocumentTitle,
  sanitizeTitle,
  splitDocumentTitle,
  titleFromFilename,
  uniqueDocumentTitle
} from '../shared/filename'
import {
  assertInsideWorkspace,
  readDocumentSnapshot,
  stampOfSnapshot,
  writeDocumentAtomically
} from './atomic-save'

/** `<stem>.md` at the Workspace root. */
function pathFor(workspace: string, stem: string): string {
  return assertInsideWorkspace(workspace, join(workspace, `${stem}.md`))
}

/**
 * A blank title becomes `Untitled`, `Untitled 2`, … An exact existing title
 * opens that Document when there is nothing to write; a buffer with words gets
 * a numbered sibling instead of clobbering what is already there.
 *
 * When the requested Title contains filename-unsafe characters (like `?`, `:`,
 * `/`), the file gets a clean cross-platform filename and a single `title::`
 * line on line 1 preserves the exact display Title. Normal titles write no
 * `title::` line at all.
 */
export function createDocument(
  workspace: string,
  rawTitle: string,
  text: string
): CreateDocumentResult {
  const exists = (filename: string): boolean => existsSync(join(workspace, filename))
  const display = normalizeDisplayTitle(rawTitle)
  const requestedStem = sanitizeTitle(rawTitle)

  if (requestedStem === '') {
    const fileStem = uniqueDocumentTitle('', exists)
    const documentPath = pathFor(workspace, fileStem)
    const titleProp = display !== '' ? display : null
    writeDocumentAtomically(documentPath, composeDocumentText(titleProp, text))
    return {
      kind: 'created',
      documentPath,
      title: titleProp ?? fileStem,
      stamp: stampOfSnapshot(readDocumentSnapshot(documentPath))
    }
  }

  const exactPath = pathFor(workspace, requestedStem)
  if (existsSync(exactPath) && text === '') {
    const existing = readDocumentSnapshot(exactPath)
    return {
      kind: 'existing',
      documentPath: exactPath,
      title: resolveDocumentTitle(exactPath, existing.text),
      stamp: stampOfSnapshot(existing)
    }
  }

  const fileStem =
    existsSync(exactPath) && text !== ''
      ? uniqueDocumentTitle(requestedStem, exists)
      : requestedStem
  const titleProp = needsTitleProperty(display, requestedStem) ? display : null
  const documentPath = pathFor(workspace, fileStem)
  writeDocumentAtomically(documentPath, composeDocumentText(titleProp, text))

  return {
    kind: 'created',
    documentPath,
    title: titleProp ?? fileStem,
    stamp: stampOfSnapshot(readDocumentSnapshot(documentPath))
  }
}

/**
 * Rename once, on commit. A Daily Document's Title is its date; a collision is
 * refused rather than suffixed, because the person asked for that exact name.
 *
 * Ordinary renames touch only the filename via a single `rename`. When the new
 * Title needs (or no longer needs) a `title::` line, the file is updated
 * atomically alongside the rename.
 */
export function renameDocument(
  workspace: string,
  documentPath: string,
  rawTitle: string
): RenameDocumentResult {
  const current = assertInsideWorkspace(workspace, documentPath)

  if (isDailyFilename(basename(current))) return { kind: 'refused', reason: 'daily' }
  if (!existsSync(current)) return { kind: 'refused', reason: 'missing' }

  const display = normalizeDisplayTitle(rawTitle)
  const stem = sanitizeTitle(rawTitle)
  if (stem === '') return { kind: 'refused', reason: 'invalid' }

  const target = pathFor(workspace, stem)
  if (target !== current && existsSync(target) && target.toLowerCase() !== current.toLowerCase()) {
    return { kind: 'refused', reason: 'collision' }
  }

  const existing = readDocumentSnapshot(current)
  const { body } = splitDocumentTitle(existing.text)
  const titleProp = needsTitleProperty(display, stem) ? display : null
  const nextRaw = composeDocumentText(titleProp, body)

  if (target !== current) {
    try {
      renameSync(current, target)
    } catch {
      return { kind: 'refused', reason: 'missing' }
    }
  }

  if (nextRaw !== existing.text) {
    writeDocumentAtomically(target, nextRaw)
  }

  return {
    kind: 'renamed',
    documentPath: target,
    title: titleProp ?? titleFromFilename(basename(target)),
    stamp: stampOfSnapshot(readDocumentSnapshot(target))
  }
}
