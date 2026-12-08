/**
 * One shell for every overlay: the `⌘K` switcher, `⌘F` search and any future
 * palette. It owns focus trapping, arrow-key movement, Esc and the calm row
 * rhythm; the caller owns what the rows mean.
 */

import type { RevealContextId } from './reveal'

export interface OverlayDetail {
  text: string
  matchStart: number
  matchLength: number
}

export interface OverlayRow {
  id: string
  /** The main line. */
  label: string
  /** A muted path or heading line under the label. */
  path?: string
  /** A snippet with one highlighted span. */
  detail?: OverlayDetail
  /** The right-hand result type, e.g. `Document`, `Node`, `Action`. */
  meta?: string
  /** The key that activates the row. */
  hint?: string
  run: () => void
}

interface OverlayBase {
  label: string
  placeholder: string
  initialQuery?: string
  /** The Reveal context this overlay claims. */
  revealZone?: RevealContextId
  onClose?: () => void
}

/** A palette that lists rows and opens the active one with Enter. */
export interface OverlayListConfig extends OverlayBase {
  kind: 'list'
  rows: (query: string) => OverlayRow[] | Promise<OverlayRow[]>
  /** The calm line shown when there is nothing to list. */
  empty?: (query: string) => string | null
}

/** A live badge inside the input bar, e.g. a capture State or parsed date. */
export interface OverlayBadge {
  text: string
  /** A stable hook for styling and tests: `state`, `date`, … */
  kind?: string
  /** Marks a State badge so it can reuse the TODO / DONE colors. */
  state?: 'TODO' | 'DONE'
}

/** One input line that submits its text; Enter's effect belongs to the caller. */
export interface OverlaySubmitConfig extends OverlayBase {
  kind: 'submit'
  /** Live badges inside the input bar, in reading order. */
  badges?: (query: string) => readonly OverlayBadge[]
  /** Resolves true when the overlay should close; false keeps the words for another try. */
  submit: (query: string) => boolean | Promise<boolean>
}

export type OverlayConfig = OverlayListConfig | OverlaySubmitConfig

let overlayId = 0

export class OverlayHost {
  private root: HTMLElement | null = null
  private input: HTMLInputElement | null = null
  private badgeHost: HTMLElement | null = null
  private list: HTMLElement | null = null
  private emptyLine: HTMLElement | null = null
  private config: OverlayConfig | null = null
  private rows: OverlayRow[] = []
  private active = -1
  private token = 0
  private submitting = false
  private previousFocus: HTMLElement | null = null

  /**
   * Overlay keys are handled at the document while the shell is open, not on
   * the input alone. Clicking non-focusable panel padding moves focus to
   * `<body>`, where an input-scoped listener never hears Esc or the arrows.
   */
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (this.root === null || this.input === null) return

    // An IME candidate window owns Enter/Escape while it is composing.
    if (event.isComposing || event.keyCode === 229) return

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      // An in-flight write must settle before the shell can disappear.
      if (this.submitting) return
      this.close()
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      event.stopPropagation()
      this.move(1)
      return
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      this.move(-1)
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      if (this.config?.kind === 'submit') void this.submit()
      else this.activate(this.active)
      return
    }

    if (event.key === 'Tab') {
      // The shell is modal: focus stays on its input and its rows react to
      // the arrow keys, so Tab cannot walk out into the page behind it.
      event.preventDefault()
      event.stopPropagation()
      this.input.focus()
    }
  }

  /** Pull focus back if anything outside the shell claims it while open. */
  private readonly onFocusIn = (event: FocusEvent): void => {
    const root = this.root
    if (root === null) return
    if (event.target instanceof Node && root.contains(event.target)) return
    this.input?.focus()
  }

  isOpen(): boolean {
    return this.root !== null
  }

  /** The Reveal context the open overlay claims, or null when closed. */
  zone(): RevealContextId | null {
    return this.config?.revealZone ?? null
  }

  open(config: OverlayConfig): void {
    if (this.root !== null) this.close()

    overlayId += 1
    const listId = `overlay-list-${overlayId}`
    this.config = config
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const root = document.createElement('div')
    root.className = 'overlay-root'
    root.dataset.revealZone = config.revealZone ?? 'overlay'

    const scrim = document.createElement('div')
    scrim.className = 'overlay-scrim'
    scrim.addEventListener('click', () => {
      // A click outside must not hide the shell mid-write either. Keep focus on
      // the input so a rejected submit cannot drop the caret to `<body>`.
      if (this.submitting) {
        this.input?.focus()
        return
      }
      this.close()
    })

    const panel = document.createElement('div')
    panel.className = 'overlay'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', config.label)

    // Padding and gaps inside the panel are not focusable. Swallow their
    // mousedown so the input keeps focus and its caret, then refocus in case
    // the browser moved focus anyway (middle-click, click on empty list space).
    panel.addEventListener('mousedown', (event) => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, button, select, a, [contenteditable]') !== null
      ) {
        return
      }
      event.preventDefault()
      this.input?.focus()
    })
    panel.addEventListener('click', (event) => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, button, select, a, [contenteditable]') !== null
      ) {
        return
      }
      this.input?.focus()
    })

    const inputBar = document.createElement('div')
    inputBar.className = 'overlay-input-bar'
    if (config.kind !== 'list') inputBar.classList.add('overlay-input-bar-solo')

    const input = document.createElement('input')
    input.className = 'overlay-input'
    input.type = 'text'
    input.placeholder = config.placeholder
    input.value = config.initialQuery ?? ''
    input.autocomplete = 'off'
    input.spellcheck = false
    if (config.kind === 'list') {
      input.setAttribute('aria-controls', listId)
      input.setAttribute('aria-autocomplete', 'list')
      input.setAttribute('role', 'combobox')
      input.setAttribute('aria-expanded', 'true')
    }

    inputBar.append(input)

    const badgeHost = document.createElement('span')
    badgeHost.className = 'overlay-badges'
    badgeHost.hidden = true
    if (config.kind === 'submit' && config.badges !== undefined) inputBar.append(badgeHost)

    const list = document.createElement('ul')
    list.className = 'overlay-list'
    list.id = listId
    list.setAttribute('role', 'listbox')

    const empty = document.createElement('div')
    empty.className = 'overlay-empty'
    empty.hidden = true

    panel.append(inputBar, list, empty)
    root.append(scrim, panel)
    document.body.append(root)

    this.root = root
    this.input = input
    this.badgeHost = config.kind === 'submit' && config.badges !== undefined ? badgeHost : null
    this.list = list
    this.emptyLine = empty

    input.addEventListener('input', () => {
      this.renderBadges(input.value)
      void this.render(input.value)
    })

    // Capture phase so nothing under the shell can consume Esc, Tab or the
    // arrows before the overlay sees them.
    document.addEventListener('keydown', this.onKeydown, true)
    document.addEventListener('focusin', this.onFocusIn, true)

    input.focus()
    this.renderBadges(input.value)
    void this.render(input.value)
  }

  close(): void {
    if (this.root === null) return

    document.removeEventListener('keydown', this.onKeydown, true)
    document.removeEventListener('focusin', this.onFocusIn, true)

    const config = this.config
    this.root.remove()
    this.root = null
    this.input = null
    this.badgeHost = null
    this.list = null
    this.emptyLine = null
    this.config = null
    this.rows = []
    this.active = -1
    this.submitting = false
    this.token += 1

    // Focus first, then let the caller restore caret and scroll after the
    // browser has moved focus; otherwise focusing would undo the restore.
    const target = this.focusTarget()
    if (target !== null) target.focus()
    this.previousFocus = null

    config?.onClose?.()
  }

  /**
   * Where focus should land after the overlay closes. A caller may rebuild the
   * list under the overlay (the sidebar and Agenda do), detaching the element
   * that had focus. The stable data attributes identify its replacement, so
   * focus follows the thing the person was on rather than the node itself.
   */
  private focusTarget(): HTMLElement | null {
    const previous = this.previousFocus
    if (previous === null) return null
    if (previous.isConnected) return previous

    const anchor = previous.closest<HTMLElement>('[data-document-path], [data-nav]')
    if (anchor === null) return null

    const documentPath = anchor.dataset.documentPath
    const nav = anchor.dataset.nav
    const offset = anchor.dataset.offset

    if (documentPath !== undefined) {
      const selector =
        `[data-document-path=${JSON.stringify(documentPath)}]` +
        (offset === undefined ? '' : `[data-offset=${JSON.stringify(offset)}]`)
      return document.querySelector<HTMLElement>(selector)
    }

    if (nav !== undefined) {
      return document.querySelector<HTMLElement>(`[data-nav=${JSON.stringify(nav)}]`)
    }

    return null
  }

  /** Render the optional live badges; an invalid or partial date shows none. */
  private renderBadges(query: string): void {
    const host = this.badgeHost
    const config = this.config
    if (host === null || config?.kind !== 'submit') return

    const badges = (config.badges?.(query) ?? []).filter((badge) => badge.text !== '')
    host.replaceChildren(
      ...badges.map((entry) => {
        const badge = document.createElement('span')
        badge.className = 'overlay-badge'
        if (entry.kind !== undefined) badge.dataset.kind = entry.kind
        if (entry.state !== undefined) {
          badge.dataset.state = entry.state
          badge.classList.add('overlay-state-badge')
        }
        badge.textContent = entry.text
        return badge
      })
    )
    host.hidden = badges.length === 0
  }

  /** Enter for a submit overlay: the caller decides whether it closes. */
  private async submit(): Promise<void> {
    const config = this.config
    const input = this.input
    if (config?.kind !== 'submit' || input === null || this.submitting) return

    this.submitting = true
    let accepted = false
    try {
      accepted = await config.submit(input.value)
    } catch {
      accepted = false
    } finally {
      this.submitting = false
    }

    if (accepted && this.config === config) this.close()
  }

  private async render(query: string): Promise<void> {
    const config = this.config
    if (config === null) return

    const token = ++this.token
    let rows: OverlayRow[]
    if (config.kind === 'list') {
      try {
        rows = await config.rows(query)
      } catch {
        rows = []
      }
    } else {
      rows = []
    }

    if (token !== this.token || this.root === null) return

    this.rows = rows
    this.active = rows.length > 0 ? 0 : -1
    this.renderRows(query)
  }

  private renderRows(query: string): void {
    const list = this.list
    const empty = this.emptyLine
    if (list === null || empty === null) return

    const items = this.rows.map((row, index) => {
      const item = document.createElement('li')
      item.className = 'overlay-row'
      item.id = `${list.id}-row-${index}`
      item.dataset.rowId = row.id
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', index === this.active ? 'true' : 'false')
      item.tabIndex = -1
      if (index === this.active) item.classList.add('overlay-row-active')

      const main = document.createElement('span')
      main.className = 'overlay-row-main'

      const label = document.createElement('span')
      label.className = 'overlay-row-title'
      label.textContent = row.label
      main.append(label)

      if (row.path !== undefined && row.path !== '') {
        const path = document.createElement('span')
        path.className = 'overlay-row-path'
        path.textContent = row.path
        main.append(path)
      }

      if (row.detail !== undefined) {
        const snippet = document.createElement('span')
        snippet.className = 'overlay-row-snippet'
        appendHighlighted(snippet, row.detail)
        main.append(snippet)
      }

      const aside = document.createElement('span')
      aside.className = 'overlay-row-aside'

      if (row.meta !== undefined) {
        const meta = document.createElement('span')
        meta.className = 'overlay-row-type'
        meta.textContent = row.meta
        aside.append(meta)
      }

      const keycap = document.createElement('kbd')
      keycap.className = 'overlay-keycap'
      keycap.textContent = row.hint ?? '↩'
      aside.append(keycap)

      item.append(main, aside)
      item.addEventListener('click', () => this.activate(index))
      return item
    })

    list.replaceChildren(...items)
    list.hidden = items.length === 0
    this.input?.setAttribute('aria-activedescendant', items[this.active]?.id ?? '')

    const config = this.config
    const message = config?.kind === 'list' ? config.empty?.(query) ?? null : null
    empty.textContent = message ?? ''
    empty.hidden = message === null || items.length > 0
  }

  private move(delta: number): void {
    if (this.rows.length === 0) return
    this.active = (this.active + delta + this.rows.length) % this.rows.length
    this.updateActive()
  }

  private updateActive(): void {
    const list = this.list
    if (list === null) return

    const items = [...list.querySelectorAll<HTMLElement>('.overlay-row')]
    items.forEach((item, index) => {
      const active = index === this.active
      item.classList.toggle('overlay-row-active', active)
      item.setAttribute('aria-selected', active ? 'true' : 'false')
      if (active) item.scrollIntoView({ block: 'nearest' })
    })

    const activeItem = items[this.active]
    this.input?.setAttribute('aria-activedescendant', activeItem?.id ?? '')
  }

  private activate(index: number): void {
    const row = this.rows[index]
    if (row === undefined) return

    this.close()
    row.run()
  }
}

/** Build a text node plus one `mark` for the matched span. */
function appendHighlighted(parent: HTMLElement, detail: OverlayDetail): void {
  const start = Math.max(0, Math.min(detail.matchStart, detail.text.length))
  const end = Math.max(start, Math.min(start + detail.matchLength, detail.text.length))

  if (start > 0) parent.append(document.createTextNode(detail.text.slice(0, start)))

  const mark = document.createElement('mark')
  mark.className = 'overlay-match'
  mark.textContent = detail.text.slice(start, end)
  parent.append(mark)

  if (end < detail.text.length) parent.append(document.createTextNode(detail.text.slice(end)))
}
