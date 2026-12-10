/**
 * The left pane's continuous Stream view.
 *
 * Today's block owns the live CodeMirror editor (moved in by the shell) and one
 * quiet `# jot...` line; earlier Daily Documents render as calm previews that
 * open their exact `YYYY-MM-DD.md` file when clicked. The view only presents
 * and collects words; navigation, saving and conflict handling stay in the
 * navigator.
 */

import type { StreamDay } from '../../shared/workbench'

export interface StreamDayView extends StreamDay {
  /** The Document body, already split from any `title::` line. */
  text: string
}

export interface StreamCallbacks {
  onOpenDay: (day: StreamDayView) => void
  /** Append the line to today's Daily Document. Resolves false to keep the text. */
  onJot: (line: string) => Promise<boolean>
  onLoadMore: () => void
}

const HEADING = /^(#{1,6})[ \t]+(.*)$/

function previewLines(text: string): HTMLElement[] {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
    .slice(0, 12)

  return lines.map((line) => {
    const element = document.createElement('div')
    element.className = 'stream-line'

    const heading = HEADING.exec(line)
    if (heading !== null) {
      const level = Math.min(heading[1]!.length, 6)
      element.classList.add('stream-line-heading', `stream-line-level-${level}`)
      element.textContent = heading[2]!.trim()
    } else {
      element.textContent = line
    }

    return element
  })
}

function dayBlock(day: StreamDayView, onOpen: (day: StreamDayView) => void): HTMLElement {
  const block = document.createElement('article')
  block.className = 'stream-day'
  block.dataset.streamDay = day.iso
  block.dataset.documentPath = day.documentPath
  block.tabIndex = 0
  block.setAttribute('role', 'button')
  block.setAttribute('aria-label', `Open ${day.header}`)

  const header = document.createElement('header')
  header.className = 'stream-day-header'

  const label = document.createElement('span')
  label.className = 'stream-day-label'
  label.textContent = day.header

  const file = document.createElement('span')
  file.className = 'stream-day-file'
  file.textContent = day.fileName

  header.append(label, file)

  const body = document.createElement('div')
  body.className = 'stream-day-body'
  body.append(...previewLines(day.text))

  block.append(header, body)
  block.addEventListener('click', () => onOpen(day))
  block.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(day)
    }
  })

  return block
}

export class StreamView {
  private readonly moreButton: HTMLButtonElement
  private readonly jotInput: HTMLInputElement

  constructor(
    private readonly root: HTMLElement,
    private readonly todayLabel: HTMLElement,
    private readonly todayFile: HTMLElement,
    private readonly past: HTMLElement,
    moreButton: HTMLButtonElement,
    private readonly jotForm: HTMLFormElement,
    jotInput: HTMLInputElement,
    private readonly callbacks: StreamCallbacks
  ) {
    this.moreButton = moreButton
    this.jotInput = jotInput

    this.moreButton.addEventListener('click', () => this.callbacks.onLoadMore())
    this.jotForm.addEventListener('submit', (event) => {
      event.preventDefault()
      void this.submitJot()
    })
    // An IME's Enter confirms a candidate; it must not capture a half-typed line.
    this.jotInput.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) event.preventDefault()
    })
  }

  renderToday(header: string, fileName: string): void {
    this.todayLabel.textContent = header
    this.todayFile.textContent = fileName
  }

  renderDays(days: readonly StreamDayView[], hasMore: boolean): void {
    const blocks = days.map((day) => dayBlock(day, this.callbacks.onOpenDay))
    this.past.replaceChildren(...blocks)
    this.moreButton.hidden = !hasMore
  }

  focusJot(): void {
    this.jotInput.focus()
  }

  private async submitJot(): Promise<void> {
    const line = this.jotInput.value.trim()
    if (line === '') return
    this.jotInput.value = ''
    const written = await this.callbacks.onJot(line)
    if (!written) this.jotInput.value = line
  }
}
