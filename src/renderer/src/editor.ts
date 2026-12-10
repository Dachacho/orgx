import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory
} from '@codemirror/commands'
import { foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language'
import { EditorState, Transaction, type Extension, type StateEffect } from '@codemirror/state'
import { EditorView, keymap, placeholder, type KeyBinding } from '@codemirror/view'
import type { LinkTargetRecord } from '../../shared/api'
import type { LinkTarget } from '../../shared/links'
import type { TextEdit } from '../../shared/properties'
import { createInlineMarkdown } from './inline-markdown'
import { createLinkEditor } from './link-editor'
import { listKeymap } from './list-continuation'
import {
  foldKeymap,
  foldableRange,
  foldedSubtreeIndices,
  outlineExtensions,
  outlineOf
} from './outline'
import {
  demoteNode,
  moveNodeDown,
  moveNodeUp,
  newSibling,
  promoteNode,
  type StructuralResult
} from './structure'
import { taskExtensions, taskKeymap } from './task-editor'
import { restoreState, snapshotState, type UndoSnapshot } from './undo-snapshot'

export interface OutlineEditorOptions {
  parent: HTMLElement
  doc: string
  /** A snapshot from a previous session, if the file still matches it. */
  history?: unknown
  onDocChange: (text: string) => void
  /** A one-line explanation for a structural command that did nothing. */
  onNotice?: (message: string | null) => void
  /** Link autocomplete targets, read from the Workspace Index. */
  loadTargets: () => Promise<readonly LinkTargetRecord[]>
  /** Follow a Link through Navigation, so the back stack is shared. */
  onFollowLink: (target: LinkTarget) => void
  /** Open an external `http(s)://` URL through the main-process allowlist. */
  onOpenExternalUrl?: (url: string) => void
}

/** Where to put the caret and the scroll after a Document swap. */
export interface EditorPosition {
  /** Zero-based line number. */
  line?: number
  /** Character offset, winning over `line` when both are given. */
  offset?: number
  /** Caret offset, winning over `offset` and `line` when given. */
  caret?: number
  /** Restore this scroll position after loading. */
  scrollTop?: number
}

export interface EditorCapture {
  scrollTop: number
  caret: number
}

/** A CodeMirror selection range: both ends, so the direction survives. */
export interface EditorSelection {
  anchor: number
  head: number
}

export interface OutlineEditor {
  /**
   * Give the editor focus at the start of the session: the restored caret when
   * there is one, otherwise the end of the buffer.
   */
  start: () => void
  /** The state to persist for undo, serialized only when a write is due. */
  snapshot: () => UndoSnapshot
  /** The buffer right now, as the bytes a save would write. */
  text: () => string
  /** True while an IME composition owns the editor. */
  isComposing: () => boolean
  /**
   * Replace the buffer after the disk changed under a clean editor. The
   * caret is clamped into the new text and the change never enters undo.
   */
  replaceDoc: (text: string) => void
  /**
   * Reset the buffer to freshly loaded bytes with empty undo history. External
   * reloads use this so stale pre-reload edits cannot undo into the new file.
   * Keeps the caret clamped into the new text and scroll sensible.
   */
  resetDoc: (text: string) => void
  /**
   * Append bytes at the end of the buffer without moving the selection,
   * touching existing text or folds, or entering undo history. Capture uses
   * this so a live Daily Document keeps its place and its folds.
   */
  appendDoc: (suffix: string) => void
  /**
   * Remove bytes from the end of the buffer, mirroring `appendDoc` for a write
   * that failed. Existing text, selection and folds stay untouched and the
   * rollback never enters undo history.
   */
  trimDocEnd: (length: number) => void
  /** Swap to another Document in the same view: its buffer, its persisted undo
   * history, and an optional position to land on. The view itself is reused,
   * so the editor never flickers back to an empty frame.
   */
  load: (doc: string, history: unknown, position?: EditorPosition) => void
  /**
   * Apply a refile-style structural edit (source removal and/or insertion) as
   * one isolated undo step. Used after a destination has been written.
   */
  applyStructural: (changes: readonly TextEdit[], selection: number) => void
  /** Where the reader is right now, for the back stack. */
  capture: () => EditorCapture
  /** The exact selection range, for an overlay that must hand it back. */
  selection: () => EditorSelection
  /**
   * Put the selection range and scroll back where they were after an overlay
   * wrote to the buffer. Offsets are clamped, never trusted blindly.
   */
  restoreSelection: (selection: EditorSelection, scrollTop?: number) => void
  /** Jump to a Node or line without changing the buffer. */
  goTo: (position: EditorPosition) => void
  focus: () => void
  scrollTop: () => number
  caret: () => number
  /** Re-read Link targets so resolved/unresolved styling stays current. */
  refreshLinks: () => void
  destroy: () => void
}

/**
 * Re-apply folds after a structural edit. Moves replace the buffer around the
 * folded subtree, which collapses CodeMirror's range; the Node order says where
 * the same Node ended up, so its fold can be put back.
 */
function restoreFolds(
  view: EditorView,
  foldedBefore: readonly number[],
  nodeOrder: readonly number[]
): void {
  if (foldedBefore.length === 0) return

  const headings = outlineOf(view.state)
  const effects = []

  for (const oldIndex of foldedBefore) {
    const newIndex = nodeOrder[oldIndex]
    const heading = newIndex === undefined ? undefined : headings[newIndex]
    if (heading === undefined) continue

    const range = foldableRange(heading)
    if (range !== null) effects.push(foldEffect.of(range))
  }

  if (effects.length > 0) view.dispatch({ effects })
}

function applyStructure(
  view: EditorView,
  result: StructuralResult,
  onNotice: ((message: string | null) => void) | undefined
): boolean {
  // A new command replaces the previous explanation, whether or not this one
  // has something of its own to say.
  onNotice?.(null)

  if (result === null) return false
  if (result.kind === 'noop') {
    onNotice?.(result.message)
    return true
  }

  const foldedBefore = foldedSubtreeIndices(view.state)
  view.dispatch({
    changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
    selection: { anchor: result.selection },
    scrollIntoView: true,
    userEvent: 'input.structure',
    annotations: isolateHistory.of('full')
  })
  restoreFolds(view, foldedBefore, result.nodeOrder)
  return true
}

function structureKeymap(
  onNotice: ((message: string | null) => void) | undefined
): KeyBinding[] {
  const run = (command: (source: string, position: number) => StructuralResult) => {
    return (view: EditorView): boolean => {
      const result = command(view.state.doc.toString(), view.state.selection.main.head)
      return applyStructure(view, result, onNotice)
    }
  }

  return [
    { key: 'Alt-Enter', run: run(newSibling), preventDefault: true },
    { key: 'Tab', run: run(demoteNode), preventDefault: true },
    { key: 'Shift-Tab', run: run(promoteNode), preventDefault: true },
    // Reorder runs after the structural commands and before the default
    // keymap, so it can never fall through to the raw line move.
    { key: 'Alt-ArrowUp', run: run(moveNodeUp), preventDefault: true },
    { key: 'Alt-ArrowDown', run: run(moveNodeDown), preventDefault: true }
  ]
}

/**
 * The offset a position asks for, clamped into the buffer. Caret beats offset
 * beats line, so a back-stack entry can carry all three and the most precise
 * one wins.
 */
function positionOffset(state: EditorState, position: EditorPosition): number | null {
  const length = state.doc.length

  if (position.caret !== undefined) {
    return Math.min(Math.max(0, position.caret), length)
  }
  if (position.offset !== undefined) {
    return Math.min(Math.max(0, position.offset), length)
  }
  if (position.line !== undefined) {
    const lineNumber = Math.min(Math.max(1, position.line + 1), state.doc.lines)
    return state.doc.line(lineNumber).from
  }
  return null
}

/** Unfold every range hiding the target, so a jump always lands visibly. */
function unfoldAround(view: EditorView, target: number): StateEffect<unknown>[] {
  const effects: StateEffect<unknown>[] = []
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    if (target >= from && target <= to) effects.push(unfoldEffect.of({ from, to }))
  })
  return effects
}

/**
 * `Mod-[` belongs to Back navigation, not to CodeMirror's `indentLess`. Drop
 * the default binding so it can never edit the buffer; the explicit no-op
 * binding below handles the chord without stopping it from reaching the
 * window-level handler that performs Back.
 */
const defaultKeymapWithoutIndentLess = defaultKeymap.filter(
  (binding) => binding.key !== 'Mod-['
)

/**
 * The editing surface: CodeMirror over the raw Markdown buffer, with the
 * outline extensions layered on. The buffer is the document; nothing here
 * parses, rewrites or reflows it.
 */
export function createOutlineEditor(options: OutlineEditorOptions): OutlineEditor {
  /** `setState` is not a transaction; make sure it cannot look like an edit. */
  let loading = false

  const links = createLinkEditor({
    loadTargets: options.loadTargets,
    onFollow: options.onFollowLink
  })

  const inlineMarkdown = createInlineMarkdown({
    onOpenExternalUrl: options.onOpenExternalUrl ?? (() => {})
  })

  const extensions: Extension = [
    keymap.of([
      // Link keys run first: `Mod-Enter` follows a Link only inside `[[ ]]`,
      // then a URL, otherwise it falls through to State cycling, and Tab
      // accepts an open completion before it demotes a Node.
      ...links.keymap,
      ...inlineMarkdown.keymap,
      ...structureKeymap(options.onNotice),
      ...taskKeymap(options.onNotice),
      // List continuation runs after the heading-property Enter, so a Node
      // that owns `deadline::` keeps its property-aware body entry.
      ...listKeymap,
      ...historyKeymap,
      ...foldKeymap,
      // Back is navigation, not an edit. Mark the chord handled so
      // `indentLess` cannot run, but let it bubble to the window handler.
      { key: 'Mod-[', run: () => true, preventDefault: true },
      ...defaultKeymapWithoutIndentLess
    ]),
    history(),
    EditorView.lineWrapping,
    placeholder('Write something...'),
    EditorView.contentAttributes.of({
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off',
      'aria-label': 'Document'
    }),
    outlineExtensions,
    taskExtensions(options.onNotice),
    links.extension,
    inlineMarkdown.extension,
    EditorView.updateListener.of((update) => {
      if (!loading && update.docChanged) options.onDocChange(update.state.doc.toString())
    })
  ]

  const restored =
    options.history === undefined ? null : restoreState(options.history, options.doc, extensions)

  const view = new EditorView({
    parent: options.parent,
    state: restored ?? EditorState.create({ doc: options.doc, extensions })
  })

  links.attach(view)
  links.refresh()

  function goTo(position: EditorPosition): void {
    const target = positionOffset(view.state, position)
    if (target === null) return

    view.dispatch({
      effects: unfoldAround(view, target),
      selection: { anchor: target },
      scrollIntoView: position.scrollTop === undefined
    })

    if (position.scrollTop !== undefined) {
      const top = position.scrollTop
      view.scrollDOM.scrollTop = top
      requestAnimationFrame(() => {
        view.scrollDOM.scrollTop = top
      })
    }
  }

  return {
    start: () => {
      if (restored === null) {
        view.dispatch({
          selection: { anchor: view.state.doc.length },
          scrollIntoView: true
        })
      } else {
        // The restored selection is where the last session left the caret.
        view.dispatch({ selection: view.state.selection, scrollIntoView: true })
      }
      view.focus()
    },
    snapshot: () => snapshotState(view.state),
    text: () => view.state.doc.toString(),
    isComposing: () => view.composing,
    replaceDoc: (text: string) => {
      const current = view.state.doc.toString()
      if (current === text) return

      // Apply only the changed span so CodeMirror maps selection and keeps
      // unrelated undo history intact when a property line is inserted above.
      let start = 0
      const shared = Math.min(current.length, text.length)
      while (start < shared && current.charCodeAt(start) === text.charCodeAt(start)) {
        start += 1
      }
      let oldEnd = current.length
      let newEnd = text.length
      while (
        oldEnd > start &&
        newEnd > start &&
        current.charCodeAt(oldEnd - 1) === text.charCodeAt(newEnd - 1)
      ) {
        oldEnd -= 1
        newEnd -= 1
      }

      view.dispatch({
        changes: { from: start, to: oldEnd, insert: text.slice(start, newEnd) },
        scrollIntoView: true,
        annotations: Transaction.addToHistory.of(false)
      })
    },
    resetDoc: (text: string) => {
      // A reload is not an edit: build a new state so CodeMirror cannot map the
      // pre-reload history onto the new bytes (ADR 0005). A transaction would
      // keep or remap that history, and stale undo would then corrupt a save.
      const previous = view.state
      const scrollTop = view.scrollDOM.scrollTop
      const length = text.length
      const anchor = Math.min(Math.max(0, previous.selection.main.anchor), length)
      const head = Math.min(Math.max(0, previous.selection.main.head), length)

      loading = true
      try {
        view.setState(
          EditorState.create({
            doc: text,
            selection: { anchor, head },
            extensions
          })
        )
      } finally {
        loading = false
      }

      view.scrollDOM.scrollTop = scrollTop
      // CodeMirror measures after a state swap; restore one frame later so its
      // own scroll adjustment cannot win the race.
      requestAnimationFrame(() => {
        if (view.dom.isConnected) view.scrollDOM.scrollTop = scrollTop
      })
    },
    appendDoc: (suffix: string) => {
      if (suffix === '') return
      view.dispatch({
        changes: { from: view.state.doc.length, insert: suffix },
        annotations: Transaction.addToHistory.of(false)
      })
    },
    trimDocEnd: (length: number) => {
      const doc = view.state.doc
      const remove = Math.min(Math.max(0, length), doc.length)
      if (remove === 0) return
      view.dispatch({
        changes: { from: doc.length - remove, to: doc.length, insert: '' },
        annotations: Transaction.addToHistory.of(false)
      })
    },
    load: (doc: string, historySnapshot: unknown, position?: EditorPosition) => {
      const next =
        historySnapshot === undefined || historySnapshot === null
          ? null
          : restoreState(historySnapshot, doc, extensions)

      loading = true
      try {
        view.setState(next ?? EditorState.create({ doc, extensions }))
      } finally {
        loading = false
      }

      if (position !== undefined) goTo(position)
      else view.dispatch({ selection: view.state.selection, scrollIntoView: true })
    },
    applyStructural: (changes, selection) => {
      if (changes.length === 0) return
      view.dispatch({
        changes: changes.map(({ from, to, insert }) => ({ from, to, insert })),
        selection: { anchor: Math.min(Math.max(0, selection), view.state.doc.length) },
        scrollIntoView: true,
        userEvent: 'input.structure',
        annotations: isolateHistory.of('full')
      })
    },
    capture: () => ({
      scrollTop: view.scrollDOM.scrollTop,
      caret: view.state.selection.main.head
    }),
    selection: () => ({
      anchor: view.state.selection.main.anchor,
      head: view.state.selection.main.head
    }),
    restoreSelection: (selection, scrollTop) => {
      const length = view.state.doc.length
      const anchor = Math.min(Math.max(0, selection.anchor), length)
      const head = Math.min(Math.max(0, selection.head), length)

      view.dispatch({ selection: { anchor, head } })

      if (scrollTop !== undefined) {
        view.scrollDOM.scrollTop = scrollTop
        // CodeMirror measures after a transaction; restore one frame later so
        // its own scroll-into-view cannot win the race.
        requestAnimationFrame(() => {
          if (view.dom.isConnected) view.scrollDOM.scrollTop = scrollTop
        })
      }
    },
    goTo,
    focus: () => view.focus(),
    scrollTop: () => view.scrollDOM.scrollTop,
    caret: () => view.state.selection.main.head,
    refreshLinks: links.refresh,
    destroy: () => view.destroy()
  }
}
