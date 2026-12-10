/**
 * The external-URL allowlist, shared by the editor that detects a URL and the
 * main process that opens it.
 *
 * Only `http:` and `https:` ever leave orgx. Anything else — `file:`,
 * `javascript:`, a custom protocol or a malformed string — is refused here, so
 * both ends of the IPC seam apply exactly the same rule.
 */

/**
 * The URL unchanged when it is a well-formed `http:` or `https:` URL, or null.
 * A URL without a host (`https://`) is malformed, not a target.
 */
export function allowedExternalUrl(raw: string): string | null {
  if (raw.trim() === '') return null

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return null
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.hostname === '') return null

  return raw
}
