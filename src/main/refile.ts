/**
 * The main-process half of Node Refile.
 *
 * The destination is written and indexed before the renderer removes anything
 * from the source buffer, so a failed destination write leaves the source Node
 * exactly where it was. The insertion itself is pure (`shared/refile.ts`); this
 * module only resolves the path, creates the Document when asked, and saves
 * atomically behind `assertInsideWorkspace`.
 */

import type { RefileNodeResult } from '../shared/api'
import { composeDocumentText, resolveDocumentTitle, splitDocumentTitle } from '../shared/filename'
import { insertExtractedNode } from '../shared/refile'
import {
  assertInsideWorkspace,
  readDocumentSnapshot,
  saveDocument,
  stampOfSnapshot
} from './atomic-save'
import { createDocument } from './documents'

export interface RefileToDocumentOptions {
  workspace: string
  destinationPath: string | null
  createTitle: string | null
  parentHeadingPath: string
  nodeText: string
}

/**
 * Insert one already-extracted subtree into a destination Document. Throws on
 * any refusal or write failure; the caller's source buffer is never touched
 * until this resolves.
 */
export function refileToDocument(options: RefileToDocumentOptions): RefileNodeResult {
  const { workspace } = options

  let destinationPath: string
  let createdTitle: string | null = null

  if (options.destinationPath === null) {
    if (options.createTitle === null || options.createTitle.trim() === '') {
      throw new Error('refile: a new destination needs a Title')
    }

    const created = createDocument(workspace, options.createTitle, '')
    destinationPath = created.documentPath
    createdTitle = created.title
  } else {
    destinationPath = assertInsideWorkspace(workspace, options.destinationPath)
  }

  const snapshot = readDocumentSnapshot(destinationPath)
  const split = splitDocumentTitle(snapshot.text)
  const insertion = insertExtractedNode(split.body, options.nodeText, options.parentHeadingPath)
  if (insertion.kind === 'refused') throw new Error(insertion.message)

  const nextText = composeDocumentText(split.title, insertion.text)
  const saved = saveDocument(destinationPath, nextText, stampOfSnapshot(snapshot))
  if (saved.kind === 'conflict') {
    throw new Error('The destination changed on disk. Nothing was moved.')
  }

  return {
    kind: 'moved',
    destinationDocumentPath: destinationPath,
    title: createdTitle ?? resolveDocumentTitle(destinationPath, saved.text),
    text: saved.text,
    stamp: stampOfSnapshot(saved)
  }
}
