export interface SaveBannerOptions {
  onReload: () => void
  onSaveCopy: () => void
}

/** The two situations the bar names. */
export const BANNER_CHANGED = 'File changed on disk'
export const BANNER_REMOVED = 'File removed on disk'

export interface SaveBannerShowOptions {
  /**
   * Whether the disk still holds a Document Reload can adopt. When the file is
   * gone, reloading would replace the buffer with an empty read, so the action
   * is omitted and only `Save as copy` remains. Defaults to false for
   * `BANNER_REMOVED`.
   */
  canReload?: boolean
}

/**
 * The inline bar above the editor. It is not a dialog: it sits in the layout,
 * names the situation once, and offers the non-destructive ways out.
 */
export class SaveBanner {
  private readonly text: HTMLElement
  private readonly actions: HTMLElement
  private readonly reload: HTMLButtonElement

  constructor(private readonly element: HTMLElement, options: SaveBannerOptions) {
    this.text = document.createElement('span')
    this.text.className = 'banner-text'
    this.text.textContent = BANNER_CHANGED

    this.actions = document.createElement('span')
    this.actions.className = 'banner-actions'

    this.reload = document.createElement('button')
    this.reload.type = 'button'
    this.reload.className = 'banner-action banner-action-reload'
    this.reload.dataset.action = 'reload'
    this.reload.textContent = 'Reload from disk'
    this.reload.addEventListener('click', options.onReload)

    const copy = document.createElement('button')
    copy.type = 'button'
    copy.className = 'banner-action'
    copy.dataset.action = 'copy'
    copy.textContent = 'Save as copy'
    copy.addEventListener('click', options.onSaveCopy)

    this.actions.append(this.reload, copy)
    this.element.replaceChildren(this.text, this.actions)
  }

  show(message: string = BANNER_CHANGED, options: SaveBannerShowOptions = {}): void {
    this.text.textContent = message
    this.reload.hidden = !(options.canReload ?? message !== BANNER_REMOVED)
    this.element.hidden = false
  }

  hide(): void {
    this.element.hidden = true
  }
}
