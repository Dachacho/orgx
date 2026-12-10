/**
 * The left pane's continuous Stream view.
 *
 * Today *is* the live CodeMirror editor (moved in by the shell); earlier Daily
 * Documents render the same outline read-only. Clicking any day asks the shell
 * to load that day's `YYYY-MM-DD.md` and mount the same editor inline inside
 * that day's block. The view only presents and collects words; navigation,
 * saving and conflict handling stay in the navigator.
 */

import type { StreamDay } from '../../shared/workbench'
import { streamPreview, type StreamPreviewLine } from './stream-preview'

export interface StreamDayView extends StreamDay {
  /** The Document body, already split from any `title::` line. */
  text: string
  /** This day currently owns the live editor. */
  active: boolean
}

export interface StreamCallbacks {
  onOpenDay: (day: StreamDayView) => void
  /** Bring the editor back to Today's block at the top of Stream. */
  onOpenToday: () => void
  onLoadMore: () => void
}

function lineElement(line: StreamPreviewLine): HTMLElement {
  const element = document.createElement('div')
  element.className = `stream-line stream-line-depth-${line.level}`

  if (line.kind === 'blank') {
    element.classList.add('stream-line-blank')
    element.setAttribute('aria-hidden', 'true')
    return element
  }

  if (line.kind === 'body') {
    element.classList.add('stream-line-body')
    if (line.invalid) element.classList.add('stream-line-invalid')
    element.textContent = line.text
    return element
  }

  element.classList.add('stream-line-heading', `stream-line-level-${line.level}`)

  const hashes = document.createElement('span')
  hashes.className = 'stream-line-hashes'
  hashes.textContent = line.hashes
  element.append(hashes)

  if (line.state !== null) {
    const badge = document.createElement('span')
    badge.className = 'state-badge stream-state-badge'
    badge.dataset.state = line.state
    badge.textContent = line.state
    element.append(badge)
  }

  const title = document.createElement('span')
  title.className = 'stream-line-title'
  if (line.state === 'DONE') title.classList.add('stream-line-done-title')
  title.textContent = line.text
  element.append(title)

  if (line.deadline !== null) {
    const chip = document.createElement('span')
    chip.className = 'deadline-chip stream-chip'
    chip.dataset.overdue = line.deadline.overdue ? 'true' : 'false'
    chip.textContent = line.deadline.label
    element.append(chip)
  }

  if (line.closed !== null) {
    const chip = document.createElement('span')
    chip.className = 'closed-chip stream-chip'
    chip.textContent = line.closed.label
    element.append(chip)
  }

  return element
}

function renderPreview(body: HTMLElement, text: string, now: Date): void {
  body.replaceChildren(...streamPreview(text, now).map(lineElement))
}

function dayBlock(day: StreamDayView, callbacks: StreamCallbacks, now: Date): HTMLElement {
  const block = document.createElement('article')
  block.className = 'stream-day'
  block.dataset.streamDay = day.iso
  block.dataset.documentPath = day.documentPath
  block.dataset.active = day.active ? 'true' : 'false'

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
  const mount = document.createElement('div')
  mount.className = 'stream-day-mount'

  if (day.active) {
    body.hidden = true
    block.setAttribute('role', 'group')
    block.setAttribute('aria-label', `Editing ${day.header}`)
  } else {
    renderPreview(body, day.text, now)
    block.tabIndex = 0
    block.setAttribute('role', 'button')
    block.setAttribute('aria-label', `Open ${day.header}`)

    const open = (): void => callbacks.onOpenDay(day)
    block.addEventListener('click', open)
    block.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        open()
      }
    })
  }

  block.append(header, body, mount)
  return block
}

/**
 * Reconcile the past-day blocks in place. The active block owns the live
 * editor, so it is never recreated while it stays active; moving the editor
 * out of the DOM would take focus with it.
 */
function reconcile(past: HTMLElement, elements: readonly HTMLElement[]): void {
  const desired = new Set(elements)
  for (const child of [...past.children]) {
    if (!desired.has(child as HTMLElement)) child.remove()
  }

  elements.forEach((element, index) => {
    const current = past.children[index]
    if (current !== element) past.insertBefore(element, current ?? null)
  })
}

export class StreamView {
  private readonly todayBlock: HTMLElement
  private readonly moreButton: HTMLButtonElement

  constructor(
    private readonly root: HTMLElement,
    private readonly todayLabel: HTMLElement,
    private readonly todayFile: HTMLElement,
    private readonly todayBody: HTMLElement,
    private readonly todayMount: HTMLElement,
    private readonly past: HTMLElement,
    moreButton: HTMLButtonElement,
    private readonly callbacks: StreamCallbacks
  ) {
    this.moreButton = moreButton
    this.todayBlock = todayLabel.closest('.stream-day') ?? root

    this.moreButton.addEventListener('click', () => this.callbacks.onLoadMore())
    this.todayBlock.addEventListener('click', (event) => {
      if (this.todayBlock.dataset.active === 'true') return
      const target = event.target
      if (target instanceof Element && target.closest('#editor') !== null) return
      this.callbacks.onOpenToday()
    })
  }

  renderToday(
    header: string,
    fileName: string,
    text: string,
    active: boolean,
    now: Date = new Date()
  ): void {
    this.todayLabel.textContent = header
    this.todayFile.textContent = fileName
    this.todayBlock.dataset.active = active ? 'true' : 'false'
    this.todayBody.hidden = active
    this.todayMount.hidden = !active

    if (active) this.todayBody.replaceChildren()
    else renderPreview(this.todayBody, text, now)
  }

  renderDays(days: readonly StreamDayView[], hasMore: boolean, now: Date = new Date()): void {
    const existingActive = this.past.querySelector<HTMLElement>('.stream-day[data-active="true"]')
    const activeIso = days.find((day) => day.active)?.iso ?? null
    const reuse =
      existingActive !== null && activeIso !== null && existingActive.dataset.streamDay === activeIso
        ? existingActive
        : null

    const elements = days.map((day) =>
      reuse !== null && day.active && day.iso === activeIso
        ? reuse
        : dayBlock(day, this.callbacks, now)
    )

    reconcile(this.past, elements)
    this.moreButton.hidden = !hasMore
  }

  /** The element the live editor belongs in for a day's ISO date. */
  mountFor(iso: string, todayIso: string): HTMLElement | null {
    if (iso === todayIso) return this.todayMount
    return this.past.querySelector<HTMLElement>(
      `.stream-day[data-stream-day="${iso}"] .stream-day-mount`
    )
  }

  scrollTop(): number {
    return this.root.scrollTop
  }

  setScrollTop(top: number): void {
    this.root.scrollTop = top
  }
}
