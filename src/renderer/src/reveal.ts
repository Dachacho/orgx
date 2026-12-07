/** One action the reveal line can offer, with the keys that reach it. */
export interface RevealCommand {
  /** Stable name, so a test or a later ticket can find the action. */
  id: string
  keys: readonly string[]
  label: string
}

/** All the commands available in each focus context, keyed by context name. */
export type RevealContexts = Readonly<Record<string, readonly RevealCommand[]>>

/** The attribute an overlay puts on its root to claim the reveal line. */
export const REVEAL_ZONE_ATTRIBUTE = 'data-reveal-zone'

/** The zone the focused element belongs to, if any. */
export function revealZoneOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  return target.closest(`[${REVEAL_ZONE_ATTRIBUTE}]`)?.getAttribute(REVEAL_ZONE_ATTRIBUTE) ?? null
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
 */
export class RevealLine {
  private message: HTMLElement | null = null

  private readonly handleFocusIn = (event: FocusEvent): void => {
    const zone = revealZoneOf(event.target)
    if (zone !== null && this.contexts[zone] !== undefined) this.show(zone)
  }

  constructor(
    private readonly element: HTMLElement,
    private readonly contexts: RevealContexts,
    private readonly fallback: string
  ) {}

  start(): void {
    document.addEventListener('focusin', this.handleFocusIn)
    this.show(this.fallback)
  }

  show(context: string): void {
    const commands = this.contexts[context]
    if (commands === undefined) return

    this.clear()
    this.element.dataset.revealContext = context
    this.element.replaceChildren(
      ...commands.flatMap((command, index) => renderCommand(command, index))
    )
  }

  /**
   * Say why a command did nothing. The explanation sits in front of the
   * commands until the next command or a change of context.
   */
  flash(text: string): void {
    this.clear()

    const message = document.createElement('span')
    message.className = 'reveal-message'
    message.setAttribute('role', 'status')
    message.textContent = text
    this.element.prepend(message)
    this.message = message
  }

  /** Remove the current explanation, if any. */
  clear(): void {
    this.message?.remove()
    this.message = null
  }

  destroy(): void {
    this.clear()
    document.removeEventListener('focusin', this.handleFocusIn)
  }
}
