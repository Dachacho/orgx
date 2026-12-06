import type { BootstrapState } from './env'
import './style.css'

const editor = document.querySelector<HTMLTextAreaElement>('#editor')
const notice = document.querySelector<HTMLDivElement>('#notice')
const app = document.querySelector<HTMLDivElement>('#app')

if (!editor || !notice || !app) throw new Error('shell markup is missing')

let hasDocument = false
let saveTimer: number | undefined

function scheduleWrite(firstKeystroke: boolean): void {
  const text = editor!.value

  if (firstKeystroke) {
    // The file is written by the first keystroke, not by the launch.
    hasDocument = true
    void window.orgx.write(text)
    return
  }

  if (saveTimer !== undefined) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    void window.orgx.write(editor!.value)
  }, 250)
}

async function start(): Promise<void> {
  const state: BootstrapState = await window.orgx.bootstrap()

  if (state.notice !== null) {
    notice!.textContent = state.notice
    notice!.hidden = false
  }

  hasDocument = state.exists
  editor!.value = state.text
  editor!.focus()
  const end = editor!.value.length
  editor!.setSelectionRange(end, end)

  app!.dataset.ready = 'true'

  window.orgx.editable()

  editor!.addEventListener('input', () => scheduleWrite(!hasDocument))
}

void start()
