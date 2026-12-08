/**
 * Links inside CodeMirror: styling, `[[...]]` autocomplete, and the two ways
 * to follow one.
 *
 * The buffer is never rewritten except when autocomplete inserts the target
 * text the person chose. Everything else is decoration and navigation, so a
 * file stays plain Markdown (ADR 0001 and 0003).
 */

import {
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type Range,
  type Transaction
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type KeyBinding,
  type ViewUpdate
} from '@codemirror/view'
import { rankFuzzy } from '../../shared/fuzzy'
import {
  createLinkResolver,
  extractLinks,
  isInsideFencedCode,
  type LinkResolver,
  type LinkTarget,
  type LinkTargetRecord,
  type LinkToken
} from '../../shared/links'

export interface LinkEditorOptions {
  /** Every Document and Node heading the autocomplete can offer. */
  loadTargets: () => Promise<readonly LinkTargetRecord[]>
  /** Follow a Link; Navigation owns the back stack and missing targets. */
  onFollow: (target: LinkTarget) => void
}

export interface LinkEditorController {
  /** Decoration, completion, click and keymap extensions. */
  extension: Extension
  /** The `Mod-Enter` binding must run before State cycling. */
  keymap: readonly KeyBinding[]
  /** The view is created after its extensions, so hand it over afterwards. */
  attach: (view: EditorView) => void
  /** Reload targets after a save, a create or a navigation. */
  refresh: () => void
}

interface TargetState {
  loaded: boolean
  targets: readonly LinkTargetRecord[]
  resolver: LinkResolver
}

const setTargets = StateEffect.define<readonly LinkTargetRecord[]>()

const targetsField = StateField.define<TargetState>({
  create: () => ({ loaded: false, targets: [], resolver: createLinkResolver([]) }),
  update(value, transaction) {
    let next = value
    for (const effect of transaction.effects) {
      if (effect.is(setTargets)) {
        next = { loaded: true, targets: effect.value, resolver: createLinkResolver(effect.value) }
      }
    }
    return next
  }
})

interface Completion {
  /** Offset of the `[[` that opened this completion. */
  from: number
  query: string
  all: readonly LinkTargetRecord[]
  items: readonly LinkTargetRecord[]
  active: number
}

const openCompletion = StateEffect.define<{ from: number; query: string }>()
const setCompletionItems = StateEffect.define<{
  from: number
  all: readonly LinkTargetRecord[]
}>()
const setCompletionActive = StateEffect.define<number>()
const closeCompletion = StateEffect.define<null>()

function clampActive(active: number, length: number): number {
  if (length === 0) return -1
  return Math.min(Math.max(0, active), length - 1)
}

/**
 * The text autocomplete inserts between `[[` and `]]`, or null when no text
 * can name this target. `parseLinkText` rejects `Doc#` with an empty heading,
 * so an untitled Node is only offerable through its stable `id::` value: a
 * completion must never insert a Link the parser calls dead.
 */
function insertionText(item: LinkTargetRecord): string | null {
  if (item.kind === 'document') {
    return item.title.trim() === '' ? null : item.title
  }

  if (item.title.trim() !== '' && item.documentTitle.trim() !== '') {
    return `${item.documentTitle}#${item.title}`
  }

  const id = (item.id ?? '').trim()
  return id === '' ? null : `id:${id}`
}

function filterTargets(
  all: readonly LinkTargetRecord[],
  query: string
): LinkTargetRecord[] {
  const offerable = all.filter((item) => insertionText(item) !== null)
  const needle = query.trim()
  if (needle === '') return offerable.slice(0, 50)

  return rankFuzzy(needle, offerable, (item) =>
    item.kind === 'node' ? `${item.documentTitle} ${item.title}` : item.title
  )
    .slice(0, 50)
    .map((ranked) => ranked.item)
}

/** Re-check an open completion against the buffer's new state. */
function refreshCompletion(value: Completion, transaction: Transaction): Completion | null {
  const selection = transaction.state.selection.main
  if (!selection.empty) return null

  const head = selection.head
  const from = transaction.changes.mapPos(value.from, -1)
  if (from < 0 || head < from + 2) return null

  const slice = transaction.state.doc.sliceString(from, head)
  if (!slice.startsWith('[[')) return null

  const rest = slice.slice(2)
  if (rest.includes(']]') || rest.includes('\n') || rest.includes('\r')) return null

  const items = filterTargets(value.all, rest)
  return {
    from,
    query: rest,
    all: value.all,
    items,
    active: clampActive(value.active, items.length)
  }
}

const completionField = StateField.define<Completion | null>({
  create: () => null,
  update(value, transaction) {
    let next = value

    for (const effect of transaction.effects) {
      if (effect.is(openCompletion)) {
        next = {
          from: effect.value.from,
          query: effect.value.query,
          all: [],
          items: [],
          active: 0
        }
      } else if (effect.is(setCompletionItems)) {
        if (next !== null && next.from === effect.value.from) {
          const items = filterTargets(effect.value.all, next.query)
          next = {
            ...next,
            all: effect.value.all,
            items,
            active: clampActive(next.active, items.length)
          }
        }
      } else if (effect.is(setCompletionActive)) {
        if (next !== null) next = { ...next, active: clampActive(effect.value, next.items.length) }
      } else if (effect.is(closeCompletion)) {
        next = null
      }
    }

    if (next !== null && (transaction.docChanged || transaction.selection !== undefined)) {
      next = refreshCompletion(next, transaction)
    }

    return next
  }
})

/**
 * Open autocomplete in the same transaction that typed `[[`. Dispatching from
 * a view plugin's `update` would run a transaction while one is in progress;
 * an extender is the supported seam for this.
 */
const linkTrigger = EditorState.transactionExtender.of((transaction) => {
  if (!transaction.docChanged) return null
  if (transaction.state.field(completionField) !== null) return null

  const head = transaction.state.selection.main.head
  if (head < 2) return null

  const source = transaction.state.doc.toString()
  if (transaction.state.doc.sliceString(head - 2, head) !== '[[') return null
  if (isInsideFencedCode(source, head - 2)) return null

  return { effects: openCompletion.of({ from: head - 2, query: '' }) }
})

/**
 * The Link at a caret or click. A caret counts as inside only strictly between
 * the brackets, so `Mod-Enter` after `]]` still cycles State; a click may land
 * on either bracket and follow.
 */
function tokenAt(state: EditorState, position: number, caret = false): LinkToken | null {
  for (const token of extractLinks(state.doc.toString())) {
    const inside = caret
      ? position > token.from && position < token.to
      : position >= token.from && position < token.to
    if (inside) return token
  }
  return null
}

class LinkHighlighter {
  decorations: DecorationSet

  constructor(view: EditorView) {
    this.decorations = this.build(view)
  }

  update(update: ViewUpdate): void {
    const targetsChanged =
      update.startState.field(targetsField) !== update.state.field(targetsField)
    if (update.docChanged || targetsChanged) this.decorations = this.build(update.view)
  }

  private build(view: EditorView): DecorationSet {
    const source = view.state.doc.toString()
    const targetState = view.state.field(targetsField)
    const known = targetState.loaded
    const decorations: Range<Decoration>[] = []

    for (const token of extractLinks(source)) {
      if (token.target === null) continue

      const unresolved =
        known && targetState.resolver.resolve(token.target).kind !== 'resolved'
      const linkClass = unresolved ? 'cm-link cm-link-unresolved' : 'cm-link'
      const bracketClass = unresolved
        ? 'cm-link-bracket cm-link-bracket-unresolved'
        : 'cm-link-bracket'

      decorations.push(
        Decoration.mark({ class: linkClass }).range(token.from + 2, token.to - 2)
      )
      decorations.push(Decoration.mark({ class: bracketClass }).range(token.from, token.from + 2))
      decorations.push(Decoration.mark({ class: bracketClass }).range(token.to - 2, token.to))
    }

    return Decoration.set(decorations, true)
  }
}

const linkHighlighter = ViewPlugin.fromClass(LinkHighlighter, {
  decorations: (plugin) => plugin.decorations
})

function acceptCompletion(view: EditorView, index?: number): boolean {
  const completion = view.state.field(completionField)
  if (completion === null) return false

  const item = completion.items[index ?? completion.active]
  if (item === undefined) return false

  const text = insertionText(item)
  if (text === null) return false

  const insert = `[[${text}]]`
  const head = view.state.selection.main.head
  view.dispatch({
    changes: { from: completion.from, to: head, insert },
    selection: { anchor: completion.from + insert.length },
    effects: closeCompletion.of(null),
    scrollIntoView: true,
    userEvent: 'input.link'
  })
  return true
}

function moveCompletion(view: EditorView, delta: number): boolean {
  const completion = view.state.field(completionField)
  if (completion === null || completion.items.length === 0) return false

  const active =
    (completion.active + delta + completion.items.length) % completion.items.length
  view.dispatch({ effects: setCompletionActive.of(active) })
  return true
}

/** The Link editor's pieces, wired to one Navigation-owned follow callback. */
export function createLinkEditor(options: LinkEditorOptions): LinkEditorController {
  let attached: EditorView | null = null
  let refreshToken = 0

  async function refresh(): Promise<void> {
    const view = attached
    if (view === null) return

    const token = ++refreshToken
    let targets: readonly LinkTargetRecord[]
    try {
      targets = await options.loadTargets()
    } catch {
      return
    }

    if (token !== refreshToken || attached !== view) return

    const effects: StateEffect<unknown>[] = [setTargets.of(targets)]
    const completion = view.state.field(completionField)
    if (completion !== null) {
      effects.push(setCompletionItems.of({ from: completion.from, all: targets }))
    }
    view.dispatch({ effects })
  }

  class LinkCompletionView {
    private readonly popup: HTMLDivElement
    private readonly handleScroll: () => void
    private frame: number | null = null
    private requestedFrom = -1

    constructor(private readonly view: EditorView) {
      this.popup = document.createElement('div')
      this.popup.className = 'link-complete'
      this.popup.hidden = true
      this.popup.setAttribute('role', 'listbox')
      this.popup.setAttribute('aria-label', 'Link targets')
      document.body.append(this.popup)

      this.handleScroll = () => this.render()
      view.scrollDOM.addEventListener('scroll', this.handleScroll)
    }

    update(update: ViewUpdate): void {
      const previous = update.startState.field(completionField)
      const open = update.state.field(completionField)
      if (open !== null && open.all.length === 0 && this.requestedFrom !== open.from) {
        this.requestedFrom = open.from
        void refresh()
      }
      if (open === null) this.requestedFrom = -1

      if (
        previous !== open ||
        update.docChanged ||
        update.selectionSet ||
        update.geometryChanged
      ) {
        this.render()
      }
    }

    destroy(): void {
      if (this.frame !== null) window.cancelAnimationFrame(this.frame)
      this.view.scrollDOM.removeEventListener('scroll', this.handleScroll)
      this.popup.remove()
    }

    private render(): void {
      const completion = this.view.state.field(completionField)
      if (completion === null || completion.items.length === 0) {
        this.popup.hidden = true
        this.popup.replaceChildren()
        return
      }

      const rows = completion.items.map((item, index) => {
        const row = document.createElement('div')
        row.className = 'link-complete-row'
        row.setAttribute('role', 'option')
        row.setAttribute('aria-selected', index === completion.active ? 'true' : 'false')
        row.dataset.kind = item.kind
        if (index === completion.active) row.classList.add('link-complete-row-active')

        const label = document.createElement('span')
        label.className = 'link-complete-title'
        label.textContent = item.title === '' ? '(untitled heading)' : item.title

        const detail = document.createElement('span')
        detail.className = 'link-complete-path'
        if (item.kind === 'node') {
          detail.textContent =
            item.headingPath === '' || item.headingPath === item.documentTitle
              ? item.documentTitle
              : `${item.documentTitle} › ${item.headingPath}`
        }

        const meta = document.createElement('span')
        meta.className = 'link-complete-meta'
        meta.textContent = item.kind === 'node' ? 'Node' : 'Document'

        row.append(label, detail, meta)
        row.addEventListener('mousedown', (event) => {
          event.preventDefault()
          acceptCompletion(this.view, index)
        })
        return row
      })

      this.popup.replaceChildren(...rows)
      this.popup.hidden = false
      // Measuring the layout is forbidden while CodeMirror is still updating,
      // so place the popup on the next frame.
      this.schedulePosition()
    }

    private schedulePosition(): void {
      if (this.frame !== null) return

      this.frame = window.requestAnimationFrame(() => {
        this.frame = null
        this.position()
        const active = this.popup.querySelector('.link-complete-row-active')
        if (active instanceof HTMLElement) active.scrollIntoView({ block: 'nearest' })
      })
    }

    private position(): void {
      if (this.popup.hidden) return

      const coords = this.view.coordsAtPos(this.view.state.selection.main.head)
      if (coords === null) {
        this.popup.hidden = true
        return
      }

      const rect = this.popup.getBoundingClientRect()
      const width = rect.width || 300
      const left = Math.min(
        Math.max(8, coords.left),
        Math.max(8, window.innerWidth - width - 8)
      )

      let top = coords.bottom + 4
      if (rect.height > 0 && top + rect.height > window.innerHeight - 8) {
        top = Math.max(8, coords.top - rect.height - 4)
      }

      this.popup.style.left = `${left}px`
      this.popup.style.top = `${top}px`
    }
  }

  const completionView = ViewPlugin.fromClass(LinkCompletionView)

  const viewHandlers = EditorView.domEventHandlers({
    keydown(event, view) {
      // Esc belongs to the popup while it is open; stopping propagation keeps
      // the window-level back-stack shortcut from also firing.
      if (event.key !== 'Escape') return false
      if (view.state.field(completionField) === null) return false

      event.preventDefault()
      event.stopPropagation()
      view.dispatch({ effects: closeCompletion.of(null) })
      return true
    },
    blur(_event, view) {
      if (view.state.field(completionField) === null) return false
      view.dispatch({ effects: closeCompletion.of(null) })
      return false
    },
    mousedown(event, view) {
      if (event.button !== 0) return false

      const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
      if (position === null) return false

      const token = tokenAt(view.state, position)
      if (token === null || token.target === null) return false

      const caretLine = view.state.doc.lineAt(view.state.selection.main.head).number
      const tokenLine = view.state.doc.lineAt(token.from).number
      if (!event.altKey && caretLine === tokenLine) return false

      event.preventDefault()
      options.onFollow(token.target)
      return true
    }
  })

  const keymap: KeyBinding[] = [
    {
      key: 'Mod-Enter',
      preventDefault: true,
      run: (view) => {
        const token = tokenAt(view.state, view.state.selection.main.head, true)
        if (token === null || token.target === null) return false
        options.onFollow(token.target)
        return true
      }
    },
    { key: 'ArrowDown', run: (view) => moveCompletion(view, 1) },
    { key: 'ArrowUp', run: (view) => moveCompletion(view, -1) },
    { key: 'Enter', run: (view) => acceptCompletion(view) },
    { key: 'Tab', run: (view) => acceptCompletion(view) }
  ]

  return {
    keymap,
    extension: [
      targetsField,
      completionField,
      linkTrigger,
      linkHighlighter,
      completionView,
      viewHandlers
    ],
    attach: (view) => {
      attached = view
    },
    refresh: () => {
      void refresh()
    }
  }
}
