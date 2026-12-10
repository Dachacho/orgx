/**
 * The collapsible sidebar: Today, the Agenda's future home, and the Workspace
 * Documents. It starts collapsed and only ever lists things that exist.
 */

import type { DocumentSummary } from '../../shared/api'
import { topicDocuments } from '../../shared/workbench'

export interface SidebarCallbacks {
  onOpen: (documentPath: string) => void
  /** The quiet trash action beside a topic Document row. */
  onTrash: (documentPath: string) => void
  onToday: () => void
  onAgenda: () => void
  /** The person changed the collapsed state; remember it. */
  onToggle: (collapsed: boolean) => void
}

/** A 12×12 trash glyph inside a 24×24 hit target. */
function trashIcon(): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(namespace, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('width', '12')
  svg.setAttribute('height', '12')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.5')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS(namespace, 'path')
  path.setAttribute('d', 'M2.5 4h11M6 4V2.5h4V4M3.5 4l.6 9.5h7.8L12.5 4M6.5 6.5v5M9.5 6.5v5')
  svg.append(path)
  return svg
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export class Sidebar {
  private collapsed = true
  private documents: DocumentSummary[] = []
  private activePath: string | null = null
  private recentPaths: string[] = []
  private agendaActive = false
  private readonly agendaRow: HTMLElement | null

  constructor(
    private readonly root: HTMLElement,
    private readonly list: HTMLElement,
    private readonly toggleButton: HTMLElement,
    private readonly callbacks: SidebarCallbacks
  ) {
    this.agendaRow = root.querySelector<HTMLElement>('[data-nav="agenda"]')

    for (const row of this.root.querySelectorAll<HTMLElement>('[data-nav]')) {
      row.addEventListener('click', () => {
        if (row.dataset.nav === 'today') callbacks.onToday()
        else if (row.dataset.nav === 'agenda') callbacks.onAgenda()
      })
    }

    this.toggleButton.addEventListener('click', () => this.toggle())
  }

  initialize(collapsed: boolean): void {
    this.setCollapsed(collapsed)
  }

  setCollapsed(collapsed: boolean, notify = false): void {
    this.collapsed = collapsed
    this.root.hidden = collapsed
    this.toggleButton.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    this.toggleButton.setAttribute('aria-label', collapsed ? 'Show sidebar' : 'Hide sidebar')
    this.toggleButton.dataset.collapsed = collapsed ? 'true' : 'false'
    if (notify) this.callbacks.onToggle(collapsed)
  }

  toggle(): void {
    this.setCollapsed(!this.collapsed, true)
  }

  isCollapsed(): boolean {
    return this.collapsed
  }

  /** The Agenda is the open view; no Document row may also look current. */
  setAgendaActive(active: boolean): void {
    this.agendaActive = active
    if (this.agendaRow !== null) {
      this.agendaRow.classList.toggle('sidebar-row-active', active)
      if (active) this.agendaRow.setAttribute('aria-current', 'page')
      else this.agendaRow.removeAttribute('aria-current')
    }
    this.renderList()
  }

  render(
    documents: readonly DocumentSummary[],
    activePath: string | null,
    recentPaths: readonly string[]
  ): void {
    this.documents = [...documents]
    this.activePath = activePath
    this.recentPaths = [...recentPaths]
    this.renderList()
  }

  private renderList(): void {
    const recentRank = new Map(this.recentPaths.map((path, index) => [path, index]))

    const sorted = [...topicDocuments(this.documents)].sort((left, right) => {
      const leftRank = recentRank.get(left.documentPath)
      const rightRank = recentRank.get(right.documentPath)

      if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank
      if (leftRank !== undefined) return -1
      if (rightRank !== undefined) return 1
      return natural.compare(left.title, right.title)
    })

    const rows = sorted.map((summary) => {
      // The row stays one button; the Trash control is a sibling so it can
      // never be nested inside it, and clicking it never opens the Document.
      const wrapper = document.createElement('div')
      wrapper.className = 'sidebar-row-wrap'

      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'sidebar-row sidebar-document'
      row.dataset.documentPath = summary.documentPath
      row.title = summary.title

      if (!this.agendaActive && summary.documentPath === this.activePath) {
        row.classList.add('sidebar-row-active')
        row.setAttribute('aria-current', 'page')
      }

      const title = document.createElement('span')
      title.className = 'sidebar-row-title'
      title.textContent = summary.title
      row.append(title)
      row.addEventListener('click', () => this.callbacks.onOpen(summary.documentPath))

      const trash = document.createElement('button')
      trash.type = 'button'
      trash.className = 'sidebar-trash'
      trash.setAttribute('aria-label', `Move ${summary.title} to Trash`)
      trash.title = `Move ${summary.title} to Trash`
      trash.append(trashIcon())
      // Trashing must never first navigate into the Document.
      trash.addEventListener('click', (event) => {
        event.stopPropagation()
        this.callbacks.onTrash(summary.documentPath)
      })

      wrapper.append(row, trash)
      return wrapper
    })

    this.list.replaceChildren(...rows)
    this.list.hidden = rows.length === 0
  }
}
