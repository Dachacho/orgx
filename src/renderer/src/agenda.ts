/**
 * The Agenda view: two quiet tabs (`Open` and `Done N`) over the derived
 * sections, plus the explicit Close controls that settle finished Tasks.
 *
 * It owns only rendering and selection. The Workspace data, the back stack and
 * the atomic State / close writes belong to the navigator, so this file can
 * stay a quiet presentation layer.
 */

import type { Agenda, AgendaRow, AgendaSection } from '../../shared/agenda'
import { isMac } from './commands'
import type { RevealContextId } from './reveal'

type AgendaTab = 'open' | 'done'

export interface AgendaCallbacks {
  /** Open the row's Node in its Document (and push the Agenda back). */
  onJump: (row: AgendaRow) => void
  /** Toggle a Task between TODO and DONE on disk. */
  onToggle: (row: AgendaRow) => void
  /** Write `closed:: YYYY-MM-DD` to a finished Task. */
  onCloseTask: (row: AgendaRow) => void
  /** Close every finished Task in the Done tab in one step. */
  onCloseAll: () => void
  /** Esc / the back path left the Agenda. */
  onClose: () => void
  /** Keep the Reveal line aligned with the active Agenda tab. */
  onRevealZone?: (zone: Extract<RevealContextId, 'agenda' | 'agenda-done'>) => void
}

export class AgendaView {
  private agenda: Agenda | null = null
  private tab: AgendaTab = 'open'
  private rows: AgendaRow[] = []
  private rowElements: HTMLElement[] = []
  private active = -1
  private open = false
  /** Remember the row across a jump, so returning lands on it where possible. */
  private lastSelectedId: string | null = null

  constructor(
    private readonly root: HTMLElement,
    private readonly sectionsElement: HTMLElement,
    private readonly tabsElement: HTMLElement,
    private readonly closeAllElement: HTMLButtonElement,
    private readonly callbacks: AgendaCallbacks
  ) {
    this.root.dataset.revealZone = 'agenda'
    this.root.tabIndex = -1

    this.closeAllElement.addEventListener('click', () => {
      // The list is rebuilt under the button; keep keyboard navigation alive.
      this.root.focus()
      this.callbacks.onCloseAll()
    })
  }

  isOpen(): boolean {
    return this.open
  }

  /** Show a freshly built Agenda, keeping the tab, selection and scroll. */
  show(agenda: Agenda): void {
    const selectedId = this.rows[this.active]?.id ?? this.lastSelectedId ?? undefined
    const wasOpen = this.open

    this.agenda = agenda
    this.open = true
    this.root.hidden = false
    // Every fresh open starts on Open; an in-place refresh keeps the tab.
    if (!wasOpen) {
      this.tab = 'open'
      this.syncRevealZone(false)
    }

    this.rows = this.rowsForTab()
    const surviving =
      selectedId === undefined ? -1 : this.rows.findIndex((row) => row.id === selectedId)
    this.active =
      surviving >= 0
        ? surviving
        : this.rows.length === 0
          ? -1
          : Math.min(Math.max(this.active, 0), this.rows.length - 1)

    this.render()
    this.lastSelectedId = this.rows[this.active]?.id ?? null

    if (!wasOpen) this.root.focus()
    // An in-place refresh keeps the person's scroll; the active row may have
    // moved, but yanking the list under them is worse than a quiet selection.
  }

  hide(): void {
    this.lastSelectedId = this.rows[this.active]?.id ?? this.lastSelectedId
    this.open = false
    this.tab = 'open'
    this.root.dataset.revealZone = 'agenda'
    this.agenda = null
    this.root.hidden = true
    this.rows = []
    this.rowElements = []
    this.active = -1
    this.sectionsElement.replaceChildren()
    this.tabsElement.replaceChildren()
    this.closeAllElement.hidden = true
  }

  /** The one key handler the window delegates to while the Agenda is open. */
  handleKeydown(event: KeyboardEvent): boolean {
    if (!this.open) return false
    if (event.metaKey || event.ctrlKey || event.altKey) return false

    switch (event.key) {
      case 'ArrowLeft':
        this.setTab('open')
        return true
      case 'ArrowRight':
        this.setTab('done')
        return true
      case '1':
        this.setTab('open')
        return true
      case '2':
        this.setTab('done')
        return true
      case 'c':
      case 'C': {
        if (this.tab !== 'done') return false
        if (event.shiftKey) {
          if (this.rows.length === 0) return false
          this.callbacks.onCloseAll()
          return true
        }
        const row = this.rows[this.active]
        if (row === undefined) return false
        this.callbacks.onCloseTask(row)
        return true
      }
      case 'ArrowDown':
        this.move(1)
        return true
      case 'ArrowUp':
        this.move(-1)
        return true
      case 'Home':
        this.setActive(0)
        return true
      case 'End':
        this.setActive(this.rows.length - 1)
        return true
      case 'Enter':
        if (event.target instanceof HTMLButtonElement) return false
        this.jump(this.active)
        return true
      case 'Escape':
        this.callbacks.onClose()
        return true
      default:
        return false
    }
  }

  private rowsForTab(): AgendaRow[] {
    if (this.agenda === null) return []
    return this.tab === 'open' ? [...this.agenda.rows] : [...this.agenda.done]
  }

  private syncRevealZone(notify: boolean): void {
    const zone = this.tab === 'done' ? 'agenda-done' : 'agenda'
    this.root.dataset.revealZone = zone
    if (notify) this.callbacks.onRevealZone?.(zone)
  }

  private setTab(tab: AgendaTab): void {
    if (this.tab === tab) {
      this.root.focus()
      return
    }

    this.tab = tab
    this.rows = this.rowsForTab()
    this.active = this.rows.length === 0 ? -1 : 0
    this.lastSelectedId = null
    this.syncRevealZone(true)
    this.render()
    this.root.focus()

    if (this.active >= 0) this.rowElements[this.active]?.scrollIntoView({ block: 'nearest' })
  }

  private render(): void {
    const agenda = this.agenda
    if (agenda === null) return

    this.renderTabs(agenda)

    const elements: HTMLElement[] = []
    const rendered: HTMLElement[] = []

    if (this.tab === 'open') {
      if (this.rows.length === 0) {
        elements.push(this.renderEmptyOpen(agenda))
      } else {
        let index = 0
        for (const section of agenda.sections) {
          elements.push(this.renderSection(section, rendered, index))
          index += section.rows.length
        }
      }
    } else if (this.rows.length === 0) {
      elements.push(this.renderEmpty('No finished Tasks waiting to be closed.'))
    } else {
      const group = document.createElement('section')
      group.className = 'agenda-section agenda-done-section'
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', 'Done Tasks')
      this.rows.forEach((row, index) => rendered.push(this.renderDoneRow(group, row, index)))
      elements.push(group)
    }

    this.rowElements = rendered
    this.sectionsElement.replaceChildren(...elements)
    this.updateActive(false)
  }

  private renderTabs(agenda: Agenda): void {
    const openTab = document.createElement('button')
    openTab.id = 'agenda-tab-open'
    openTab.type = 'button'
    openTab.className = 'agenda-tab'
    openTab.dataset.tab = 'open'
    openTab.tabIndex = this.tab === 'open' ? 0 : -1
    openTab.setAttribute('role', 'tab')
    openTab.setAttribute('aria-controls', 'agenda-panel')
    openTab.setAttribute('aria-selected', this.tab === 'open' ? 'true' : 'false')
    openTab.textContent = 'Open'
    openTab.addEventListener('click', () => this.setTab('open'))

    const doneTab = document.createElement('button')
    doneTab.id = 'agenda-tab-done'
    doneTab.type = 'button'
    doneTab.className = 'agenda-tab'
    doneTab.dataset.tab = 'done'
    doneTab.tabIndex = this.tab === 'done' ? 0 : -1
    doneTab.setAttribute('role', 'tab')
    doneTab.setAttribute('aria-controls', 'agenda-panel')
    doneTab.setAttribute('aria-selected', this.tab === 'done' ? 'true' : 'false')
    doneTab.textContent = `Done ${agenda.done.length}`
    doneTab.addEventListener('click', () => this.setTab('done'))

    this.tabsElement.replaceChildren(openTab, doneTab)
    const panel = this.sectionsElement.parentElement
    if (panel?.id === 'agenda-panel') {
      panel.setAttribute('aria-labelledby', this.tab === 'done' ? 'agenda-tab-done' : 'agenda-tab-open')
    }
    this.closeAllElement.hidden = this.tab !== 'done' || agenda.done.length === 0
  }

  private renderEmptyOpen(agenda: Agenda): HTMLElement {
    const key = isMac ? '⌘N' : 'Ctrl+N'
    return this.renderEmpty(
      agenda.taskCount === 0
        ? `No dated Tasks. Capture one with ${key}.`
        : `No open Tasks. Capture one with ${key}.`
    )
  }

  private renderEmpty(text: string): HTMLElement {
    const empty = document.createElement('p')
    empty.className = 'agenda-empty'
    empty.textContent = text
    return empty
  }

  private renderSection(
    section: AgendaSection,
    rendered: HTMLElement[],
    startIndex: number
  ): HTMLElement {
    const group = document.createElement('section')
    group.className = 'agenda-section'
    group.dataset.section = section.key
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', section.label)

    const header = document.createElement('h2')
    header.className = 'agenda-section-header'
    header.textContent = section.label
    header.setAttribute('aria-hidden', 'true')
    group.append(header)

    section.rows.forEach((row, offset) => {
      const at = startIndex + offset
      rendered.push(this.renderRow(group, row, at))
    })

    return group
  }

  private renderRow(parent: HTMLElement, row: AgendaRow, index: number): HTMLElement {
    const element = document.createElement('div')
    element.className = 'agenda-row'
    element.dataset.rowIndex = String(index)
    element.dataset.documentPath = row.documentPath
    element.dataset.offset = String(row.offset)
    element.setAttribute('role', 'option')
    element.setAttribute('aria-selected', index === this.active ? 'true' : 'false')
    if (index === this.active) element.classList.add('agenda-row-selected')

    element.append(this.renderState(row), this.renderDeadline(row), ...this.headingCells(row))
    element.addEventListener('click', () => this.jump(index))
    parent.append(element)
    return element
  }

  private headingCells(row: AgendaRow): [HTMLElement, HTMLElement] {
    const heading = document.createElement('span')
    heading.className = 'agenda-heading'
    heading.textContent = row.title
    heading.title = row.headingPath === '' ? row.title : `${row.headingPath} › ${row.title}`

    const documentTitle = document.createElement('span')
    documentTitle.className = 'agenda-document'
    documentTitle.textContent = row.documentTitle
    documentTitle.title = row.documentTitle

    return [heading, documentTitle]
  }

  private renderDeadline(row: AgendaRow): HTMLElement {
    const deadline = document.createElement('span')
    deadline.className = 'agenda-deadline'
    if (row.deadline === null) {
      deadline.textContent = ''
    } else if (row.iso === null) {
      deadline.classList.add('agenda-deadline-invalid')
      deadline.textContent = row.deadline
    } else {
      const date = document.createElement('span')
      date.className = 'agenda-date'
      date.textContent = row.dateLabel
      deadline.append(date)

      if (row.state !== 'DONE' && row.daysFromToday !== null && row.daysFromToday < 0) {
        const overdue = document.createElement('span')
        overdue.className = 'agenda-overdue'
        overdue.textContent = `${-row.daysFromToday}d overdue`
        deadline.append(overdue)
      }
    }
    return deadline
  }

  private renderState(row: AgendaRow): HTMLElement {
    if (row.state === 'TODO' || row.state === 'DONE') {
      const badge = document.createElement('button')
      badge.type = 'button'
      badge.className = 'state-badge agenda-state'
      badge.dataset.state = row.state
      badge.textContent = row.state
      badge.setAttribute(
        'aria-label',
        row.state === 'TODO' ? 'Mark this Task DONE' : 'Reopen this Task as TODO'
      )
      // Keep keyboard focus on the list, so Enter still means "open the
      // selected row" after a mouse click on the badge.
      badge.addEventListener('mousedown', (event) => event.preventDefault())
      badge.addEventListener('click', (event) => {
        // The badge toggles in place; it must not also jump to the Node.
        event.stopPropagation()
        this.callbacks.onToggle(row)
      })
      return badge
    }

    const slot = document.createElement('button')
    slot.type = 'button'
    slot.className = 'agenda-state-slot'
    slot.textContent = '—'
    slot.title = 'Mark this Node TODO'
    slot.setAttribute('aria-label', 'Mark this Node TODO')
    slot.addEventListener('mousedown', (event) => event.preventDefault())
    slot.addEventListener('click', (event) => {
      event.stopPropagation()
      this.callbacks.onToggle(row)
    })
    return slot
  }

  /** One unclosed DONE Task: jump anywhere but the badge and the Close action. */
  private renderDoneRow(parent: HTMLElement, row: AgendaRow, index: number): HTMLElement {
    const element = document.createElement('div')
    element.className = 'agenda-done-row'
    element.dataset.rowIndex = String(index)
    element.dataset.documentPath = row.documentPath
    element.dataset.offset = String(row.offset)
    element.setAttribute('role', 'option')
    element.setAttribute('aria-selected', index === this.active ? 'true' : 'false')
    if (index === this.active) element.classList.add('agenda-row-selected')
    element.title = row.headingPath === '' ? row.title : `${row.headingPath} › ${row.title}`

    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'agenda-close'
    close.textContent = 'Close'
    close.setAttribute('aria-label', `Close “${row.title}”`)
    close.addEventListener('mousedown', (event) => event.preventDefault())
    close.addEventListener('click', (event) => {
      event.stopPropagation()
      this.root.focus()
      this.callbacks.onCloseTask(row)
    })

    element.append(this.renderState(row), this.renderDeadline(row), ...this.headingCells(row), close)
    element.addEventListener('click', () => this.jump(index))
    parent.append(element)
    return element
  }

  private move(delta: number): void {
    if (this.rows.length === 0) return
    const next = Math.min(Math.max(this.active + delta, 0), this.rows.length - 1)
    this.setActive(next)
  }

  private setActive(index: number): void {
    if (this.rows.length === 0) return
    this.active = Math.min(Math.max(index, 0), this.rows.length - 1)
    this.updateActive(true)
  }

  private updateActive(scroll: boolean): void {
    this.rowElements.forEach((element, index) => {
      const active = index === this.active
      element.classList.toggle('agenda-row-selected', active)
      element.setAttribute('aria-selected', active ? 'true' : 'false')
    })

    if (scroll && this.active >= 0) {
      this.rowElements[this.active]?.scrollIntoView({ block: 'nearest' })
    }
  }

  private jump(index: number): void {
    const row = this.rows[index]
    if (row === undefined) return
    this.active = index
    this.updateActive(false)
    this.lastSelectedId = row.id
    this.callbacks.onJump(row)
  }
}
