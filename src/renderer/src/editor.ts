import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { foldKeymap, outlineExtensions } from './outline'

export interface OutlineEditorOptions {
  parent: HTMLElement
  doc: string
  onDocChange: (text: string) => void
}

export interface OutlineEditor {
  view: EditorView
  /** Put the caret at the end of the buffer and give the editor focus. */
  focusEnd: () => void
  destroy: () => void
}

/**
 * The editing surface: CodeMirror over the raw Markdown buffer, with the
 * outline extensions layered on. The buffer is the document; nothing here
 * parses, rewrites or reflows it.
 */
export function createOutlineEditor(options: OutlineEditorOptions): OutlineEditor {
  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        history(),
        keymap.of([...foldKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          spellcheck: 'false',
          autocapitalize: 'off',
          autocomplete: 'off',
          'aria-label': 'Document'
        }),
        outlineExtensions,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) options.onDocChange(update.state.doc.toString())
        })
      ]
    })
  })

  return {
    view,
    focusEnd: () => {
      view.dispatch({
        selection: { anchor: view.state.doc.length },
        scrollIntoView: true
      })
      view.focus()
    },
    destroy: () => view.destroy()
  }
}
