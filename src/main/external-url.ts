/**
 * The main-process half of external URL opening.
 *
 * The opener is injected so the allowlist can be tested without Electron: the
 * production caller passes `shell.openExternal`, a test passes a spy. Only a
 * value that already passed the shared `http:`/`https:` check is handed on.
 */

import { allowedExternalUrl } from '../shared/external-url'

export type ExternalUrlOpener = (url: string) => unknown

/**
 * Open one external URL, or refuse it. Returns whether a target was handed to
 * the opener; a rejected protocol never reaches it.
 */
export function openExternalUrl(raw: string, open: ExternalUrlOpener): boolean {
  const url = allowedExternalUrl(raw)
  if (url === null) return false

  void open(url)
  return true
}
