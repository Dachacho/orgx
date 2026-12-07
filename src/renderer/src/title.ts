/**
 * The Inline Title above the editor.
 *
 * The Title is the Document's filename, so editing it is a rename, committed
 * once on Enter or blur — never per keystroke. Unsafe characters are previewed
 * live as the sanitized name, and a refused rename keeps the old Title.
 */

import { normalizeDisplayTitle, sanitizeTitle } from '../../shared/filename'

export interface TitleState {
  title: string
  isDaily: boolean
  /** The Daily Document's date line, or null. */
  subtitle: string | null
}

export type TitleCommitResult = 'ok' | 'refused'

export interface InlineTitleCallbacks {
  /** Commit a new Title. An empty value for a draft means `Untitled`. */
  onCommit: (title: string) => Promise<TitleCommitResult>
  /** Esc while editing, or a draft abandoned. */
  onCancel: () => void
  /** A Daily Document's read-only Title was clicked. */
  onDailyAttempt: () => void
}

export class InlineTitle {
  private committed = ''
  private daily = false
  private draft = false
  private editing = false
  private committing = false
  private pendingCommit: Promise<void> | null = null

  constructor(
    private readonly element: HTMLElement,
    private readonly errorElement: HTMLElement,
    private readonly callbacks: InlineTitleCallbacks
  ) {
    this.element.setAttribute('role', 'textbox')
    this.element.setAttribute('aria-label', 'Document title')
    this.element.spellcheck = false

    this.element.addEventListener('focus', () => {
      if (this.daily) {
        this.element.blur()
        this.callbacks.onDailyAttempt()
        return
      }
      this.editing = true
      this.clearError()
      this.caretToEnd()
    })

    this.element.addEventListener('blur', () => {
      if (!this.editing) return
      this.requestCommit()
    })

    this.element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        this.requestCommit()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.cancel()
        return
      }
      this.clearError()
    })

    this.element.addEventListener('input', () => {
      if (this.daily) {
        this.revert()
        this.callbacks.onDailyAttempt()
        return
      }
      // Typing after a refused rename makes the Title editable again.
      this.editing = true
      this.updateFilenameHint()
      this.clearError()
    })

    this.element.addEventListener('click', () => {
      if (this.daily) this.callbacks.onDailyAttempt()
    })
  }

  /** Show the committed Title of the open Document. */
  show(state: TitleState): void {
    this.committed = state.title
    this.daily = state.isDaily
    this.draft = false
    this.editing = false
    this.committing = false

    this.element.textContent = state.title
    this.element.contentEditable = state.isDaily ? 'false' : 'plaintext-only'
    this.element.setAttribute('aria-readonly', state.isDaily ? 'true' : 'false')
    this.element.dataset.daily = state.isDaily ? 'true' : 'false'
    this.element.dataset.draft = 'false'
    this.element.dataset.placeholder = 'Untitled'

    const subtitle = this.element.parentElement?.querySelector('#doc-subtitle')
    if (subtitle instanceof HTMLElement) {
      subtitle.textContent = state.subtitle ?? ''
      subtitle.hidden = state.subtitle === null
    }

    this.clearError()
  }

  /** Start a brand-new Document: an empty Title with the caret ready. */
  beginDraft(): void {
    this.committed = ''
    this.daily = false
    this.draft = true
    this.editing = true
    this.committing = false

    this.element.textContent = ''
    this.element.contentEditable = 'plaintext-only'
    this.element.setAttribute('aria-readonly', 'false')
    this.element.dataset.daily = 'false'
    this.element.dataset.draft = 'true'

    const subtitle = this.element.parentElement?.querySelector('#doc-subtitle')
    if (subtitle instanceof HTMLElement) {
      subtitle.textContent = ''
      subtitle.hidden = true
    }

    this.clearError()
    this.element.focus()
    this.caretToEnd()
  }

  value(): string {
    return this.element.textContent ?? ''
  }

  isEditing(): boolean {
    return this.editing
  }

  isDraft(): boolean {
    return this.draft
  }

  /**
   * Finish any in-flight Title edit before the caller changes Document. A
   * blur already started the commit; this waits for it instead of racing it.
   */
  async settle(): Promise<void> {
    if (this.editing && !this.committing && this.pendingCommit === null) {
      this.requestCommit()
    }
    if (this.pendingCommit !== null) await this.pendingCommit
  }

  private requestCommit(): void {
    if (this.pendingCommit !== null) return
    const run = this.commit().finally(() => {
      this.pendingCommit = null
    })
    this.pendingCommit = run
  }

  focus(): void {
    this.element.focus()
    this.caretToEnd()
  }

  setError(message: string): void {
    this.errorElement.textContent = message
    this.errorElement.hidden = false
  }

  clearError(): void {
    this.errorElement.textContent = ''
    this.errorElement.hidden = true
  }

  /** Put the old, committed Title back — after a refusal or an Esc. */
  revert(clearError = true): void {
    this.element.textContent = this.committed
    this.element.dataset.draft = 'false'
    this.draft = false
    this.clearFilenameHint()
    if (clearError) this.clearError()
  }

  private subtitleElement(): HTMLElement | null {
    const subtitle = this.element.parentElement?.querySelector('#doc-subtitle')
    return subtitle instanceof HTMLElement ? subtitle : null
  }

  private updateFilenameHint(): void {
    if (this.daily) return
    const subtitle = this.subtitleElement()
    if (subtitle === null) return

    const display = normalizeDisplayTitle(this.element.textContent ?? '')
    const stem = sanitizeTitle(display)

    if (display !== '' && stem !== display) {
      const targetName = stem === '' ? 'Untitled' : stem
      subtitle.textContent = `Saved as ${targetName}.md`
      subtitle.hidden = false
    } else {
      subtitle.textContent = ''
      subtitle.hidden = true
    }
  }

  private clearFilenameHint(): void {
    if (this.daily) return
    const subtitle = this.subtitleElement()
    if (subtitle === null) return
    subtitle.textContent = ''
    subtitle.hidden = true
  }

  private cancel(): void {
    const wasDraft = this.draft
    this.editing = false
    this.revert()
    this.element.blur()
    if (wasDraft) this.callbacks.onCancel()
  }

  private async commit(): Promise<void> {
    if (!this.editing || this.committing || this.daily) return

    const raw = this.element.textContent ?? ''
    const title = normalizeDisplayTitle(raw)

    if (!this.draft && title === '') {
      // Clearing an existing Title is a cancel, not a rename to Untitled.
      this.editing = false
      this.revert()
      this.element.blur()
      return
    }

    if (!this.draft && title === this.committed) {
      this.editing = false
      this.revert()
      return
    }

    this.committing = true
    try {
      const result = await this.callbacks.onCommit(title)
      if (result === 'refused') {
        this.revert(false)
      } else {
        this.draft = false
        this.clearFilenameHint()
      }
    } finally {
      this.committing = false
      this.editing = false
    }
  }

  private caretToEnd(): void {
    const selection = window.getSelection()
    if (selection === null) return

    const range = document.createRange()
    range.selectNodeContents(this.element)
    range.collapse(false)
    selection.removeAllRanges()
    selection.addRange(range)
  }
}
