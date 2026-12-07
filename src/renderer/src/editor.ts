import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory
} from '@codemirror/commands'
import { foldEffect, foldedRanges } from '@codemirror/language'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap, type KeyBinding } from '@codemirror/view'
import { outlineHeadings } from '../../shared/markdown'
import { foldKeymap, outlineExtensions } from './outline'
import {
  demoteNode,
  moveNode,
  newSibling,
  promoteNode,
  type StructuralResult
} from './structure'
import { restoreState, snapshotState, type UndoSnapshot } from './undo'

export interface OutlineEditorOptions {
  parent: HTMLElement
  doc: string
  /** A snapshot from a previous session, if the file still matches it. */
  history?: unknown
  onDocChange: (text: string) => void
  /** Fires after every document edit, with the state to persist for undo. */
  onHistoryChange?: (snapshot: UndoSnapshot) => void
  /** A one-line explanation for a structural command that did nothing. */
  onNotice?: (message: string) => void
}

export interface OutlineEditor {
  /** Put the caret at the end of the buffer and give the editor focus. */
  focusEnd: () => void
}

/** The indices of the headings whose subtrees are folded right now. */
function foldedHeadingIndices(state: EditorState): number[] {
  const headings = outlineHeadings(state.doc.toString())
  const folded: number[] = []

  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    const index = headings.findIndex(
      (heading) => heading.foldFrom === from && heading.foldTo === to
    )
    if (index !== -1) folded.push(index)
  })

  return folded
}

/**
 * Re-apply folds after a structural edit. Moves replace the buffer around the
 * folded subtree, which collapses CodeMirror's range; the heading order says
 * where the same Node ended up, so its fold can be put back.
 */
function restoreFolds(
  view: EditorView,
  foldedBefore: readonly number[],
  headingOrder: readonly number[]
): void {
  if (foldedBefore.length === 0) return

  const headings = outlineHeadings(view.state.doc.toString())
  const effects = []

  for (const oldIndex of foldedBefore) {
    const newIndex = headingOrder[oldIndex]
    const heading = newIndex === undefined ? undefined : headings[newIndex]
    if (
      heading === undefined ||
      heading.foldFrom === null ||
      heading.foldTo <= heading.foldFrom
    ) {
      continue
    }
    effects.push(foldEffect.of({ from: heading.foldFrom, to: heading.foldTo }))
  }

  if (effects.length > 0) view.dispatch({ effects })
}

function applyStructure(
  view: EditorView,
  result: StructuralResult,
  onNotice: ((message: string) => void) | undefined
): boolean {
  if (result === null) return false
  if (result.kind === 'noop') {
    onNotice?.(result.message)
    return true
  }

  const foldedBefore = foldedHeadingIndices(view.state)
  view.dispatch({
    changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
    selection: { anchor: result.selection },
    scrollIntoView: true,
    userEvent: 'input.structure',
    annotations: isolateHistory.of('full')
  })
  restoreFolds(view, foldedBefore, result.headingOrder)
  return true
}

function structureKeymap(onNotice: ((message: string) => void) | undefined): KeyBinding[] {
  const run = (command: (source: string, position: number) => StructuralResult) => {
    return (view: EditorView): boolean => {
      const result = command(view.state.doc.toString(), view.state.selection.main.head)
      return applyStructure(view, result, onNotice)
    }
  }

  const reorder = (direction: 'up' | 'down') => {
    return (view: EditorView): boolean => {
      const result = moveNode(view.state.doc.toString(), view.state.selection.main.head, direction)
      return applyStructure(view, result, onNotice)
    }
  }

  return [
    { key: 'Enter', run: run(newSibling) },
    { key: 'Tab', run: run(demoteNode), preventDefault: true },
    { key: 'Shift-Tab', run: run(promoteNode), preventDefault: true },
    { key: 'Alt-ArrowUp', run: reorder('up'), preventDefault: true },
    { key: 'Alt-ArrowDown', run: reorder('down'), preventDefault: true }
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
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      options.onDocChange(update.state.doc.toString())
      options.onHistoryChange?.(snapshotState(update.state))
    })
  ]

  const restored =
    options.history === undefined ? null : restoreState(options.history, options.doc, extensions)

  const view = new EditorView({
    parent: options.parent,
    state: restored ?? EditorState.create({ doc: options.doc, extensions })
  })

  return {
    focusEnd: () => {
      view.dispatch({
        selection: { anchor: view.state.doc.length },
        scrollIntoView: true
      })
      view.focus()
    }
  }
}
