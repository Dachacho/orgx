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
}

export const BACK_STACK_LIMIT = 50

function sameEntry(left: BackEntry, right: BackEntry): boolean {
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
    }
  }
}
