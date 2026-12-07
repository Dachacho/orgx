import type { BootstrapState, OrgxApi } from '../../shared/api'
import { REVEAL_CONTEXTS } from './commands'
import { createOutlineEditor } from './editor'
import { RevealLine } from './reveal'
import { createUndoPersistence, type UndoPersistence } from './undo-persistence'
import './style.css'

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
    restoredUndo = await api.loadUndo(state.documentPath)
  } catch {
    // A corrupt undo file is not a reason to fail to start. The document is
    // still the source of truth; the next edit writes a fresh undo snapshot.
    restoredUndo = null
  }

  let undo: UndoPersistence | null = null

  const editor = createOutlineEditor({
    parent: editorParent,
    doc: state.text,
    history: restoredUndo,
    onDocChange: (text) => {
      // Naive on purpose: ticket 05 replaces this with debounced atomic saves.
      // Ticket 01 only owes the file's existence: it appears on the first keystroke.
      void api.write(text)
      undo?.touch()
    },
    onNotice: (message) => {
      if (message === null) reveal.clear()
      else reveal.flash(message)
    }
  })

  undo = createUndoPersistence(api, state.documentPath, editor.snapshot)
  window.addEventListener('pagehide', undo.flush)
  window.addEventListener('beforeunload', undo.flush)

  reveal.start()
  editor.start()

  root.dataset.ready = 'true'
  api.editable()
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  notice.textContent = `orgx could not start: ${detail}`
  notice.hidden = false
})
