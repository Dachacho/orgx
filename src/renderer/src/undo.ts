import { historyField } from '@codemirror/commands'
import { EditorState, type Extension } from '@codemirror/state'

/**
 * A serialized editor state: the buffer, its selection and CodeMirror's undo
 * history. It crosses the IPC boundary as plain JSON.
 */
export type UndoSnapshot = Record<string, unknown> & { doc: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Serialize the undo-relevant part of a live editor state. */
export function snapshotState(state: EditorState): UndoSnapshot {
  return state.toJSON({ history: historyField })
}

/**
 * Rebuild an editor state from a snapshot, but only when the snapshot belongs
 * to exactly the file that is on disk now. History records positions in the
 * buffer it was taken from; applying it to different bytes would corrupt the
 * undo of those bytes, so a mismatch is treated as no history at all.
 */
export function restoreState(
  snapshot: unknown,
  doc: string,
  extensions: Extension
): EditorState | null {
  if (!isRecord(snapshot) || snapshot.doc !== doc) return null

  try {
    return EditorState.fromJSON(snapshot, { extensions }, { history: historyField })
  } catch {
    return null
  }
}
