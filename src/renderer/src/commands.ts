import type { RevealContexts, RevealCommand } from './reveal'

/**
 * The commands live here, once, and the reveal line renders them. A command is
 * a promise that its key works, so it is listed only after its ticket lands.
 *
 * The line stays calm: four core navigation hints at rest, and only the keys
 * that drive an open overlay while it is open.
 */
const commandKey = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl'

export const NAVIGATION_COMMANDS: readonly RevealCommand[] = [
  { id: 'switch', keys: [commandKey, 'K'], label: 'Switch' },
  { id: 'search', keys: [commandKey, 'F'], label: 'Search' },
  { id: 'agenda', keys: [commandKey, '⇧', 'A'], label: 'Agenda' },
  { id: 'sidebar', keys: [commandKey, '\\'], label: 'Sidebar' }
]

export const OVERLAY_COMMANDS: readonly RevealCommand[] = [
  { id: 'overlay-move', keys: ['↑', '↓'], label: 'Move' },
  { id: 'overlay-open', keys: ['↵'], label: 'Open' },
  { id: 'overlay-close', keys: ['Esc'], label: 'Close' }
]

export const AGENDA_COMMANDS: readonly RevealCommand[] = [
  { id: 'agenda-move', keys: ['↑', '↓'], label: 'Move' },
  { id: 'agenda-open', keys: ['↵'], label: 'Open' },
  { id: 'agenda-close', keys: ['Esc'], label: 'Close' }
]

/** Capture has no rows, so its line names only what Enter and Esc do. */
export const CAPTURE_COMMANDS: readonly RevealCommand[] = [
  { id: 'capture-submit', keys: ['↵'], label: 'Add to today' },
  { id: 'capture-close', keys: ['Esc'], label: 'Cancel' }
]

export const REVEAL_CONTEXTS: RevealContexts = {
  outline: NAVIGATION_COMMANDS,
  overlay: OVERLAY_COMMANDS,
  capture: CAPTURE_COMMANDS,
  agenda: AGENDA_COMMANDS
}
