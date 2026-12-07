import { stampsMatch, type DocumentStamp } from '../../shared/api'

export { stampsMatch }

/** What a disk comparison means for the buffer that is open. */
export type ExternalVerdict = 'unchanged' | 'reload' | 'conflict'

/**
 * A clean buffer can follow the disk without losing anything — except when the
 * file vanished on disk, where silently clearing the only remaining copy on
 * screen would lose the writer's words. A dirty buffer never overwrites or
 * silently reloads: the caller raises the conflict banner.
 */
export function externalChange(
  expected: DocumentStamp,
  actual: DocumentStamp,
  dirty: boolean
): ExternalVerdict {
  if (stampsMatch(expected, actual)) return 'unchanged'
  if (expected.exists && !actual.exists) return 'conflict'
  return dirty ? 'conflict' : 'reload'
}
