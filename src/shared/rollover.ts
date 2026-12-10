/**
 * What a local calendar-day change means for the workbench.
 *
 * The decisions are pure so the tricky part — never yanking a caret or an
 * overlay across midnight — is exercised without a real window.
 */

export type RolloverDecision = 'roll' | 'relabel' | 'refresh' | 'defer'

export interface RolloverContext {
  /** The left canvas the person is looking at. */
  view: 'stream' | 'document' | 'agenda'
  /** The Daily Document that owns the live editor, if any. */
  activeIso: string | null
  /** The day the workbench considered today before the clock moved. */
  previousTodayIso: string
  /** The current buffer has unsaved edits. */
  dirty: boolean
  /** An overlay (`⌘K`, `⌘F`, `⌘N`) is open. */
  overlayOpen: boolean
  /** An IME composition owns the current keystroke. */
  composing: boolean
}

/**
 * - `roll`: a clean reader sitting on the old Today gets the new Today.
 * - `relabel`: a dirty Today keeps the caret; the block becomes Yesterday.
 * - `defer`: no view or editor may move until the overlay or IME finishes.
 * - `refresh`: every other view refreshes task surfaces without navigating.
 */
export function rolloverDecision(context: RolloverContext): RolloverDecision {
  if (context.view !== 'stream' || context.activeIso !== context.previousTodayIso) {
    return 'refresh'
  }
  if (context.overlayOpen || context.composing) return 'defer'
  return context.dirty ? 'relabel' : 'roll'
}
