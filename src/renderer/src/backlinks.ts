/**
 * The quiet Backlinks panel below the editor.
 *
 * It is collapsed by default, lists incoming Links for the open Document and
 * all of its Nodes, and only ever opens what the Workspace Index already found.
 * The panel owns its own expand state; navigation owns which rows are current.
 */

import type { BacklinkRecord } from '../../shared/api'

export interface BacklinksCallbacks {
  onOpen: (backlink: BacklinkRecord) => void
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

export class BacklinksPanel {
  private readonly header: HTMLButtonElement
  private readonly chevron: HTMLSpanElement
  private readonly count: HTMLSpanElement
  private readonly list: HTMLDivElement
  private readonly empty: HTMLDivElement
  private rows: BacklinkRecord[] = []
  private expanded = false

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: BacklinksCallbacks
  ) {
    this.root.classList.add('backlinks')

    this.header = document.createElement('button')
    this.header.type = 'button'
    this.header.className = 'backlinks-header'
    this.header.setAttribute('aria-expanded', 'false')
    this.header.setAttribute('aria-label', 'Backlinks')

    this.chevron = document.createElement('span')
    this.chevron.className = 'backlinks-chevron'
    this.chevron.append(chevron(false))

    const label = document.createElement('span')
    label.className = 'backlinks-label'
    label.textContent = 'BACKLINKS'

    this.count = document.createElement('span')
    this.count.className = 'backlinks-count'
    this.count.textContent = '0'

    this.header.append(this.chevron, label, this.count)

    this.list = document.createElement('div')
    this.list.className = 'backlinks-list'
    this.list.hidden = true

    this.empty = document.createElement('div')
    this.empty.className = 'backlinks-empty'
    this.empty.textContent = 'No incoming Links.'
    this.empty.hidden = true

    this.header.addEventListener('click', () => this.toggle())
    this.root.replaceChildren(this.header, this.list, this.empty)
    this.render([], null)
  }

  /** Redraw for another Document. Expand state belongs to the panel, not a file. */
  render(rows: readonly BacklinkRecord[], _documentPath: string | null): void {
    this.rows = [...rows]

    this.count.textContent = String(this.rows.length)
    this.header.dataset.count = String(this.rows.length)

    const items = this.rows.map((row) => this.row(row))
    this.list.replaceChildren(...items)
    this.empty.hidden = !this.expanded || this.rows.length > 0
    this.list.hidden = !this.expanded || this.rows.length === 0
  }

  private toggle(): void {
    this.expanded = !this.expanded
    this.header.setAttribute('aria-expanded', this.expanded ? 'true' : 'false')
    this.root.dataset.expanded = this.expanded ? 'true' : 'false'
    this.chevron.replaceChildren(chevron(this.expanded))
    this.list.hidden = !this.expanded || this.rows.length === 0
    this.empty.hidden = !this.expanded || this.rows.length > 0
  }

  private row(backlink: BacklinkRecord): HTMLButtonElement {
    const row = document.createElement('button')
    row.type = 'button'
    row.className = 'backlink-row'
    row.dataset.documentPath = backlink.documentPath
    row.dataset.line = String(backlink.line)
    row.dataset.offset = String(backlink.offset)
    row.dataset.target = backlink.target
    row.title = backlink.snippet

    const main = document.createElement('span')
    main.className = 'backlink-main'

    const source = document.createElement('span')
    source.className = 'backlink-source'
    source.textContent = backlink.documentTitle
    main.append(source)

    const heading = backlink.heading
    if (heading !== null && heading !== '') {
      const headingElement = document.createElement('span')
      headingElement.className = 'backlink-heading'
      headingElement.textContent = heading
      main.append(headingElement)
    }

    const snippet = document.createElement('span')
    snippet.className = 'backlink-snippet'
    snippet.textContent = backlink.snippet
    main.append(snippet)

    row.append(main)
    row.addEventListener('click', () => this.callbacks.onOpen(backlink))
    return row
  }
}
