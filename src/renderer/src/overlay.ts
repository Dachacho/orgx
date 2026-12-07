/**
 * One shell for every overlay: the `⌘K` switcher, `⌘F` search and any future
 * palette. It owns focus trapping, arrow-key movement, Esc and the calm row
 * rhythm; the caller owns what the rows mean.
 */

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

export interface OverlayConfig {
  label: string
  placeholder: string
  initialQuery?: string
  rows: (query: string) => OverlayRow[] | Promise<OverlayRow[]>
  /** The calm line shown when there is nothing to list. */
  empty?: (query: string) => string | null
  onClose?: () => void
}

let overlayId = 0

export class OverlayHost {
  private root: HTMLElement | null = null
  private input: HTMLInputElement | null = null
  private list: HTMLElement | null = null
  private emptyLine: HTMLElement | null = null
  private config: OverlayConfig | null = null
  private rows: OverlayRow[] = []
  private active = -1
  private token = 0
  private previousFocus: HTMLElement | null = null

  isOpen(): boolean {
    return this.root !== null
  }

  open(config: OverlayConfig): void {
    if (this.root !== null) this.close()

    overlayId += 1
    const listId = `overlay-list-${overlayId}`
    this.config = config
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const root = document.createElement('div')
    root.className = 'overlay-root'
    root.dataset.revealZone = 'overlay'

    const scrim = document.createElement('div')
    scrim.className = 'overlay-scrim'
    scrim.addEventListener('click', () => this.close())

    const panel = document.createElement('div')
    panel.className = 'overlay'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', config.label)

    const input = document.createElement('input')
    input.className = 'overlay-input'
    input.type = 'text'
    input.placeholder = config.placeholder
    input.value = config.initialQuery ?? ''
    input.autocomplete = 'off'
    input.spellcheck = false
    input.setAttribute('aria-controls', listId)
    input.setAttribute('aria-autocomplete', 'list')
    input.setAttribute('role', 'combobox')
    input.setAttribute('aria-expanded', 'true')

    const list = document.createElement('ul')
    list.className = 'overlay-list'
    list.id = listId
    list.setAttribute('role', 'listbox')

    const empty = document.createElement('div')
    empty.className = 'overlay-empty'
    empty.hidden = true

    panel.append(input, list, empty)
    root.append(scrim, panel)
    document.body.append(root)

    this.root = root
    this.input = input
    this.list = list
    this.emptyLine = empty

    input.addEventListener('input', () => {
      void this.render(input.value)
    })

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.close()
        return
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault()
        this.move(1)
        return
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault()
        this.move(-1)
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        this.activate(this.active)
        return
      }

      if (event.key === 'Tab') {
        // The shell is modal: focus stays on its input and its rows react to
        // the arrow keys, so Tab cannot walk out into the page behind it.
        event.preventDefault()
        input.focus()
      }
    })

    input.focus()
    void this.render(input.value)
  }

  close(): void {
    if (this.root === null) return

    const config = this.config
    this.root.remove()
    this.root = null
    this.input = null
    this.list = null
    this.emptyLine = null
    this.config = null
    this.rows = []
    this.active = -1
    this.token += 1

    config?.onClose?.()

    if (this.previousFocus !== null && this.previousFocus.isConnected) {
      this.previousFocus.focus()
    }
    this.previousFocus = null
  }

  private async render(query: string): Promise<void> {
    const config = this.config
    if (config === null) return

    const token = ++this.token
    let rows: OverlayRow[]
    try {
      rows = await config.rows(query)
    } catch {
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

    const message = this.config?.empty?.(query) ?? null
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
