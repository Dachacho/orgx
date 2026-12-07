import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import {
  stampsMatch,
  type DocumentSaved,
  type DocumentSnapshot,
  type DocumentStamp,
  type DocumentWriteResult
} from '../shared/api'
import { isRecord } from '../shared/guards'

/**
 * The filesystem calls an atomic write needs. Keeping them behind one small
 * interface lets a unit test watch the temp-then-rename order without mocking
 * Node's module graph.
 */
export interface AtomicFileSystem {
  mkdir(directory: string): void
  write(filePath: string, text: string): void
  rename(from: string, to: string): void
  remove(filePath: string): void
}

const nodeFileSystem: AtomicFileSystem = {
  mkdir(directory) {
    mkdirSync(directory, { recursive: true })
  },
  write(filePath, text) {
    writeFileSync(filePath, text, 'utf8')
  },
  rename(from, to) {
    renameSync(from, to)
  },
  remove(filePath) {
    try {
      unlinkSync(filePath)
    } catch {
      // The temp file may never have been created; nothing to clean up.
    }
  }
}

let tempCounter = 0

/** A hidden sibling of the target, so `rename` stays on one filesystem. */
function temporaryPathFor(filePath: string): string {
  tempCounter += 1
  return join(dirname(filePath), `.${basename(filePath)}.${process.pid}.${tempCounter}.tmp`)
}

/**
 * Write through a same-directory temp file and rename it over the target.
 * `rename` is atomic on one filesystem, so a reader sees the old bytes or the
 * new bytes, never a truncated file.
 */
export function writeDocumentAtomically(
  filePath: string,
  text: string,
  fileSystem: AtomicFileSystem = nodeFileSystem
): void {
  fileSystem.mkdir(dirname(filePath))
  const temporary = temporaryPathFor(filePath)

  try {
    fileSystem.write(temporary, text)
    fileSystem.rename(temporary, filePath)
  } catch (error) {
    fileSystem.remove(temporary)
    throw error
  }
}

/** SHA-256 of the exact text written, so a touch alone is not a change. */
export function contentHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function isMissing(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOENT'
}

/** The stamp that describes a file's current bytes. */
function stampOf(filePath: string, text: string): DocumentStamp {
  const stats = statSync(filePath)
  return { exists: true, mtimeMs: stats.mtimeMs, hash: contentHash(text) }
}

export function stampOfSnapshot(snapshot: DocumentSnapshot): DocumentStamp {
  return {
    exists: snapshot.exists,
    mtimeMs: snapshot.mtimeMs,
    hash: snapshot.hash
  }
}

/** Read a Document and the stamp its bytes currently carry. */
export function readDocumentSnapshot(filePath: string): DocumentSnapshot {
  try {
    const text = readFileSync(filePath, 'utf8')
    return { documentPath: filePath, text, ...stampOf(filePath, text) }
  } catch (error) {
    if (isMissing(error)) {
      return { documentPath: filePath, text: '', exists: false, mtimeMs: null, hash: null }
    }
    throw error
  }
}

export { stampsMatch }

/**
 * Refuse any Document path that escapes the opened Workspace, so a renderer
 * IPC call can never read or write outside the folder the user chose.
 */
export function assertInsideWorkspace(workspace: string, candidate: string): string {
  const root = resolve(workspace)
  const target = resolve(candidate)
  const rel = relative(root, target)
  if (rel === '' || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)) {
    throw new Error('Document path must stay inside the Workspace')
  }
  return target
}

/** Write a Document, unless the disk has moved since `expected` was read. */
export function saveDocument(
  documentPath: string,
  text: string,
  expected: DocumentStamp
): DocumentWriteResult {
  const disk = readDocumentSnapshot(documentPath)
  if (!stampsMatch(expected, disk)) {
    return { kind: 'conflict', documentPath, disk }
  }

  writeDocumentAtomically(documentPath, text)
  return { kind: 'saved', documentPath, text, ...stampOf(documentPath, text) }
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/** `YYYY-MM-DD HH-MM-SS`, in the writer's local time. */
export function formatConflictStamp(now: Date): string {
  const year = now.getFullYear()
  const month = twoDigits(now.getMonth() + 1)
  const day = twoDigits(now.getDate())
  const hours = twoDigits(now.getHours())
  const minutes = twoDigits(now.getMinutes())
  const seconds = twoDigits(now.getSeconds())
  return `${year}-${month}-${day} ${hours}-${minutes}-${seconds}`
}

/**
 * `<title> (conflict YYYY-MM-DD HH-MM-SS).md` beside the Document. A second
 * conflict in the same second gets a numeric suffix rather than overwriting
 * the first copy.
 */
export function conflictCopyPath(documentPath: string, now: Date): string {
  const directory = dirname(documentPath)
  const extension = extname(documentPath)
  const title = basename(documentPath, extension)
  const base = `${title} (conflict ${formatConflictStamp(now)})`

  let candidate = join(directory, `${base}${extension}`)
  let suffix = 2
  while (existsSync(candidate)) {
    candidate = join(directory, `${base} ${suffix}${extension}`)
    suffix += 1
  }
  return candidate
}

/** Write the buffer as a new conflict copy; never touch the original. */
export function saveConflictCopy(
  documentPath: string,
  text: string,
  now: Date = new Date()
): DocumentSaved {
  const copyPath = conflictCopyPath(documentPath, now)
  writeDocumentAtomically(copyPath, text)
  return { kind: 'saved', documentPath: copyPath, text, ...stampOf(copyPath, text) }
}

/**
 * The synchronous quit path. If the disk moved, the buffer still becomes a
 * file — a conflict copy beside it — so closing the window can neither
 * clobber an external edit nor drop the writer's words.
 */
export function flushDocument(
  documentPath: string,
  text: string,
  expected: DocumentStamp,
  now: Date = new Date()
): DocumentSaved {
  const result = saveDocument(documentPath, text, expected)
  if (result.kind === 'saved') return result
  return saveConflictCopy(documentPath, text, now)
}
