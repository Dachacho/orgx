import type { RevealContexts, RevealCommand } from './reveal'

/**
 * The commands live here, once, and the reveal line renders them. A command is
 * a promise that its key works, so it is listed only after its ticket lands.
 */
const commandKey = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl'

export const OUTLINE_COMMANDS: readonly RevealCommand[] = [
  { id: 'new-sibling', keys: ['Enter'], label: 'New sibling' },
  { id: 'soft-break', keys: ['Shift', 'Enter'], label: 'Soft break' },
  { id: 'demote', keys: ['Tab'], label: 'Demote' },
  { id: 'promote', keys: ['Shift', 'Tab'], label: 'Promote' },
  { id: 'move-up', keys: ['Alt', '↑'], label: 'Move up' },
  { id: 'move-down', keys: ['Alt', '↓'], label: 'Move down' },
  { id: 'fold', keys: ['Alt', '←'], label: 'Fold' },
  { id: 'unfold', keys: ['Alt', '→'], label: 'Unfold' },
  { id: 'undo', keys: [commandKey, 'Z'], label: 'Undo' },
  { id: 'redo', keys: [commandKey, '⇧', 'Z'], label: 'Redo' }
]

export const REVEAL_CONTEXTS: RevealContexts = {
  outline: OUTLINE_COMMANDS
}
