import type { BootstrapState, OrgxApi, UiPrefs } from '../../shared/api'
import type { Agenda } from '../../shared/agenda'
import { splitDocumentTitle } from '../../shared/filename'
import { AgendaView } from './agenda'
import { BacklinksPanel } from './backlinks'
import { SaveBanner } from './banner'
import { createCaptureConfig } from './capture'
import { REVEAL_CONTEXTS } from './commands'
import { createOutlineEditor } from './editor'
import { createNavigator, type Navigator } from './navigation'
import { OverlayHost } from './overlay'
import { RevealLine } from './reveal'
import { createSearchConfig } from './search'
import { Sidebar } from './sidebar'
import { createSwitcherConfig } from './switcher'
import { InlineTitle } from './title'
import './style.css'

function element<T extends HTMLElement>(selector: string, constructor: new () => T): T {
  const found = document.querySelector(selector)
  if (!(found instanceof constructor)) {
    throw new Error(`shell markup is missing: ${selector}`)
  }
  return found
}

const editorElement = element('#editor', HTMLDivElement)
const noticeElement = element('#notice', HTMLDivElement)
const revealElement = element('#reveal', HTMLDivElement)
const bannerElement = element('#banner', HTMLDivElement)
const docHeaderElement = element('#doc-header', HTMLDivElement)
const agendaViewElement = element('#agenda-view', HTMLElement)
const agendaSectionsElement = element('#agenda-sections', HTMLElement)
const agendaTabsElement = element('#agenda-tabs', HTMLElement)
const agendaCloseAllElement = element('#agenda-close-all', HTMLButtonElement)
const rootElement = element('#app', HTMLDivElement)
const sidebarElement = element('#sidebar', HTMLElement)
const sidebarListElement = element('#sidebar-documents', HTMLElement)
const sidebarToggleElement = element('#sidebar-toggle', HTMLButtonElement)
const backButton = element('#back', HTMLButtonElement)
const titleElement = element('#doc-title', HTMLElement)
const titleErrorElement = element('#doc-title-error', HTMLElement)
const backlinksElement = element('#backlinks', HTMLElement)

const isMac = navigator.userAgent.includes('Mac')
const defaultPrefs: UiPrefs = { sidebarCollapsed: true, recentDocuments: [] }

/** The preload bridge is the only way out of the renderer; refuse to run without it. */
function bridge(): OrgxApi {
  const api = window.orgx
  if (api === undefined) throw new Error('the preload bridge did not load')
  return api
}

/** Esc belongs to an inline input while one is open, not to the back stack. */
function isInlineInput(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('#doc-title, .deadline-input, input, textarea') !== null
  )
}

async function start(): Promise<void> {
  const api = bridge()
  const launch = await api.launch()

  /**
   * The launch notice explains a one-off recovery (for example, a moved
   * Workspace). Keep it up until the person acts, then drop it so a recovered
   * session does not carry the warning forever.
   */
  function dismissNotice(): void {
    if (noticeElement.hidden) return
    noticeElement.hidden = true
    noticeElement.textContent = ''
    window.removeEventListener('click', dismissNotice, true)
    window.removeEventListener('keydown', dismissNotice, true)
  }

  if (launch.notice !== null) {
    noticeElement.textContent = launch.notice
    noticeElement.hidden = false
    // Dismiss on the completed click, not on pointerdown: hiding the notice
    // mid-click would shift the topbar between press and release.
    window.addEventListener('click', dismissNotice, true)
    window.addEventListener('keydown', dismissNotice, true)
  }

  const [state, prefs] = await Promise.all([
    api.bootstrap(),
    api.readPrefs().catch((): UiPrefs => defaultPrefs)
  ])

  const restoredUndo: unknown = await api.loadUndo(state.documentPath).catch(() => null)

  const reveal = new RevealLine(revealElement, REVEAL_CONTEXTS, 'outline')
  const overlay = new OverlayHost()

  let navigator: Navigator | null = null

  const backlinks = new BacklinksPanel(backlinksElement, {
    onOpen: (backlink) => void navigator?.openBacklink(backlink)
  })

  const banner = new SaveBanner(bannerElement, {
    onReload: () => void navigator?.reloadFromDisk(),
    onSaveCopy: () => void navigator?.saveAsCopy()
  })

  const sidebar = new Sidebar(sidebarElement, sidebarListElement, sidebarToggleElement, {
    onOpen: (documentPath) => void navigator?.navigate(documentPath),
    onToday: () => void navigator?.openToday(),
    onAgenda: () => void navigator?.openAgenda(),
    onToggle: (collapsed) => navigator?.setSidebarCollapsed(collapsed)
  })
  sidebar.initialize(prefs.sidebarCollapsed)

  const agendaView = new AgendaView(
    agendaViewElement,
    agendaSectionsElement,
    agendaTabsElement,
    agendaCloseAllElement,
    {
      onJump: (row) => void navigator?.jumpToAgenda(row),
      onToggle: (row) => void navigator?.toggleAgendaState(row),
      onCloseTask: (row) => void navigator?.closeDoneTask(row),
      onCloseAll: () => void navigator?.closeAllDoneTasks(),
      onClose: () => void navigator?.closeAgenda(),
      onRevealZone: (zone) => reveal.show(zone)
    }
  )

  /** The Agenda replaces the editor canvas; the Title, banner and Backlinks leave with it. */
  function renderAgenda(agenda: Agenda | null): void {
    const open = agenda !== null
    rootElement.dataset.view = open ? 'agenda' : 'document'
    docHeaderElement.hidden = open
    editorElement.hidden = open
    backlinksElement.hidden = open
    if (agenda === null) agendaView.hide()
    else agendaView.show(agenda)
  }

  const title = new InlineTitle(titleElement, titleErrorElement, {
    onCommit: (value) =>
      navigator === null ? Promise.resolve('refused' as const) : navigator.commitTitle(value),
    onCancel: () => void navigator?.back(),
    onDailyAttempt: () =>
      reveal.flash("Daily Document titles are their dates and can't be renamed.")
  })

  const editor = createOutlineEditor({
    parent: editorElement,
    doc: splitDocumentTitle(state.text).body,
    history: restoredUndo,
    onDocChange: () => navigator?.noteEdit(),
    onNotice: (message) => {
      if (message === null) reveal.clear()
      else reveal.flash(message)
    },
    loadTargets: () => api.linkTargets(),
    onFollowLink: (target) => void navigator?.followLink(target)
  })

  navigator = createNavigator({
    api,
    editor,
    reveal,
    banner,
    title,
    sidebar,
    backlinks,
    initialPrefs: prefs,
    onBackAvailability: (canGoBack) => {
      backButton.disabled = !canGoBack
    },
    onAgenda: renderAgenda
  })

  const currentNavigator = navigator

  function openSwitcher(): void {
    const items = api.switcherItems()
    overlay.open({
      ...createSwitcherConfig({
        loadItems: () => items,
        documents: () => currentNavigator.documents(),
        recentDocuments: () => currentNavigator.recentDocuments(),
        currentDocumentPath: () => currentNavigator.currentDocumentPath(),
        openDocument: (documentPath) => void currentNavigator.navigate(documentPath),
        openItem: (item) => void currentNavigator.openItem(item),
        createDocument: (query) => void currentNavigator.createAndOpen(query),
        openToday: () => void currentNavigator.openToday(),
        openCapture: () => openCapture(),
        openAgenda: () => void currentNavigator.openAgenda(),
        newDocument: () => void currentNavigator.createDraft(),
        openSearch: () => openSearch(),
        toggleSidebar: () => currentNavigator.toggleSidebar()
      }),
      onClose: () => (currentNavigator.isAgendaOpen() ? agendaViewElement.focus() : editor.focus())
    })
  }

  function openSearch(): void {
    overlay.open({
      ...createSearchConfig({
        search: (query) => api.search(query),
        openResult: (result) => void currentNavigator.openResult(result),
        createDocument: (query) => void currentNavigator.createAndOpen(query)
      }),
      onClose: () => (currentNavigator.isAgendaOpen() ? agendaViewElement.focus() : editor.focus())
    })
  }

  /**
   * `⌘N` from anywhere: one line, one Node in today's Daily Document, and you
   * are back where you were. Focus, the exact selection and scroll are put back
   * after the buffer may have changed under the overlay.
   */
  function openCapture(): void {
    // `⌘N` while capture is already open keeps the typed line intact.
    if (overlay.zone() === 'capture') return

    const selection = editor.selection()
    const editorScrollTop = editor.scrollTop()
    const agendaScrollTop = currentNavigator.isAgendaOpen() ? agendaViewElement.scrollTop : null

    overlay.open({
      ...createCaptureConfig({
        submit: (line) => currentNavigator.captureToToday(line)
      }),
      onClose: () => {
        editor.restoreSelection(selection, editorScrollTop)
        if (agendaScrollTop !== null) agendaViewElement.scrollTop = agendaScrollTop
      }
    })
  }

  window.addEventListener('keydown', (event) => {
    // An IME owns its keys: Escape dismisses its candidate window, and Enter or
    // arrows pick a candidate. Acting on them here would also navigate Back.
    if (event.isComposing || event.keyCode === 229) return

    const mod = isMac ? event.metaKey : event.ctrlKey
    const key = event.key.toLowerCase()

    // Capture works from the editor, chrome, the Agenda and any open overlay.
    // Shift keeps the long-standing `⌘⇧N` for a brand-new Document.
    if (
      mod &&
      !event.shiftKey &&
      !event.altKey &&
      !event.repeat &&
      (key === 'n' || event.code === 'KeyN')
    ) {
      event.preventDefault()
      openCapture()
      return
    }

    if (overlay.isOpen()) return

    if (mod && event.shiftKey && (key === 'a' || event.code === 'KeyA')) {
      event.preventDefault()
      void currentNavigator.openAgenda()
      return
    }

    if (currentNavigator.isAgendaOpen()) {
      if (agendaView.handleKeydown(event)) {
        event.preventDefault()
        return
      }

      if (mod && (event.key === '[' || event.code === 'BracketLeft')) {
        event.preventDefault()
        void currentNavigator.closeAgenda()
        return
      }
    }

    if (mod && !event.altKey && (key === 'k' || event.code === 'KeyK')) {
      event.preventDefault()
      openSwitcher()
      return
    }

    if (mod && !event.altKey && (key === 'f' || event.code === 'KeyF')) {
      event.preventDefault()
      openSearch()
      return
    }

    if (mod && event.shiftKey && (key === 'n' || event.code === 'KeyN')) {
      event.preventDefault()
      void currentNavigator.createDraft()
      return
    }

    if (mod && !event.shiftKey && (event.key === '\\' || event.code === 'Backslash')) {
      event.preventDefault()
      currentNavigator.toggleSidebar()
      return
    }

    if (mod && (event.key === '[' || event.code === 'BracketLeft')) {
      event.preventDefault()
      void currentNavigator.back()
      return
    }

    if (event.key === 'Escape') {
      if (isInlineInput(event.target)) return
      event.preventDefault()
      void currentNavigator.back()
    }
  })

  backButton.addEventListener('click', () => void currentNavigator.back())

  await currentNavigator.initial(state)

  window.addEventListener('blur', () => currentNavigator.flush())
  window.addEventListener('focus', () => void currentNavigator.checkExternal())

  const flushBeforeWindowGoes = (): void => currentNavigator.flushSync()
  window.addEventListener('pagehide', flushBeforeWindowGoes)
  window.addEventListener('beforeunload', flushBeforeWindowGoes)

  reveal.start()
  reveal.setSaveState({ kind: 'idle' })
  editor.start()

  rootElement.dataset.ready = 'true'
  api.editable()
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  noticeElement.textContent = `orgx could not start: ${detail}`
  noticeElement.hidden = false
})
