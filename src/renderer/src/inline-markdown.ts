/**
 * Inline Markdown and external URLs inside CodeMirror.
 *
 * Every decoration is a `mark` or a `line`: no text is replaced, hidden or
 * rewritten, so the buffer stays the exact Markdown on disk (ADR 0003). URLs
 * mirror `[[Links]]` interaction — a click off the caret line opens the URL,
 * while on the caret line the click places the caret and `Mod-Enter` or an
 * `Alt`-click opens it.
 */

import type { Extension, Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type KeyBinding,
  type ViewUpdate
} from '@codemirror/view'
import {
  externalUrlAt,
  fencedCodeLines,
  inlineMarkdownSpans,
  type InlineMarkdownKind
} from '../../shared/inline-markdown'

export interface InlineMarkdownOptions {
  /** Open a URL after the main process has re-checked its protocol. */
  onOpenExternalUrl: (url: string) => void
}

export interface InlineMarkdownController {
  extension: Extension
  /** The URL keys run after `[[Link]]` and before State cycling. */
  keymap: readonly KeyBinding[]
}

const CLASS_BY_KIND: Record<InlineMarkdownKind, string> = {
  bold: 'cm-md-bold',
  italic: 'cm-md-italic',
  strike: 'cm-md-strike',
  'emphasis-delimiter': 'cm-md-delimiter',
  code: 'cm-md-code',
  'code-delimiter': 'cm-md-delimiter cm-md-code-delimiter',
  url: 'cm-external-url',
  'list-marker': 'cm-md-list-marker'
}

class InlineMarkdownHighlighter {
  decorations: DecorationSet

  constructor(view: EditorView) {
    this.decorations = this.build(view)
  }

  update(update: ViewUpdate): void {
    if (update.docChanged) this.decorations = this.build(update.view)
  }

  private build(view: EditorView): DecorationSet {
    const source = view.state.doc.toString()
    const decorations: Range<Decoration>[] = []

    for (const line of fencedCodeLines(source)) {
      decorations.push(
        Decoration.line({
          class: 'cm-md-fenced',
          attributes: { 'data-fenced': 'true' }
        }).range(line.from)
      )
    }

    for (const span of inlineMarkdownSpans(source)) {
      const className = CLASS_BY_KIND[span.kind]
      decorations.push(
        Decoration.mark({
          class: className,
          attributes:
            span.kind === 'url' ? { 'data-url': span.url ?? '' } : undefined
        }).range(span.from, span.to)
      )
    }

    return Decoration.set(decorations, true)
  }
}

const inlineMarkdownHighlighter = ViewPlugin.fromClass(InlineMarkdownHighlighter, {
  decorations: (plugin) => plugin.decorations
})

/** The inline presentation and URL interaction for one editor view. */
export function createInlineMarkdown(
  options: InlineMarkdownOptions
): InlineMarkdownController {
  const open = (view: EditorView, position: number): boolean => {
    const url = externalUrlAt(view.state.doc.toString(), position)
    if (url === null || url.url === undefined) return false
    options.onOpenExternalUrl(url.url)
    return true
  }

  const viewHandlers = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return false

      const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
      if (position === null) return false

      const url = externalUrlAt(view.state.doc.toString(), position)
      if (url === null) return false

      const caretLine = view.state.doc.lineAt(view.state.selection.main.head).number
      const urlLine = view.state.doc.lineAt(url.from).number
      if (!event.altKey && caretLine === urlLine) return false

      event.preventDefault()
      open(view, position)
      return true
    }
  })

  const keymap: KeyBinding[] = [
    {
      key: 'Mod-Enter',
      preventDefault: true,
      run: (view) => open(view, view.state.selection.main.head)
    }
  ]

  return {
    keymap,
    extension: [inlineMarkdownHighlighter, viewHandlers]
  }
}
