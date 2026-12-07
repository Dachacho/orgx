import type { BootstrapState, OrgxApi } from '../../shared/api'
import { SaveBanner } from './banner'
import { REVEAL_CONTEXTS } from './commands'
import { createOutlineEditor } from './editor'
import { RevealLine } from './reveal'
import { createSaveController, type SaveController } from './save-controller'
import { createUndoPersistence, type UndoPersistence } from './undo-persistence'
import './style.css'

const editorElement = document.querySelector('#editor')
const noticeElement = document.querySelector('#notice')
const revealElement = document.querySelector('#reveal')
const bannerElement = document.querySelector('#banner')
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
if (!(bannerElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #banner')
}
if (!(rootElement instanceof HTMLDivElement)) {
  throw new Error('shell markup is missing: #app')
}

const editorParent = editorElement
const notice = noticeElement
const bannerParent = bannerElement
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
  let save: SaveController | null = null

  // An external reload rewrites the buffer but is not an edit: it must not
  // mark the Document dirty or add a step to undo.
  let applyingReload = false

  const banner = new SaveBanner(bannerParent, {
    onReload: () => void save?.reloadFromDisk(),
    onSaveCopy: () => void save?.saveAsCopy()
  })

  const editor = createOutlineEditor({
    parent: editorParent,
    doc: state.text,
    history: restoredUndo,
    onDocChange: () => {
      if (applyingReload) return
      save?.touch()
      undo?.touch()
    },
    onNotice: (message) => {
      if (message === null) reveal.clear()
      else reveal.flash(message)
    }
  })

  save = createSaveController({
    api,
    documentPath: state.documentPath,
    initialStamp: state.stamp,
    getText: editor.text,
    onState: (saveState) => reveal.setSaveState(saveState),
    onConflict: (conflict) => {
      if (conflict === null) banner.hide()
      else banner.show(conflict.disk.exists ? 'File changed on disk' : 'File removed on disk')
    },
    onReload: (text) => {
      applyingReload = true
      editor.replaceDoc(text)
      applyingReload = false
    },
    onSavedCopy: (savedPath) => {
      const name = savedPath.split(/[/\\]/).pop() ?? savedPath
      reveal.flash(`Saved as ${name}`)
      undo = createUndoPersistence(api, savedPath, editor.snapshot)
    }
  })

  undo = createUndoPersistence(api, state.documentPath, editor.snapshot)

  window.addEventListener('blur', () => save?.flush())
  window.addEventListener('focus', () => void save?.checkExternal())

  const flushBeforeWindowGoes = (): void => {
    save?.flushSync()
    undo?.flush()
  }
  window.addEventListener('pagehide', flushBeforeWindowGoes)
  window.addEventListener('beforeunload', flushBeforeWindowGoes)

  reveal.start()
  reveal.setSaveState({ kind: 'idle' })
  editor.start()

  root.dataset.ready = 'true'
  api.editable()
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  notice.textContent = `orgx could not start: ${detail}`
  notice.hidden = false
})
