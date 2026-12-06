import type { BootstrapState } from '../../shared/api'
import './style.css'

const editorElement = document.querySelector<HTMLTextAreaElement>('#editor')
const noticeElement = document.querySelector<HTMLDivElement>('#notice')
const appElement = document.querySelector<HTMLDivElement>('#app')

if (!editorElement || !noticeElement || !appElement) throw new Error('shell markup is missing')

const editor = editorElement
const notice = noticeElement
const root = appElement

async function start(): Promise<void> {
  const launch = await window.orgx.launch()

  if (launch.notice !== null) {
    notice.textContent = launch.notice
    notice.hidden = false
  }

  const state: BootstrapState = await window.orgx.bootstrap()
  editor.value = state.text
  editor.focus()
  const end = editor.value.length
  editor.setSelectionRange(end, end)

  root.dataset.ready = 'true'
  window.orgx.editable()

  editor.addEventListener('input', () => {
    // Naive on purpose: ticket 05 replaces this with debounced atomic saves.
    // Ticket 01 only owes the file's existence: it appears on the first keystroke.
    void window.orgx.write(editor.value)
  })
}

void start()
