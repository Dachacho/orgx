/**
 * Node Refile: moving one Node's whole subtree to another Document, or to
 * another place in the same Document.
 *
 * Everything here is pure text in / text out. The caller publishes the
 * destination first (main writes it atomically) and only then removes the
 * subtree from the source buffer (ADR 0001: files are the source of truth).
 * Heading levels are normalised on the way in: a Node moved to a Document root
 * becomes `#`, one moved under a heading becomes `parentLevel + 1`.
 */

import { outlineHeadings, type OutlineHeading } from './markdown'
import { applyTextEdits, type TextEdit } from './properties'

/** The caret was above the first heading, so it names no Node. */
export const REFILE_PREAMBLE_MESSAGE = 'Place the caret inside a Node to move it.'

/** Six heading levels are the format's limit (ADR 0003). */
export const REFILE_DEPTH_MESSAGE = 'Cannot refile: would nest deeper than six levels.'

/** Moving a Node under itself would detach the destination from the tree. */
export const REFILE_SELF_MESSAGE = 'Cannot refile a Node into itself or its own subtree.'

/** The Index row named a heading the destination no longer has. */
export const REFILE_TARGET_MESSAGE =
  'Cannot refile: that heading is no longer in the Document.'

const MAX_LEVEL = 6

/** One complete Node, byte-exact, plus the coordinates the edit needs. */
export interface RefileNode {
  /** The heading, Property block, body and every descendant, byte-exact. */
  text: string
  /** Offset of the heading's first character in the source. */
  start: number
  /** Offset just past the subtree in the source. */
  end: number
  /** The root heading's level, 1–6. */
  level: number
  /** The deepest heading level inside the subtree. */
  deepestLevel: number
  /** Ancestors and the heading itself, joined with ` › `. */
  headingPath: string
  /** Where the caret belongs once the subtree is removed. */
  caretAfterRemoval: number
}

export type RefileExtraction =
  | { kind: 'extracted'; node: RefileNode }
  | { kind: 'refused'; message: string }

/** An insertion planned against a destination buffer. */
export interface RefilePlan {
  /** Offset in the destination where the Node's bytes begin. */
  insertAt: number
  /** The exact bytes to insert, including any leading line break. */
  insert: string
  /** Length of the leading line break, or 0 when none was needed. */
  lead: number
  /** The heading level the root Node will carry after normalisation. */
  level: number
}

export type RefilePlanResult =
  | { kind: 'planned'; plan: RefilePlan }
  | { kind: 'refused'; message: string }

export type RefileInsertion =
  | { kind: 'inserted'; text: string }
  | { kind: 'refused'; message: string }

/** The result of a same-Document move, in the shape the editor dispatches. */
export type RefileMove =
  | { kind: 'edit'; changes: readonly TextEdit[]; selection: number }
  | { kind: 'refused'; message: string }

/** The index of the heading that owns `position`, or -1 for preamble text. */
function nodeIndexAt(headings: readonly OutlineHeading[], position: number): number {
  let found = -1
  for (let index = 0; index < headings.length; index += 1) {
    if (headings[index]!.from > position) break
    found = index
  }
  return found
}

/** Index one past the last heading in each Node's subtree. */
function subtreeEnds(headings: readonly OutlineHeading[]): number[] {
  return headings.map((heading, index) => {
    let end = index + 1
    while (end < headings.length && headings[end]!.level > heading.level) end += 1
    return end
  })
}

/** Each heading's full path, ancestors outermost and itself last. */
function headingPaths(headings: readonly OutlineHeading[]): string[] {
  const stack: { level: number; path: string }[] = []

  return headings.map((heading) => {
    while (stack.length > 0 && stack[stack.length - 1]!.level >= heading.level) stack.pop()
    const parent = stack[stack.length - 1]?.path ?? ''
    const path = parent === '' ? heading.title : `${parent} › ${heading.title}`
    stack.push({ level: heading.level, path })
    return path
  })
}

function endsWithLineBreak(text: string): boolean {
  return text.endsWith('\n') || text.endsWith('\r')
}

/** The destination's line ending, so a moved Node never mixes terminators. */
function lineEndingOf(text: string): string {
  if (text.includes('\r\n')) return '\r\n'
  if (text.includes('\r')) return '\r'
  return '\n'
}

function normalizeEndings(text: string, ending: string): string {
  return text.replace(/\r\n|\r|\n/g, ending)
}

/** Shift every heading level in `text` by `delta`, preserving indentation. */
function relevel(text: string, delta: number): string {
  if (delta === 0) return text

  const changes: TextEdit[] = outlineHeadings(text).map((heading) => {
    const from = heading.hashEnd - heading.level
    const level = Math.min(MAX_LEVEL, Math.max(1, heading.level + delta))
    return { from, to: heading.hashEnd, insert: '#'.repeat(level) }
  })
  return applyTextEdits(text, changes)
}

/**
 * Pull one Node's exact subtree bytes out of a buffer. The caret may sit
 * anywhere in the heading, Properties or body; the whole Node travels.
 */
export function extractNode(source: string, position: number): RefileExtraction {
  const headings = outlineHeadings(source)
  const index = nodeIndexAt(headings, position)
  if (index === -1) return { kind: 'refused', message: REFILE_PREAMBLE_MESSAGE }

  const ends = subtreeEnds(headings)
  const start = headings[index]!.from
  const end = ends[index]! < headings.length ? headings[ends[index]!]!.from : source.length

  let deepestLevel = 0
  for (let cursor = index; cursor < ends[index]!; cursor += 1) {
    deepestLevel = Math.max(deepestLevel, headings[cursor]!.level)
  }

  return {
    kind: 'extracted',
    node: {
      text: source.slice(start, end),
      start,
      end,
      level: headings[index]!.level,
      deepestLevel,
      headingPath: headingPaths(headings)[index]!,
      caretAfterRemoval: Math.min(position, start)
    }
  }
}

/**
 * Plan inserting `nodeText` into `destination`, either at the Document root
 * (`targetHeadingPath === ''`) or as the last child of a heading. The plan is
 * pure; the caller applies it or writes it through the atomic save.
 */
export function planNodeInsertion(
  destination: string,
  nodeText: string,
  targetHeadingPath: string
): RefilePlanResult {
  const headings = outlineHeadings(destination)
  const ends = subtreeEnds(headings)

  let insertAt: number
  let targetLevel: number

  if (targetHeadingPath === '') {
    insertAt = destination.length
    targetLevel = 1
  } else {
    const targetIndex = headingPaths(headings).indexOf(targetHeadingPath)
    if (targetIndex === -1) return { kind: 'refused', message: REFILE_TARGET_MESSAGE }

    const endIndex = ends[targetIndex]!
    insertAt = endIndex < headings.length ? headings[endIndex]!.from : destination.length
    targetLevel = headings[targetIndex]!.level + 1
  }

  const nodeHeadings = outlineHeadings(nodeText)
  const sourceLevel = nodeHeadings[0]?.level ?? 1
  let deepestLevel: number = sourceLevel
  for (const heading of nodeHeadings) deepestLevel = Math.max(deepestLevel, heading.level)

  const deepestAfter = deepestLevel - sourceLevel + targetLevel
  if (targetLevel > MAX_LEVEL || deepestAfter > MAX_LEVEL) {
    return { kind: 'refused', message: REFILE_DEPTH_MESSAGE }
  }

  const ending = lineEndingOf(destination)
  const normalized = normalizeEndings(nodeText, ending)
  const releveled = relevel(normalized, targetLevel - sourceLevel)

  let insert = releveled
  let lead = 0
  if (insertAt > 0 && !endsWithLineBreak(destination)) {
    insert = ending + insert
    lead = ending.length
  }
  if (insertAt < destination.length && !endsWithLineBreak(insert)) {
    insert += ending
  }

  return { kind: 'planned', plan: { insertAt, insert, lead, level: targetLevel } }
}

/** Insert `nodeText` into `destination` and return the whole new buffer. */
export function insertExtractedNode(
  destination: string,
  nodeText: string,
  targetHeadingPath: string
): RefileInsertion {
  const planned = planNodeInsertion(destination, nodeText, targetHeadingPath)
  if (planned.kind === 'refused') return planned
  const { insertAt, insert } = planned.plan
  return {
    kind: 'inserted',
    text: destination.slice(0, insertAt) + insert + destination.slice(insertAt)
  }
}

/**
 * Move one Node within its own Document as one non-overlapping pair of edits.
 * Self and descendant targets are refused before any bytes are planned.
 */
export function moveNodeWithinDocument(
  source: string,
  position: number,
  targetHeadingPath: string
): RefileMove {
  const extraction = extractNode(source, position)
  if (extraction.kind === 'refused') return extraction
  const node = extraction.node

  const headings = outlineHeadings(source)
  if (targetHeadingPath !== '') {
    const targetIndex = headingPaths(headings).indexOf(targetHeadingPath)
    if (targetIndex === -1) return { kind: 'refused', message: REFILE_TARGET_MESSAGE }

    const owner = nodeIndexAt(headings, position)
    const ends = subtreeEnds(headings)
    if (targetIndex >= owner && targetIndex < ends[owner]!) {
      return { kind: 'refused', message: REFILE_SELF_MESSAGE }
    }
  }

  const afterRemoval = source.slice(0, node.start) + source.slice(node.end)
  const planned = planNodeInsertion(afterRemoval, node.text, targetHeadingPath)
  if (planned.kind === 'refused') return planned

  const { plan } = planned
  // The plan's offset is in the removed buffer; map it back to the old one for
  // the edit transaction. A point inside the removed range is impossible: the
  // self/descendant check above refused it.
  const insertAt = plan.insertAt <= node.start ? plan.insertAt : plan.insertAt + (node.end - node.start)
  const relative = Math.min(Math.max(0, position - node.start), node.text.length)

  return {
    kind: 'edit',
    changes: [
      { from: insertAt, to: insertAt, insert: plan.insert },
      { from: node.start, to: node.end, insert: '' }
    ],
    selection: plan.insertAt + plan.lead + relative
  }
}
