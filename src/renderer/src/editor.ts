import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory
} from '@codemirror/commands'
import { foldEffect } from '@codemirror/language'
import { EditorState, Transaction, type Extension } from '@codemirror/state'
import { EditorView, keymap, type KeyBinding } from '@codemirror/view'
import {
  foldKeymap,
  foldableRange,
  foldedSubtreeIndices,
  outlineExtensions,
  outlineOf
} from './outline'
import {
  demoteNode,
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
  /**
   * Replace the buffer after the disk changed under a clean editor. The
   * caret is clamped into the new text and the change never enters undo.
   */
  replaceDoc: (text: string) => void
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

  const reorderDeferred = (): boolean => {
    // The default keymap would move the raw line, which can split a list or a
    // code fence. Reordering waits for the drag path in ticket 12.
    onNotice?.('Keyboard reorder is not in this cut yet.')
    return true
  }

  return [
    { key: 'Alt-Enter', run: run(newSibling), preventDefault: true },
    { key: 'Tab', run: run(demoteNode), preventDefault: true },
    { key: 'Shift-Tab', run: run(promoteNode), preventDefault: true },
    { key: 'Alt-ArrowUp', run: reorderDeferred, preventDefault: true },
    { key: 'Alt-ArrowDown', run: reorderDeferred, preventDefault: true }
  ]
}

/**
 * The editing surface: CodeMirror over the raw Markdown buffer, with the
 * outline extensions layered on. The buffer is the document; nothing here
 * parses, rewrites or reflows it.
 */
export function createOutlineEditor(options: OutlineEditorOptions): OutlineEditor {
  const extensions: Extension = [
    keymap.of([
      ...structureKeymap(options.onNotice),
      ...taskKeymap(options.onNotice),
      ...historyKeymap,
      ...foldKeymap,
      ...defaultKeymap
    ]),
    history(),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off',
      'aria-label': 'Document'
    }),
    outlineExtensions,
    taskExtensions(options.onNotice),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) options.onDocChange(update.state.doc.toString())
    })
  ]

  const restored =
    options.history === undefined ? null : restoreState(options.history, options.doc, extensions)

  const view = new EditorView({
    parent: options.parent,
    state: restored ?? EditorState.create({ doc: options.doc, extensions })
  })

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
    replaceDoc: (text: string) => {
      const current = view.state.doc
      if (current.toString() === text) return

      const head = Math.min(view.state.selection.main.head, text.length)
      view.dispatch({
        changes: { from: 0, to: current.length, insert: text },
        selection: { anchor: head },
        scrollIntoView: true,
        annotations: Transaction.addToHistory.of(false)
      })
    }
  }
}
