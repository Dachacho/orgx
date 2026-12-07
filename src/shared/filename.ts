/**
 * Turning a person's words into a filename.
 *
 * A Document's Title is its filename, so the Title header edits a name that
 * must be legal on every filesystem the Workspace might live on. Sanitizing is
 * a pure transformation so it can be previewed live and tested without disk.
 */

/** Characters no Document filename may contain, plus C0 controls and DEL. */
const UNSAFE = /[/\\:*?"<>|\u0000-\u001f\u007f]/g

/** Control characters stripped from any single-line display Title. */
const CONTROL = /[\r\n\u0000-\u001f\u007f]+/g

/** Two dashes in a row carry no meaning in a filename. */
const DASH_RUN = /-+/g

/** Leading dots hide a file; leading spaces or dashes carry no name. */
const LEADING_NOISE = /^[.\s-]+/

/** Trailing spaces or dashes left behind by stripped punctuation (e.g. `?`). */
const TRAILING_NOISE = /[\s-]+$/

/** A Document-level `title:: ...` property on line 1, used only when the Title has unsafe chars. */
const TITLE_PROPERTY_LINE = /^title::[ \t]+([^\r\n]+?)[ \t]*(?:\r\n|\r|\n|$)/

/**
 * Normalize a single-line display Title without stripping punctuation like `?`,
 * `:`, or `/`. This is what the user sees in the Title header, sidebar, and
 * overlays.
 */
export function normalizeDisplayTitle(input: string): string {
  return input.normalize('NFC').replace(CONTROL, ' ').trim()
}

/**
 * Turn a display Title into a cross-platform-safe filename stem.
 * Replace unsafe characters with `-`, collapse dash runs, and trim leading
 * dots/spaces/dashes and trailing spaces/dashes so `What is this?` becomes
 * `What is this` rather than `What is this-`.
 */
export function sanitizeTitle(input: string): string {
  return clean(input, true)
}

/**
 * Live filename preview while a Title is being typed. Keeps a trailing space
 * before the next word arrives.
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

  const cleaned = trimTrailing ? replaced.replace(TRAILING_NOISE, '') : replaced

  // A title made only of unsafe characters has no filename stem left to keep.
  return /^-+$/.test(cleaned) ? '' : cleaned
}

/**
 * True when the display Title cannot be represented verbatim by the filename
 * alone, so a `title::` line is stored at the top of the `.md` file.
 */
export function needsTitleProperty(displayTitle: string, filenameStem: string): boolean {
  return displayTitle !== '' && displayTitle !== filenameStem
}

export interface SplitDocumentTitle {
  /** The explicit `title::` display Title on line 1, or null when absent. */
  title: string | null
  /** The Markdown body shown in the editor, byte-identical when `title` is null. */
  body: string
}

/**
 * Separate an optional line-1 `title:: <Display Title>` property from the
 * Document body. Files without `title::` return `{ title: null, body: raw }`
 * byte-for-byte unchanged.
 */
export function splitDocumentTitle(raw: string): SplitDocumentTitle {
  const match = TITLE_PROPERTY_LINE.exec(raw)
  if (match === null) return { title: null, body: raw }

  const title = match[1]!.trim()
  let rest = raw.slice(match[0].length)
  // Strip the single blank separator line between `title::` and the body.
  if (rest.startsWith('\r\n')) rest = rest.slice(2)
  else if (rest.startsWith('\n') || rest.startsWith('\r')) rest = rest.slice(1)

  return { title, body: rest }
}

/**
 * Combine an optional `title::` display Title with the editor body for writing
 * to disk. When `title` is null, returns `body` byte-for-byte unchanged.
 */
export function composeDocumentText(title: string | null, body: string): string {
  if (title === null || title === '') return body

  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  if (body === '') return `title:: ${title}${eol}`
  return `title:: ${title}${eol}${eol}${body}`
}

/** Display Title for a Document: `title::` if present, otherwise its filename stem. */
export function resolveDocumentTitle(documentPath: string, rawText: string): string {
  return splitDocumentTitle(rawText).title ?? titleFromFilename(fileName(documentPath))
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
