/**
 * The Agenda view: a flat, keyboard-driven list over the derived sections,
 * plus a quiet `DONE N` drawer for settled Tasks.
 *
 * It owns only rendering and selection. The Workspace data, the back stack and
 * the atomic State write belong to the navigator, so this file can stay a
 * quiet presentation layer.
 */

import type { Agenda, AgendaRow, AgendaSection } from '../../shared/agenda'

export interface AgendaCallbacks {
  /** Open the row's Node in its Document (and push the Agenda back). */
  onJump: (row: AgendaRow) => void
  /** Toggle a Task between TODO and DONE on disk (and reopen settled rows). */
  onToggle: (row: AgendaRow) => void
  /** Esc / the back path left the Agenda. */
  onClose: () => void
}

function chevron(open: boolean): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 12 12')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', open ? 'M2.5 4.25 6 7.75l3.5-3.5' : 'M4.25 2.5 7.75 6l-3.5 3.5')
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.5')
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  svg.append(path)

  return svg
}

export class AgendaView {
  private rows: AgendaRow[] = []
  private rowElements: HTMLElement[] = []
  private active = -1
  private open = false
  /** The settled drawer starts collapsed each time the Agenda opens. */
  private doneExpanded = false
  /** Remember the row across a jump, so returning to the Agenda lands on it. */
  private lastSelectedId: string | null = null

  constructor(
    private readonly root: HTMLElement,
    private readonly sectionsElement: HTMLElement,
    private readonly doneHostElement: HTMLElement,
    private readonly callbacks: AgendaCallbacks
  ) {
    this.root.dataset.revealZone = 'agenda'
    this.root.tabIndex = -1
  }

  isOpen(): boolean {
    return this.open
  }

  /** Show a freshly built Agenda, keeping selection and drawer state in place. */
  show(agenda: Agenda): void {
    const selectedId = this.rows[this.active]?.id ?? this.lastSelectedId ?? undefined
    const wasOpen = this.open

    this.rows = [...agenda.rows]
    this.open = true
    this.root.hidden = false
    if (!wasOpen) this.doneExpanded = false
    if (this.doneExpanded && agenda.done.length === 0) this.doneExpanded = false

    const surviving = selectedId === undefined
      ? -1
      : this.rows.findIndex((row) => row.id === selectedId)
    this.active = surviving >= 0
      ? surviving
      : this.rows.length === 0
        ? -1
        : Math.min(Math.max(this.active, 0), this.rows.length - 1)

    this.render(agenda)
    this.lastSelectedId = this.rows[this.active]?.id ?? null

    if (!wasOpen) this.root.focus()
    else if (this.active >= 0) this.rowElements[this.active]?.scrollIntoView({ block: 'nearest' })
  }

  hide(): void {
    this.lastSelectedId = this.rows[this.active]?.id ?? this.lastSelectedId
    this.open = false
    this.doneExpanded = false
    this.root.hidden = true
    this.rows = []
    this.rowElements = []
    this.active = -1
    this.sectionsElement.replaceChildren()
    this.doneHostElement.replaceChildren()
    this.doneHostElement.hidden = true
  }

  /** The one key handler the window delegates to while the Agenda is open. */
  handleKeydown(event: KeyboardEvent): boolean {
    if (!this.open) return false

    switch (event.key) {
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
        if (event.target instanceof Element && event.target.closest('.agenda-done-row') !== null) {
          return false
        }
        this.jump(this.active)
        return true
      case 'Escape':
        this.callbacks.onClose()
        return true
      default:
        return false
    }
  }

  private render(agenda: Agenda): void {
    if (this.rows.length === 0 && agenda.done.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'agenda-empty'
      empty.textContent = `No dated Tasks. Capture one with ${isMac() ? '⌘N' : 'Ctrl+N'}.`
      this.sectionsElement.replaceChildren(empty)
      this.doneHostElement.replaceChildren()
      this.doneHostElement.hidden = true
      this.rowElements = []
      return
    }

    const rendered: HTMLElement[] = []
    const elements: HTMLElement[] = []

    if (this.rows.length === 0) {
      // Settled Tasks stay reachable even when nothing is open.
      const empty = document.createElement('p')
      empty.className = 'agenda-empty agenda-empty-open'
      empty.textContent = 'No open Tasks.'
      elements.push(empty)
    } else {
      let index = 0
      for (const section of agenda.sections) {
        elements.push(this.renderSection(section, rendered, index))
        index += section.rows.length
      }
    }

    this.rowElements = rendered
    this.sectionsElement.replaceChildren(...elements)
    this.updateActive(false)

    // The DONE drawer sits outside `role="listbox"` so ARIA roles stay valid.
    if (agenda.done.length > 0) {
      this.doneHostElement.replaceChildren(this.renderDone(agenda.done))
      this.doneHostElement.hidden = false
    } else {
      this.doneHostElement.replaceChildren()
      this.doneHostElement.hidden = true
    }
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

    element.append(this.renderState(row))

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

      if (row.daysFromToday !== null && row.daysFromToday < 0) {
        const overdue = document.createElement('span')
        overdue.className = 'agenda-overdue'
        overdue.textContent = `${-row.daysFromToday}d overdue`
        deadline.append(overdue)
      }
    }

    const heading = document.createElement('span')
    heading.className = 'agenda-heading'
    heading.textContent = row.title
    heading.title = row.headingPath === '' ? row.title : `${row.headingPath} › ${row.title}`

    const documentTitle = document.createElement('span')
    documentTitle.className = 'agenda-document'
    documentTitle.textContent = row.documentTitle
    documentTitle.title = row.documentTitle

    element.append(deadline, heading, documentTitle)
    element.addEventListener('click', () => this.jump(index))
    parent.append(element)
    return element
  }

  private renderState(row: AgendaRow): HTMLElement {
    if (row.state === 'TODO') {
      const badge = document.createElement('button')
      badge.type = 'button'
      badge.className = 'state-badge agenda-state'
      badge.dataset.state = 'TODO'
      badge.textContent = 'TODO'
      badge.setAttribute('aria-label', 'Mark this Task DONE')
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

  /** The quiet, collapsed-by-default drawer matching the BACKLINKS language. */
  private renderDone(rows: readonly AgendaRow[]): HTMLElement {
    const drawer = document.createElement('div')
    drawer.className = 'agenda-done'
    drawer.dataset.expanded = this.doneExpanded ? 'true' : 'false'

    const listId = 'agenda-done-list'
    const header = document.createElement('button')
    header.type = 'button'
    header.className = 'agenda-done-header'
    header.setAttribute('aria-expanded', this.doneExpanded ? 'true' : 'false')
    header.setAttribute('aria-controls', listId)
    header.setAttribute('aria-label', `Done Tasks, ${rows.length}`)

    const chevronSlot = document.createElement('span')
    chevronSlot.className = 'agenda-done-chevron'
    chevronSlot.append(chevron(this.doneExpanded))

    const label = document.createElement('span')
    label.className = 'agenda-done-label'
    label.textContent = 'DONE'

    const count = document.createElement('span')
    count.className = 'agenda-done-count'
    count.textContent = String(rows.length)

    header.append(chevronSlot, label, count)

    const list = document.createElement('div')
    list.id = listId
    list.className = 'agenda-done-list'
    list.setAttribute('role', 'group')
    list.setAttribute('aria-label', 'Done Tasks')
    list.hidden = !this.doneExpanded
    for (const row of rows) list.append(this.renderDoneRow(row))

    header.addEventListener('click', () => {
      this.doneExpanded = !this.doneExpanded
      drawer.dataset.expanded = this.doneExpanded ? 'true' : 'false'
      header.setAttribute('aria-expanded', this.doneExpanded ? 'true' : 'false')
      chevronSlot.replaceChildren(chevron(this.doneExpanded))
      list.hidden = !this.doneExpanded
    })

    drawer.append(header, list)
    return drawer
  }

  private renderDoneRow(row: AgendaRow): HTMLElement {
    const element = document.createElement('div')
    element.className = 'agenda-done-row'
    element.tabIndex = 0
    element.setAttribute('role', 'button')
    element.dataset.documentPath = row.documentPath
    element.dataset.offset = String(row.offset)
    element.title = row.headingPath === '' ? row.title : `${row.headingPath} › ${row.title}`

    const badge = document.createElement('button')
    badge.type = 'button'
    badge.className = 'state-badge agenda-state'
    badge.dataset.state = 'DONE'
    badge.textContent = 'DONE'
    badge.setAttribute('aria-label', 'Reopen this Task as TODO')
    badge.addEventListener('mousedown', (event) => event.preventDefault())
    badge.addEventListener('click', (event) => {
      event.stopPropagation()
      this.callbacks.onToggle(row)
    })

    const deadline = document.createElement('span')
    deadline.className = 'agenda-deadline'
    if (row.deadline === null) {
      deadline.textContent = ''
    } else if (row.iso === null) {
      deadline.classList.add('agenda-deadline-invalid')
      deadline.textContent = row.deadline
    } else {
      deadline.textContent = row.dateLabel
    }

    const heading = document.createElement('span')
    heading.className = 'agenda-heading'
    heading.textContent = row.title

    const documentTitle = document.createElement('span')
    documentTitle.className = 'agenda-document'
    documentTitle.textContent = row.documentTitle
    documentTitle.title = row.documentTitle

    element.append(badge, deadline, heading, documentTitle)
    element.addEventListener('click', () => this.callbacks.onJump(row))
    element.addEventListener('keydown', (event) => {
      if (event.target !== element) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        this.callbacks.onJump(row)
      }
    })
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

function isMac(): boolean {
  return navigator.userAgent.includes('Mac')
}
