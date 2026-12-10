/**
 * The shared back stack: where the reader was before they jumped.
 *
 * It stores plain positions, so it can be tested without a DOM or an editor.
 * A redundant consecutive push (the same Document at the same scroll and
 * caret) is dropped, because double-firing a navigation must not cost two
 * presses of `Esc`.
 */

export interface BackEntry {
  documentPath: string
  scrollTop: number
  caret: number
  /**
   * True when the entry is the Agenda view rather than a Document. The Agenda
   * has no file of its own, so it rides the same stack with empty coordinates.
   */
  agenda?: boolean
}

/** The one Agenda entry: a view, not a Document, so it carries no position. */
export const AGENDA_ENTRY: BackEntry = {
  documentPath: '',
  scrollTop: 0,
  caret: 0,
  agenda: true
}

export interface BackStack {
  push(entry: BackEntry): void
  pop(): BackEntry | undefined
  peek(): BackEntry | undefined
  canGoBack(): boolean
  size(): number
  clear(): void
  /** A Document was renamed; entries for the old path must follow it. */
  remap(oldPath: string, newPath: string): void
  /** A Document moved to the Trash; never offer to return to it. */
  remove(documentPath: string): void
}

export const BACK_STACK_LIMIT = 50

function sameEntry(left: BackEntry, right: BackEntry): boolean {
  if ((left.agenda === true) !== (right.agenda === true)) return false
  return (
    left.documentPath === right.documentPath &&
    left.scrollTop === right.scrollTop &&
    left.caret === right.caret
  )
}

export function createBackStack(limit = BACK_STACK_LIMIT): BackStack {
  const entries: BackEntry[] = []

  return {
    push(entry) {
      const top = entries[entries.length - 1]
      if (top !== undefined && sameEntry(top, entry)) return

      entries.push(entry)
      if (entries.length > limit) entries.shift()
    },

    pop() {
      return entries.pop()
    },

    peek() {
      return entries[entries.length - 1]
    },

    canGoBack() {
      return entries.length > 0
    },

    size() {
      return entries.length
    },

    clear() {
      entries.length = 0
    },

    remap(oldPath, newPath) {
      for (const entry of entries) {
        if (entry.documentPath === oldPath) entry.documentPath = newPath
      }
    },

    remove(documentPath) {
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        if (entries[index]!.documentPath === documentPath) entries.splice(index, 1)
      }
    }
  }
}
