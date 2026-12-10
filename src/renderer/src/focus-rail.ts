/**
 * The flat Focus rail: open Tasks, one inline `+ Add task...` line, and the
 * Tasks finished today. No cards, no NOW box, no status dots, no per-row
 * clutter — one hairline divider and one quiet list.
 *
 * The rail renders derived rows and reports intent. Every TODO ↔ DONE write
 * stays in the navigator's atomic Task coordinator.
 */

import type { AgendaRow } from '../../shared/agenda'
import { allClearLabel, type FocusBoard } from '../../shared/workbench'

export interface FocusRailCallbacks {
  onToggle: (row: AgendaRow) => void
  onJump: (row: AgendaRow) => void
  /** Capture the typed words as a Task in today's Daily Document. */
  onAdd: (line: string) => Promise<boolean>
}

const SECTIONS: readonly { key: Exclude<keyof FocusBoard, 'open' | 'done' | 'openCount' | 'doneCount' | 'total'>; label: string }[] = [
  { key: 'overdue', label: 'OVERDUE' },
  { key: 'today', label: 'TODAY' },
  { key: 'next', label: 'NEXT' },
  { key: 'undated', label: 'UNDATED' }
]

function checkmark(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 12 12')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', 'M2.6 6.2 5 8.6l4.5-5')
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.6')
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  svg.append(path)

  return svg
}

export class FocusRail {
  private readonly addInput: HTMLInputElement

  constructor(
    private readonly openList: HTMLElement,
    private readonly doneList: HTMLElement,
    private readonly doneSection: HTMLElement,
    private readonly clear: HTMLElement,
    private readonly count: HTMLElement,
    private readonly addForm: HTMLFormElement,
    addInput: HTMLInputElement,
    private readonly callbacks: FocusRailCallbacks
  ) {
    this.addInput = addInput

    this.addForm.addEventListener('submit', (event) => {
      event.preventDefault()
      void this.submit()
    })
    // An IME's Enter confirms a candidate; it must not capture a half-typed Task.
    this.addInput.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) event.preventDefault()
    })
  }

  /** Draw a fresh board; `justDoneId` plays the one tactile confirmation beat. */
  render(board: FocusBoard, justDoneId: string | null = null, now: Date = new Date()): void {
    this.count.textContent = String(board.openCount)
    this.count.setAttribute('aria-label', `${board.openCount} open Tasks`)

    const openElements: HTMLElement[] = []
    for (const section of SECTIONS) {
      const rows = board[section.key]
      if (rows.length === 0) continue

      const header = document.createElement('div')
      header.className = 'focus-section'
      header.textContent = section.label
      openElements.push(header)

      for (const row of rows) {
        openElements.push(this.taskRow(row, false, justDoneId))
      }
    }
    this.openList.replaceChildren(...openElements)

    this.clear.hidden = board.openCount > 0
    this.clear.textContent = allClearLabel(now)

    this.doneSection.hidden = board.done.length === 0
    this.doneList.replaceChildren(...board.done.map((row) => this.taskRow(row, true, justDoneId)))
  }

  focusAdd(): void {
    this.addInput.focus()
  }

  private async submit(): Promise<void> {
    const line = this.addInput.value.trim()
    if (line === '') return
    this.addInput.value = ''
    const written = await this.callbacks.onAdd(line)
    if (!written) this.addInput.value = line
  }

  private taskRow(row: AgendaRow, done: boolean, justDoneId: string | null): HTMLElement {
    const element = document.createElement('div')
    element.className = done ? 'focus-task focus-task-done' : 'focus-task'
    element.dataset.taskId = row.id
    element.dataset.documentPath = row.documentPath
    element.dataset.offset = String(row.offset)
    if (done && justDoneId === row.id) element.classList.add('focus-task-just-done')

    const checkbox = document.createElement('button')
    checkbox.type = 'button'
    checkbox.className = done ? 'focus-check focus-check-done' : 'focus-check'
    checkbox.setAttribute('role', 'checkbox')
    checkbox.setAttribute('aria-checked', done ? 'true' : 'false')
    checkbox.setAttribute(
      'aria-label',
      done ? `Reopen “${row.title}” as TODO` : `Mark “${row.title}” DONE`
    )
    checkbox.append(checkmark())
    checkbox.addEventListener('click', (event) => {
      event.stopPropagation()
      element.classList.add('focus-task-checking')
      this.callbacks.onToggle(row)
    })

    const main = document.createElement('button')
    main.type = 'button'
    main.className = 'focus-task-main'
    main.title = row.headingPath === '' ? row.title : `${row.headingPath} › ${row.title}`

    const title = document.createElement('span')
    title.className = 'focus-task-title'
    title.textContent = row.title
    main.append(title)

    const meta = document.createElement('span')
    meta.className = 'focus-task-meta'

    if (row.dateLabel !== '') {
      const date = document.createElement('span')
      date.className = 'focus-task-date'
      if (!done && row.daysFromToday !== null && row.daysFromToday < 0) {
        date.classList.add('focus-task-overdue')
      }
      date.textContent = row.dateLabel
      meta.append(date)
    }

    const documentTitle = document.createElement('span')
    documentTitle.className = 'focus-task-document'
    documentTitle.textContent = row.documentTitle
    meta.append(documentTitle)

    main.append(meta)
    main.addEventListener('click', () => this.callbacks.onJump(row))

    element.append(checkbox, main)
    return element
  }
}
