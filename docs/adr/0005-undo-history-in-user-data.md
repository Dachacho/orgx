# Undo history lives in userData, one snapshot per Document

Undo survives quit and relaunch. Each edited Document gets one snapshot in `app.getPath('userData')/undo/`, keyed by a hash of its absolute path. A snapshot is the whole editor state CodeMirror needs to keep undoing: the buffer, the selection and the history events themselves. It is restored only when the buffer in the snapshot is byte-identical to the Document on disk; otherwise the snapshot is ignored, not applied to different bytes. The newest 100 Documents keep a snapshot; older files are evicted at startup. Nothing is written inside the Workspace.

## Considered Options

- **Put the undo file beside the Document.** A synced folder would then carry app state, two machines could overwrite each other's undo, and the user's folder would contain files they did not write. ADR 0001 says the Workspace is the user's files, not the app's state.
- **Reuse ticket 06's version history.** Version history answers "show me what this file looked like"; undo answers "reverse the last edit in this buffer". They have different shapes, retention and readers, and ticket 06 depends on the atomic saver in ticket 05, which does not exist yet.
- **Persist only the previous version of the file.** One undo step after relaunch is not the promise; the history is. CodeMirror already serializes its full history, so storing it costs one field more than storing a single prior version.
- **Clear history whenever launch finds a mismatch.** That turns an external edit — a sync client, another editor — into silent data loss. The snapshot is kept and ignored instead; ticket 06 owns reconciling external changes.
- **A clock or a session id in the key.** A file path is the identity the user sees. Moving the Workspace starts a fresh history, which is honest: the old bytes were at a different path.

## Consequences

- The undo snapshot can be large, because it carries the buffer and its history. One snapshot per Document, capped at 100, bounds the directory; the 1 GB history cap in ticket 06 is a separate mechanism.
- An externally changed Document opens with no undo for its old bytes. The buffer is still truth; the guard is deliberate, not an error.
- Deleting a Document leaves its snapshot until retention evicts it. There is no automatic delete of undo history, because an accidental delete is the failure this decision exists to prevent.
- The renderer marks the Document dirty after edits, serializes the snapshot only when the throttled write is due, and flushes it synchronously when the window goes away. The snapshot and the Document write are separate files: the Document is written on each edit by ticket 01's naive path today, and by ticket 05's atomic saver later.
