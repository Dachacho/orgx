import type { DocumentStamp } from '../../shared/api'

/** What a disk comparison means for the buffer that is open. */
export type ExternalVerdict = 'unchanged' | 'reload' | 'conflict'

/**
 * Bytes are the identity. A sync client can update `mtime` without changing a
 * single character, so only a different hash (or a file appearing or
 * disappearing) counts as an external edit.
 */
export function stampsMatch(expected: DocumentStamp, actual: DocumentStamp): boolean {
  if (expected.exists !== actual.exists) return false
  if (!expected.exists) return true
  return expected.hash !== null && expected.hash === actual.hash
}

/**
 * A clean buffer can follow the disk without losing anything. A dirty buffer
 * must not: the writer's words and the external edit both need somewhere to
 * live, so the caller shows the conflict banner instead of writing.
 */
export function externalChange(
  expected: DocumentStamp,
  actual: DocumentStamp,
  dirty: boolean
): ExternalVerdict {
  if (stampsMatch(expected, actual)) return 'unchanged'
  return dirty ? 'conflict' : 'reload'
}
