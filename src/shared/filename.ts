/**
 * Turning a person's words into a filename.
 *
 * A Document's Title is its filename, so the Title header edits a name that
 * must be legal on every filesystem the Workspace might live on. Sanitizing is
 * a pure transformation so it can be previewed live and tested without disk.
 */

/** Characters no Document filename may contain, plus C0 controls and DEL. */
const UNSAFE = /[/\\:*?"<>|\u0000-\u001f\u007f]/g

/** Two dashes in a row carry no meaning in a Title. */
const DASH_RUN = /-+/g

/** Leading dots hide a file; leading spaces are invisible in every list. */
const LEADING_NOISE = /^[.\s]+/

/**
 * Replace unsafe characters with `-`, collapse dash runs and trim leading
 * dots/spaces. A title that sanitizes to nothing is the caller's signal to
 * fall back to `Untitled`.
 */
export function sanitizeTitle(input: string): string {
  return clean(input, true)
}

/**
 * The live preview while a Title is being typed. It sanitizes the same way but
 * keeps a trailing space, so typing `My note` does not lose the space between
 * words before the next character arrives.
 */
export function previewTitle(input: string): string {
  return clean(input, false)
}

function clean(input: string, trimTrailing: boolean): string {
  const replaced = input
    .normalize('NFC')
    .replace(UNSAFE, '-')
    .replace(DASH_RUN, '-')
    .replace(LEADING_NOISE, '')

  const cleaned = trimTrailing ? replaced.trimEnd() : replaced

  // A title made only of unsafe characters has no name left to keep.
  return /^-+$/.test(cleaned) ? '' : cleaned
}

/** The last path segment, whichever separator the path uses. */
export function fileName(path: string): string {
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] ?? path
}

/** A Document's Title is its filename without the `.md` extension. */
export function titleFromFilename(name: string): string {
  return name.replace(/\.md$/i, '')
}

/** `YYYY-MM-DD.md` at the Workspace root is the Daily Document. */
export function isDailyFilename(name: string): boolean {
  return /^\d{4}-\d{2}-\d{2}\.md$/.test(name)
}

/** The local calendar day as `YYYY-MM-DD`. */
export function formatCalendarDay(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * A title that is free on disk right now. `exists` receives a candidate
 * filename including `.md`, so the check is the same call the filesystem would
 * make and no suffix can clobber a Document.
 */
export function uniqueDocumentTitle(
  preferred: string,
  exists: (filename: string) => boolean
): string {
  const safe = sanitizeTitle(preferred)
  const base = safe === '' ? 'Untitled' : safe

  if (!exists(`${base}.md`)) return base

  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base} ${suffix}`
    if (!exists(`${candidate}.md`)) return candidate
  }
}
