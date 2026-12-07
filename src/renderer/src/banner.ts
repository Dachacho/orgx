export interface SaveBannerOptions {
  onReload: () => void
  onSaveCopy: () => void
}

/**
 * The inline bar above the editor. It is not a dialog: it sits in the layout,
 * names the situation once, and offers the two non-destructive ways out.
 */
export class SaveBanner {
  private readonly text: HTMLElement
  private readonly actions: HTMLElement

  constructor(private readonly element: HTMLElement, options: SaveBannerOptions) {
    this.text = document.createElement('span')
    this.text.className = 'banner-text'
    this.text.textContent = 'File changed on disk'

    this.actions = document.createElement('span')
    this.actions.className = 'banner-actions'

    const reload = document.createElement('button')
    reload.type = 'button'
    reload.className = 'banner-action banner-action-reload'
    reload.dataset.action = 'reload'
    reload.textContent = 'Reload from disk'
    reload.addEventListener('click', options.onReload)

    const copy = document.createElement('button')
    copy.type = 'button'
    copy.className = 'banner-action'
    copy.dataset.action = 'copy'
    copy.textContent = 'Save as copy'
    copy.addEventListener('click', options.onSaveCopy)

    this.actions.append(reload, copy)
    this.element.replaceChildren(this.text, this.actions)
  }

  show(message = 'File changed on disk'): void {
    this.text.textContent = message
    this.element.hidden = false
  }

  hide(): void {
    this.element.hidden = true
  }
}
