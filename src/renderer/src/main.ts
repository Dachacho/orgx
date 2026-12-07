import type { BootstrapState, OrgxApi } from '../../shared/api'
import { REVEAL_CONTEXTS } from './commands'
import { createOutlineEditor } from './editor'
import { RevealLine } from './reveal'
import type { UndoSnapshot } from './undo'
import './style.css'

/** How long edits can pile up before the undo snapshot is written. */
const UNDO_SAVE_DELAY = 300

const editorElement = document.querySelector('#editor')
const noticeElement = document.querySelector('#notice')
const revealElement = document.querySelector('#reveal')
const rootElement = document.querySelector('#app')

if (!(editorElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #editor must be a div')
}
if (!(noticeElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #notice')
}
if (!(revealElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #reveal')
}
if (!(rootElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #app')
}

const editorParent = editorElement
const notice = noticeElement
const reveal = new RevealLine(revealElement, REVEAL_CONTEXTS, 'outline')
const root = rootElement

/** The preload bridge is the only way out of the renderer; refuse to run without it. */
function bridge(): OrgxApi {
  const api = window.orgx
  if (api === undefined) throw new Error('the preload bridge did not load')
  return api
}

async function start(): Promise<void> {
  const api = bridge()
  const launch = await api.launch()

  if (launch.notice !== null) {
    notice.textContent = launch.notice
    notice.hidden = false
  }

  const state: BootstrapState = await api.bootstrap()

  let restoredUndo: unknown = null
  try {
    restoredUndo = await api.loadUndo()
  } catch {
    // A corrupt undo file is not a reason to fail to start. The document is
    // still the source of truth; the next edit writes a fresh undo snapshot.
    restoredUndo = null
  }

  let latestUndo: UndoSnapshot | null = null
  let pendingUndo: UndoSnapshot | null = null
  let undoTimer: ReturnType<typeof setTimeout> | null = null

  const persistUndo = (snapshot: UndoSnapshot): void => {
    latestUndo = snapshot
    pendingUndo = snapshot
    if (undoTimer !== null) return
    undoTimer = setTimeout(() => {
      undoTimer = null
      if (pendingUndo === null) return
      api.saveUndo(pendingUndo)
      pendingUndo = null
    }, UNDO_SAVE_DELAY)
  }

  const flushUndo = (): void => {
    if (undoTimer !== null) {
      clearTimeout(undoTimer)
      undoTimer = null
    }
    // Even if the debounced send already left, write the last snapshot
    // synchronously so a close cannot drop the newest undo step.
    if (latestUndo === null) return
    api.flushUndo(latestUndo)
    pendingUndo = null
  }

  window.addEventListener('pagehide', flushUndo)
  window.addEventListener('beforeunload', flushUndo)

  const editor = createOutlineEditor({
    parent: editorParent,
    doc: state.text,
    history: restoredUndo,
    onDocChange: (text) => {
      // Naive on purpose: ticket 05 replaces this with debounced atomic saves.
      // Ticket 01 only owes the file's existence: it appears on the first keystroke.
      void api.write(text)
    },
    onHistoryChange: persistUndo,
    onNotice: (message) => reveal.flash(message)
  })

  reveal.start()
  editor.focusEnd()

  root.dataset.ready = 'true'
  api.editable()
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  notice.textContent = `orgx could not start: ${detail}`
  notice.hidden = false
})
