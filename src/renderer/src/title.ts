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

    this.element.addEventListener('blur', (event) => {
      if (!this.editing) return

      // Leaving an untouched draft (no Title, no body) must not create an
      // empty `Untitled.md`. Focus entering an overlay is the common way here
      // (`⌘⇧N` → `⌘K`), and closing that overlay has to leave no file behind.
      if (
        this.draft &&
        this.titleIsEmpty() &&
        (this.bodyIsEmpty() || this.focusMovedToOverlay(event))
      ) {
        // Keep the draft itself; only stop treating the Title as mid-edit.
        this.editing = false
        return
      }

      this.requestCommit()
    })

    this.element.addEventListener('keydown', (event) => {
      // An IME confirming a candidate fires Enter/Escape too; acting on it
      // would commit or abandon a half-typed Title.
      if (event.isComposing || event.keyCode === 229) return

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
    // An untouched draft (no Title, no body) is not a Document yet. Settling
    // it must not force `Untitled.md` into existence: `⌘⇧N` → `⌘⇧A` or a
    // sidebar click is leaving the draft, not creating it. Typing the body or
    // pressing Enter in the Title still commits through their own paths.
    if (this.draft && this.titleIsEmpty() && this.bodyIsEmpty()) {
      this.editing = false
      return
    }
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

  /** The Title field holds only whitespace. */
  private titleIsEmpty(): boolean {
    return normalizeDisplayTitle(this.element.textContent ?? '') === ''
  }

  /**
   * The draft's editor body is still empty. A brand-new draft starts on an
   * empty buffer, so the rendered lines are the honest state a blur sees. The
   * Stream's quiet placeholder is chrome, never buffer text.
   */
  private bodyIsEmpty(): boolean {
    const content = this.element.ownerDocument.querySelector('#editor .cm-content')
    if (content === null) return true

    const text = content.textContent ?? ''
    const placeholder = content.querySelector('.cm-placeholder')
    if (placeholder !== null && text === (placeholder.textContent ?? '')) return true
    return text === ''
  }

  /** The blur is handing focus to an open overlay (`⌘K`, `⌘F`, `⌘N`). */
  private focusMovedToOverlay(event: FocusEvent): boolean {
    const target = event.relatedTarget
    if (target instanceof Element && target.closest('.overlay-root') !== null) return true

    const active = this.element.ownerDocument.activeElement
    return active instanceof Element && active.closest('.overlay-root') !== null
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
