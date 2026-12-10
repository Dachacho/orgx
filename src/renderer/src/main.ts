import type { Agenda } from '../../shared/agenda'
import type { BootstrapState, DocumentSummary, OrgxApi, UiPrefs } from '../../shared/api'
import { formatCalendarDay, splitDocumentTitle } from '../../shared/filename'
import {
  buildFocusBoard,
  completionMeter,
  deriveStreamDays,
  formatStreamDayHeader,
  STREAM_PAGE_SIZE
} from '../../shared/workbench'
import { AgendaView } from './agenda'
import { BacklinksPanel } from './backlinks'
import { SaveBanner } from './banner'
import { createCaptureConfig, taskCaptureLine } from './capture'
import { REVEAL_CONTEXTS } from './commands'
import { createOutlineEditor } from './editor'
import { FocusRail } from './focus-rail'
import { createNavigator, type Navigator } from './navigation'
import { OverlayHost } from './overlay'
import { RevealLine } from './reveal'
import { createSearchConfig } from './search'
import { Sidebar } from './sidebar'
import { StreamView } from './stream'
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
const mainElement = document.querySelector('main')
const sidebarElement = element('#sidebar', HTMLElement)
const sidebarListElement = element('#sidebar-documents', HTMLElement)
const sidebarToggleElement = element('#sidebar-toggle', HTMLButtonElement)
const backButton = element('#back', HTMLButtonElement)
const backToStreamButton = element('#back-to-stream', HTMLButtonElement)
const titleElement = element('#doc-title', HTMLElement)
const titleErrorElement = element('#doc-title-error', HTMLElement)
const backlinksElement = element('#backlinks', HTMLElement)
const tabsElement = element('#tabs', HTMLElement)
const meterElement = element('#meter', HTMLElement)
const focusToggleElement = element('#focus-toggle', HTMLButtonElement)
const focusRailElement = element('#focus-rail', HTMLElement)
const focusOpenElement = element('#focus-open', HTMLElement)
const focusDoneElement = element('#focus-done', HTMLElement)
const focusDoneSection = element('#focus-done-section', HTMLElement)
const focusClearElement = element('#focus-clear', HTMLElement)
const focusCountElement = element('#focus-count', HTMLElement)
const focusAddForm = element('#focus-add', HTMLFormElement)
const focusAddInput = element('#focus-add-input', HTMLInputElement)
const streamViewElement = element('#stream-view', HTMLElement)
const streamTodayLabel = element('#stream-today-label', HTMLElement)
const streamTodayFile = element('#stream-today-file', HTMLElement)
const streamEditorMount = element('#stream-editor-mount', HTMLElement)
const streamPastElement = element('#stream-past', HTMLElement)
const streamMoreButton = element('#stream-more', HTMLButtonElement)
const jotForm = element('#jot-form', HTMLFormElement)
const jotInput = element('#jot-input', HTMLInputElement)

const isMac = navigator.userAgent.includes('Mac')
const defaultPrefs: UiPrefs = {
  sidebarCollapsed: true,
  focusRailCollapsed: false,
  recentDocuments: []
}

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

type WorkbenchView = 'stream' | 'document'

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

  /** Which pane the left side shows; the Agenda temporarily owns the canvas. */
  let view: WorkbenchView = 'stream'
  let viewBeforeAgenda: WorkbenchView = 'stream'
  /** Stream is sticky until an explicit navigation asks for a Document. */
  let streamDesired = true
  let agendaVisible = false
  let pastPageSize = STREAM_PAGE_SIZE
  let streamRequest = 0
  let justDoneId: string | null = null
  let focusCollapsed = prefs.focusRailCollapsed

  const backlinks = new BacklinksPanel(backlinksElement, {
    onOpen: (backlink) => void navigator?.openBacklink(backlink)
  })

  const banner = new SaveBanner(bannerElement, {
    onReload: () => void navigator?.reloadFromDisk(),
    onSaveCopy: () => void navigator?.saveAsCopy()
  })

  const sidebar = new Sidebar(sidebarElement, sidebarListElement, sidebarToggleElement, {
    onOpen: (documentPath) => void navigator?.navigate(documentPath),
    onToday: () => void openStream(),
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

  const rail = new FocusRail(
    focusOpenElement,
    focusDoneElement,
    focusDoneSection,
    focusClearElement,
    focusCountElement,
    focusAddForm,
    focusAddInput,
    {
      onToggle: (row) => {
        // Remember the row so its moved DONE copy plays the one confirmation beat.
        if (row.state === 'TODO') justDoneId = row.id
        void currentNavigator.value?.toggleFocusTask(row)
      },
      onJump: (row) => {
        streamDesired = false
        void currentNavigator.value?.jumpToTask(row)
      },
      onAdd: (line) => addTask(line)
    }
  )

  const stream = new StreamView(
    streamViewElement,
    streamTodayLabel,
    streamTodayFile,
    streamPastElement,
    streamMoreButton,
    jotForm,
    jotInput,
    {
      onOpenDay: (day) => {
        streamDesired = false
        void currentNavigator.value?.navigate(day.documentPath)
      },
      onJot: (line) => currentNavigator.value?.captureToToday(line) ?? Promise.resolve(false),
      onLoadMore: () => {
        pastPageSize += STREAM_PAGE_SIZE
        void renderStream()
      }
    }
  )

  /**
   * Today's own file: the editor stays mounted here, so jotting or capturing
   * never has to switch buffers to keep the Stream current.
   */
  function mountEditor(streaming: boolean): void {
    if (streaming) {
      if (editorElement.parentElement !== streamEditorMount) {
        streamEditorMount.append(editorElement)
      }
      return
    }

    if (mainElement !== null && editorElement.parentElement !== mainElement) {
      mainElement.insertBefore(editorElement, backlinksElement)
    }
  }

  function applyView(next: WorkbenchView): void {
    view = next
    rootElement.dataset.view = next
    const streaming = next === 'stream'

    docHeaderElement.hidden = streaming
    backToStreamButton.hidden = next !== 'document'
    streamViewElement.hidden = !streaming
    backlinksElement.hidden = streaming
    editorElement.hidden = false

    mountEditor(streaming)
    renderTabs()
  }

  /** The Agenda replaces the whole left canvas; leaving restores the prior view. */
  function renderAgenda(agenda: Agenda | null): void {
    if (agenda !== null) {
      if (!agendaVisible) {
        viewBeforeAgenda = view
        agendaVisible = true
      }
      rootElement.dataset.view = 'agenda'
      docHeaderElement.hidden = true
      backToStreamButton.hidden = true
      editorElement.hidden = true
      streamViewElement.hidden = true
      backlinksElement.hidden = true
      // The Agenda is the full canvas; the rail returns when the canvas does.
      focusRailElement.hidden = true
      agendaView.show(agenda)
      renderTabs()
      return
    }

    agendaVisible = false
    agendaView.hide()
    focusRailElement.hidden = focusCollapsed
    streamDesired = viewBeforeAgenda === 'stream'
    applyView(viewBeforeAgenda)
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
    onFollowLink: (target) => void navigator?.followLink(target),
    onOpenExternalUrl: (url) => void api.openExternalUrl(url)
  })

  /**
   * Topic Documents the whisper-thin tab strip can reach: non-daily recents,
   * newest first, four slots (`⌘2`–`⌘5`).
   */
  function tabDocuments(): DocumentSummary[] {
    if (navigator === null) return []
    const byPath = new Map(navigator.documents().map((document) => [document.documentPath, document]))
    const seen = new Set<string>()
    const documents: DocumentSummary[] = []

    for (const documentPath of navigator.recentDocuments()) {
      if (documents.length >= 4) break
      if (seen.has(documentPath)) continue
      seen.add(documentPath)
      const summary = byPath.get(documentPath)
      if (summary === undefined || summary.isDaily) continue
      documents.push(summary)
    }

    return documents
  }

  function renderTabs(): void {
    if (navigator === null) return
    const currentPath = navigator.currentDocumentPath()
    const streaming = view === 'stream' && !agendaVisible

    const streamTab = document.createElement('button')
    streamTab.type = 'button'
    streamTab.id = 'stream-tab'
    streamTab.className = 'workbench-tab workbench-tab-stream'
    streamTab.dataset.tab = 'stream'
    streamTab.textContent = 'Stream'
    if (streaming) {
      streamTab.classList.add('workbench-tab-active')
      streamTab.setAttribute('aria-current', 'page')
    }
    streamTab.addEventListener('click', () => void openStream())

    const tabs = tabDocuments().map((summary) => {
      const tab = document.createElement('button')
      tab.type = 'button'
      tab.className = 'workbench-tab workbench-tab-document'
      tab.dataset.tab = 'document'
      tab.dataset.tabPath = summary.documentPath
      tab.textContent = summary.title
      tab.title = summary.title
      if (!streaming && currentPath === summary.documentPath) {
        tab.classList.add('workbench-tab-active')
        tab.setAttribute('aria-current', 'page')
      }
      tab.addEventListener('click', () => void openDocument(summary.documentPath))
      return tab
    })

    tabsElement.replaceChildren(streamTab, ...tabs)
  }

  async function openStream(): Promise<void> {
    if (navigator === null) return
    streamDesired = true
    pastPageSize = STREAM_PAGE_SIZE
    await navigator.openToday()
    streamDesired = true
    if (!agendaVisible) {
      applyView('stream')
      void renderStream()
    }
    editor.focus()
  }

  async function openDocument(documentPath: string): Promise<void> {
    if (navigator === null) return
    streamDesired = false
    await navigator.navigate(documentPath)
  }

  async function renderStream(): Promise<void> {
    if (navigator === null) return
    const request = ++streamRequest
    const now = new Date()
    const iso = formatCalendarDay(now)
    const plan = deriveStreamDays(navigator.documents(), now, pastPageSize)

    stream.renderToday(formatStreamDayHeader(iso, now), `${iso}.md`)

    const days = await Promise.all(
      plan.days.map(async (day) => {
        try {
          const snapshot = await api.readDocument(day.documentPath)
          return { ...day, text: splitDocumentTitle(snapshot.text).body }
        } catch {
          return { ...day, text: '' }
        }
      })
    )

    if (request !== streamRequest || view !== 'stream' || agendaVisible) return
    stream.renderDays(days, plan.hasMore)
  }

  function renderMeter(agenda: Agenda): void {
    const board = buildFocusBoard(agenda)
    const meter = completionMeter(board)
    const squares: HTMLElement[] = []
    for (let index = 0; index < meter.filled; index += 1) {
      const square = document.createElement('span')
      square.className = 'meter-filled'
      square.textContent = '■'
      squares.push(square)
    }
    for (let index = 0; index < meter.empty; index += 1) {
      const square = document.createElement('span')
      square.className = 'meter-empty'
      square.textContent = '□'
      squares.push(square)
    }

    const count = document.createElement('span')
    count.className = 'meter-count'
    count.textContent = ` ${meter.done}/${meter.total}`

    meterElement.replaceChildren(...squares, count)
    meterElement.title = `${meter.done} of ${meter.total} Tasks done`
    meterElement.setAttribute('aria-label', `${meter.done} of ${meter.total} Tasks done`)
    rail.render(board, justDoneId)
    if (justDoneId !== null) {
      // Keep the confirmation beat through the refreshes that follow a write.
      window.setTimeout(() => {
        justDoneId = null
      }, 420)
    }
  }

  async function refreshTasks(): Promise<void> {
    if (navigator === null) return
    try {
      renderMeter(await navigator.taskBoard())
    } catch {
      // The Reveal line already explains an unreadable Workspace.
    }
  }

  function setFocusCollapsed(collapsed: boolean, notify = true): void {
    focusCollapsed = collapsed
    focusRailElement.hidden = collapsed || agendaVisible
    rootElement.dataset.focusRail = collapsed ? 'closed' : 'open'
    focusToggleElement.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    focusToggleElement.setAttribute('aria-label', collapsed ? 'Show Focus rail' : 'Hide Focus rail')
    if (notify) navigator?.setFocusRailCollapsed(collapsed)
  }

  const currentNavigator = {
    get value(): Navigator | null {
      return navigator
    }
  }

  async function addTask(line: string): Promise<boolean> {
    if (navigator === null) return false
    const capture = taskCaptureLine(line)
    if (capture === null) return false
    const written = await navigator.captureToToday(capture)
    await refreshTasks()
    return written
  }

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
    onAgenda: renderAgenda,
    onChrome: () => {
      const daily = navigator?.currentIsDaily() === true
      if (!daily) streamDesired = false
      if (!agendaVisible) {
        applyView(streamDesired && daily ? 'stream' : 'document')
        if (view === 'stream') {
          void renderStream()
        } else {
          renderTabs()
        }
      } else {
        renderTabs()
      }
      void refreshTasks()
    },
    onTasks: (agenda) => {
      renderMeter(agenda)
    }
  })

  function openSwitcher(): void {
    const items = api.switcherItems()
    overlay.open({
      ...createSwitcherConfig({
        loadItems: () => items,
        documents: () => currentNavigator.value?.documents() ?? [],
        recentDocuments: () => currentNavigator.value?.recentDocuments() ?? [],
        currentDocumentPath: () => currentNavigator.value?.currentDocumentPath() ?? null,
        openDocument: (documentPath) => void openDocument(documentPath),
        openItem: (item) => void currentNavigator.value?.openItem(item),
        createDocument: (query) => void currentNavigator.value?.createAndOpen(query),
        openToday: () => void openStream(),
        openCapture: () => openCapture(),
        openAgenda: () => void currentNavigator.value?.openAgenda(),
        newDocument: () => void currentNavigator.value?.createDraft(),
        openSearch: () => openSearch(),
        toggleSidebar: () => currentNavigator.value?.toggleSidebar()
      }),
      onClose: () =>
        currentNavigator.value?.isAgendaOpen() === true
          ? agendaViewElement.focus()
          : editor.focus()
    })
  }

  function openSearch(): void {
    overlay.open({
      ...createSearchConfig({
        search: (query) => api.search(query),
        openResult: (result) => {
          streamDesired = false
          void currentNavigator.value?.openResult(result)
        },
        createDocument: (query) => void currentNavigator.value?.createAndOpen(query)
      }),
      onClose: () =>
        currentNavigator.value?.isAgendaOpen() === true
          ? agendaViewElement.focus()
          : editor.focus()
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
    const agendaScrollTop =
      currentNavigator.value?.isAgendaOpen() === true ? agendaViewElement.scrollTop : null

    overlay.open({
      ...createCaptureConfig({
        submit: (line) => currentNavigator.value?.captureToToday(line) ?? Promise.resolve(false)
      }),
      onClose: () => {
        editor.restoreSelection(selection, editorScrollTop)
        if (agendaScrollTop !== null) agendaViewElement.scrollTop = agendaScrollTop
      }
    })
  }

  function activateTab(index: number): void {
    if (index === 0) {
      void openStream()
      return
    }
    const document = tabDocuments()[index - 1]
    if (document !== undefined) void openDocument(document.documentPath)
  }

  window.addEventListener('keydown', (event) => {
    // An IME owns its keys: Escape dismisses its candidate window, and Enter or
    // arrows pick a candidate. Acting on them here would also navigate Back.
    if (event.isComposing || event.keyCode === 229) return

    const mod = isMac ? event.metaKey : event.ctrlKey
    const key = event.key.toLowerCase()
    const nav = currentNavigator.value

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

    // `⌘1`–`⌘5` tabs: Stream, then up to four recent topic Documents.
    if (mod && !event.shiftKey && !event.altKey && !event.repeat) {
      const slot = /^(?:Digit|Numpad)([1-5])$/.exec(event.code)
      const byKey = /^[1-5]$/.exec(key)
      const number = slot !== null ? Number(slot[1]) : byKey !== null ? Number(byKey[0]) : null
      if (number !== null) {
        event.preventDefault()
        activateTab(number - 1)
        return
      }
    }

    // `⌘T` returns to Stream / Today, exactly like `⌘1`.
    if (mod && !event.shiftKey && !event.altKey && (key === 't' || event.code === 'KeyT')) {
      event.preventDefault()
      void openStream()
      return
    }

    if (mod && event.shiftKey && (key === 'a' || event.code === 'KeyA')) {
      event.preventDefault()
      void nav?.openAgenda()
      return
    }

    if (nav?.isAgendaOpen() === true) {
      if (agendaView.handleKeydown(event)) {
        event.preventDefault()
        return
      }

      if (mod && (event.key === '[' || event.code === 'BracketLeft')) {
        event.preventDefault()
        void nav.closeAgenda()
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
      void nav?.createDraft()
      return
    }

    // The Focus rail toggle. Sidebar keeps its own top-bar button.
    if (mod && !event.shiftKey && (event.key === '\\' || event.code === 'Backslash')) {
      event.preventDefault()
      setFocusCollapsed(!focusCollapsed)
      return
    }

    if (mod && (event.key === '[' || event.code === 'BracketLeft')) {
      event.preventDefault()
      void nav?.back()
      return
    }

    if (event.key === 'Escape') {
      if (isInlineInput(event.target)) return
      event.preventDefault()
      void nav?.back()
    }
  })

  backButton.addEventListener('click', () => void currentNavigator.value?.back())
  backToStreamButton.addEventListener('click', () => void openStream())
  focusToggleElement.addEventListener('click', () => setFocusCollapsed(!focusCollapsed))

  setFocusCollapsed(focusCollapsed, false)

  await navigator.initial(state)
  applyView('stream')
  void refreshTasks()

  window.addEventListener('blur', () => currentNavigator.value?.flush())
  window.addEventListener('focus', () => void currentNavigator.value?.checkExternal())

  const flushBeforeWindowGoes = (): void => currentNavigator.value?.flushSync()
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
