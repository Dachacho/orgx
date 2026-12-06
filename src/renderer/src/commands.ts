import type { RevealContexts, RevealCommand } from './reveal'

const modifier = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl'

/**
 * The commands live here, once, and the reveal line renders them. A command is
 * a promise that its key works, so it is listed only after its ticket lands.
 */
export const OUTLINE_COMMANDS: readonly RevealCommand[] = [
  { id: 'fold', keys: ['Alt', '←'], label: 'Fold' },
  { id: 'unfold', keys: ['Alt', '→'], label: 'Unfold' },
  { id: 'undo', keys: [modifier, 'Z'], label: 'Undo' },
  { id: 'redo', keys: [modifier, 'Shift', 'Z'], label: 'Redo' }
]

export const REVEAL_CONTEXTS: RevealContexts = {
  outline: OUTLINE_COMMANDS
}
