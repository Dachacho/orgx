import type { SaveState } from './save-controller'

/** One action the reveal line can offer, with the keys that reach it. */
export interface RevealCommand {
  /** Stable name, so a test or a later ticket can find the action. */
  id: string
  keys: readonly string[]
  label: string
}

/** All the commands available in each focus context, keyed by context name. */
export const REVEAL_CONTEXT_IDS = ['outline', 'overlay', 'capture', 'agenda', 'agenda-done'] as const

/** The fixed set of focus contexts the reveal line can show. */
export type RevealContextId = (typeof REVEAL_CONTEXT_IDS)[number]

export type RevealContexts = Readonly<Record<RevealContextId, readonly RevealCommand[]>>

/** The attribute an overlay puts on its root to claim the reveal line. */
export const REVEAL_ZONE_ATTRIBUTE = 'data-reveal-zone'

/** Overlay contexts that hand the line back when focus leaves their root. */
const TRANSIENT_CONTEXTS: ReadonlySet<RevealContextId> = new Set(['overlay', 'capture'])

function isRevealContext(value: string): value is RevealContextId {
  return (REVEAL_CONTEXT_IDS as readonly string[]).includes(value)
}

/** The zone the focused element belongs to, if any. */
export function revealZoneOf(target: EventTarget | null): RevealContextId | null {
  if (!(target instanceof Element)) return null
  const zone = target.closest(`[${REVEAL_ZONE_ATTRIBUTE}]`)?.getAttribute(REVEAL_ZONE_ATTRIBUTE)
  return zone !== null && zone !== undefined && isRevealContext(zone) ? zone : null
}

function renderCommand(command: RevealCommand, index: number): HTMLElement[] {
  const nodes: HTMLElement[] = []

  if (index > 0) {
    const separator = document.createElement('span')
    separator.className = 'reveal-separator'
    separator.textContent = '·'
    separator.setAttribute('aria-hidden', 'true')
    nodes.push(separator)
  }

  const commandElement = document.createElement('span')
  commandElement.className = 'reveal-command'
  commandElement.dataset.command = command.id

  for (const key of command.keys) {
    const kbd = document.createElement('kbd')
    kbd.textContent = key
    commandElement.append(kbd)
  }

  const label = document.createElement('span')
  label.className = 'reveal-label'
  label.textContent = command.label
  commandElement.append(label)

  nodes.push(commandElement)
  return nodes
}

/**
 * The one dimmed line at the bottom of the window. It lists the commands for
 * the current focus context and switches when focus enters an element that
 * declares its zone, so an overlay can take the line over and hand it back.
 *
 * The left edge belongs to save state. It stays put while the commands on the
 * right change, and it is announced politely rather than interrupting.
 */
export class RevealLine {
  private message: HTMLElement | null = null
  private messageTimer: ReturnType<typeof setTimeout> | null = null
  private lastSave: SaveState | null = null
  private readonly save: HTMLElement
  private readonly commands: HTMLElement

  private readonly handleFocusIn = (event: FocusEvent): void => {
    const zone = revealZoneOf(event.target)
    if (zone !== null && this.contexts[zone] !== undefined) {
      this.show(zone)
      return
    }

    // Leaving an overlay for chrome without its own context hands the line
    // back to the editor's hints instead of stranding overlay keys there.
    const context = this.element.dataset.revealContext
    if (
      context !== undefined &&
      isRevealContext(context) &&
      TRANSIENT_CONTEXTS.has(context)
    ) {
      this.show(this.fallback)
    }
  }

  private readonly handleKeyDown = (): void => {
    if (this.message !== null) this.clear()
  }

  constructor(
    private readonly element: HTMLElement,
    private readonly contexts: RevealContexts,
    private readonly fallback: RevealContextId
  ) {
    this.save = document.createElement('span')
    this.save.className = 'reveal-save'
    this.save.setAttribute('aria-live', 'polite')
    this.save.hidden = true

    this.commands = document.createElement('span')
    this.commands.className = 'reveal-commands'

    this.element.replaceChildren(this.save, this.commands)
  }

  start(): void {
    document.addEventListener('focusin', this.handleFocusIn)
    document.addEventListener('keydown', this.handleKeyDown, true)
    this.show(this.fallback)
  }

  show(context: string): void {
    if (!isRevealContext(context)) return

    const commands = this.contexts[context]
    if (commands === undefined) return

    this.clear()
    this.element.dataset.revealContext = context
    this.commands.replaceChildren(
      ...commands.flatMap((command, index) => renderCommand(command, index))
    )
  }

  /** The quiet save indicator: `Saved`, or a persistent failure reason. */
  setSaveState(state: SaveState): void {
    if (
      this.lastSave !== null &&
      this.lastSave.kind === state.kind &&
      (state.kind !== 'error' ||
        (this.lastSave.kind === 'error' && this.lastSave.reason === state.reason))
    ) {
      return
    }
    this.lastSave = state
    this.save.replaceChildren()

    if (state.kind === 'idle') {
      this.save.hidden = true
      this.save.removeAttribute('data-state')
      return
    }

    const dot = document.createElement('span')
    dot.className = 'reveal-save-dot'
    dot.setAttribute('aria-hidden', 'true')

    const text = document.createElement('span')
    text.className = 'reveal-save-text'

    if (state.kind === 'saved') {
      this.save.dataset.state = 'saved'
      text.textContent = 'Saved'
    } else {
      this.save.dataset.state = 'error'
      text.textContent = `Not saved — ${state.reason}`
    }

    this.save.append(dot, text)
    this.save.hidden = false
  }

  /**
   * Say why a command did nothing. The explanation sits in front of the
   * commands until the next keystroke or four seconds pass, whichever is
   * first, then the core hints come back on their own.
   */
  flash(text: string): void {
    this.clear()

    const message = document.createElement('span')
    message.className = 'reveal-message'
    message.setAttribute('role', 'status')
    message.textContent = text
    this.commands.prepend(message)
    this.message = message

    this.messageTimer = setTimeout(() => {
      this.messageTimer = null
      this.clear()
    }, 4000)
  }

  /** Remove the current explanation, if any. */
  clear(): void {
    if (this.messageTimer !== null) {
      clearTimeout(this.messageTimer)
      this.messageTimer = null
    }
    this.message?.remove()
    this.message = null
  }

  destroy(): void {
    this.clear()
    document.removeEventListener('focusin', this.handleFocusIn)
    document.removeEventListener('keydown', this.handleKeyDown, true)
  }
}
