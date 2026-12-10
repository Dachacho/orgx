/**
 * Enter inside a Markdown list, as one ordinary editing step.
 *
 * The command runs after the heading-property Enter handler, so a heading that
 * owns `deadline::` or `id::` keeps its exact precedence. A single transaction
 * continues or clears the list, so one undo puts the line back.
 */

import { isolateHistory } from '@codemirror/commands'
import type { EditorView, KeyBinding } from '@codemirror/view'
import { continueList } from '../../shared/lists'

function continueCurrentList(view: EditorView): boolean {
  const selection = view.state.selection.main
  if (!selection.empty) return false

  const result = continueList(view.state.doc.toString(), selection.head)
  if (result === null) return false

  view.dispatch({
    changes: { from: result.from, to: result.to, insert: result.insert },
    selection: { anchor: result.selection },
    scrollIntoView: true,
    userEvent: 'input.continue-list',
    annotations: isolateHistory.of('full')
  })
  return true
}

/** Enter after the heading-property and Link/State handlers, before default. */
export const listKeymap: readonly KeyBinding[] = [
  { key: 'Enter', run: continueCurrentList }
]
