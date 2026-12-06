import type { BootstrapState, OrgxApi } from '../../shared/api'
import './style.css'

const editorElement = document.querySelector('#editor')
const noticeElement = document.querySelector('#notice')
const rootElement = document.querySelector('#app')

if (!(editorElement instanceof HTMLTextAreaElement)) {
  throw new Error('shell markup is missing: #editor must be a textarea')
}
if (!(noticeElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #notice')
}
if (!(rootElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #app')
}

const editor = editorElement
const notice = noticeElement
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
  editor.value = state.text
  editor.focus()
  const end = editor.value.length
  editor.setSelectionRange(end, end)

  root.dataset.ready = 'true'
  api.editable()

  editor.addEventListener('input', () => {
    // Naive on purpose: ticket 05 replaces this with debounced atomic saves.
    // Ticket 01 only owes the file's existence: it appears on the first keystroke.
    void api.write(editor.value)
  })
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  notice.textContent = `orgx could not start: ${detail}`
  notice.hidden = false
})
