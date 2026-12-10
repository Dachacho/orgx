import type { Agenda } from '../../shared/agenda'
import type { BootstrapState, OrgxApi, UiPrefs } from '../../shared/api'
import {
  createClock,
  createTestClock,
  millisecondsUntilNextLocalMidnight,
  type Clock,
  type TestClock
} from '../../shared/clock'
import {
  fileName,
  isDailyFilename,
  splitDocumentTitle,
  titleFromFilename
} from '../../shared/filename'
import { extractNode } from '../../shared/refile'
import { rolloverDecision } from '../../shared/rollover'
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
import { createRefileConfig } from './refile'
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
const breadcrumbElement = element('#breadcrumb', HTMLElement)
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
const streamTodayBody = element('#stream-today-body', HTMLElement)
const streamEditorMount = element('#stream-editor-mount', HTMLElement)
const streamPastElement = element('#stream-past', HTMLElement)
const streamMoreButton = element('#stream-more', HTMLButtonElement)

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
  const testClock = api.testHooks ? createTestClock() : null
  const clock: Clock = testClock ?? createClock()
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
  let agendaVisible = false
  let pastPageSize = STREAM_PAGE_SIZE
  let streamRequest = 0
  /** `top` after Today is chosen; `keep` while moving between inline days. */
  let streamScroll: 'keep' | 'top' = 'keep'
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
    onTrash: (documentPath) => void navigator?.trash(documentPath),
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
      onReschedule: (row, isoDate) =>
        navigator?.rescheduleAgendaRow(row, isoDate) ?? Promise.resolve(false),
      onCloseTask: (row) => void navigator?.closeDoneTask(row),
      onCloseAll: () => void navigator?.closeAllDoneTasks(),
      onClose: () => void navigator?.closeAgenda(),
      onNotice: (message) => {
        if (message === null) reveal.clear()
        else reveal.flash(message)
      },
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
        void currentNavigator.value?.jumpToTask(row)
      },
      onAdd: (line) => addTask(line)
    }
  )

  const stream = new StreamView(
    streamViewElement,
    streamTodayLabel,
    streamTodayFile,
    streamTodayBody,
    streamEditorMount,
    streamPastElement,
    streamMoreButton,
    {
      onOpenDay: (day) => {
        streamScroll = 'keep'
        void currentNavigator.value?.navigate(day.documentPath)
      },
      onOpenToday: () => void openStream(),
      onLoadMore: () => {
        pastPageSize += STREAM_PAGE_SIZE
        void renderStream()
      }
    }
  )

  /** The ISO day the open Document belongs to, or null for a topic Document. */
  function activeStreamIso(): string | null {
    const documentPath = currentNavigator.value?.currentDocumentPath() ?? null
    if (documentPath === null) return null
    const name = fileName(documentPath)
    if (!isDailyFilename(name)) return null
    return titleFromFilename(name)
  }

  function todayIso(): string {
    return clock.today()
  }

  /**
   * Put the live editor in the block of the open Daily Document. Today's block
   * owns the editor at launch; clicking an earlier day moves it right into that
   * day's `.stream-day` without leaving `data-view="stream"`.
   */
  function placeEditor(): void {
    const iso = activeStreamIso()
    if (iso === null) return
    const mount = stream.mountFor(iso, todayIso()) ?? streamEditorMount
    if (editorElement.parentElement === mount) return
    mount.append(editorElement)
  }

  function mountEditor(streaming: boolean): void {
    if (streaming) {
      placeEditor()
      return
    }

    if (mainElement !== null && editorElement.parentElement !== mainElement) {
      mainElement.insertBefore(editorElement, backlinksElement)
    }
  }

  /** Daily Documents live in Stream; a topic Document gets its own page. */
  function desiredView(): WorkbenchView {
    return currentNavigator.value?.currentIsDaily() === true ? 'stream' : 'document'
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
    renderBreadcrumb()
  }

  /** The Agenda replaces the whole left canvas; leaving restores the prior view. */
  function renderAgenda(agenda: Agenda | null): void {
    if (agenda !== null) {
      agendaVisible = true
      rootElement.dataset.view = 'agenda'
      docHeaderElement.hidden = true
      backToStreamButton.hidden = true
      editorElement.hidden = true
      streamViewElement.hidden = true
      backlinksElement.hidden = true
      // The Agenda is the full canvas; the rail returns when the canvas does.
      focusRailElement.hidden = true
      agendaView.show(agenda)
      renderBreadcrumb()
      return
    }

    agendaVisible = false
    agendaView.hide()
    focusRailElement.hidden = focusCollapsed
    applyView(desiredView())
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

  /** The one location line: Stream (with its accent dot), Stream / Title, or Agenda. */
  function renderBreadcrumb(): void {
    if (navigator === null) {
      breadcrumbElement.replaceChildren()
      return
    }

    if (agendaVisible || navigator.isAgendaOpen()) {
      const label = document.createElement('span')
      label.className = 'breadcrumb-current'
      label.textContent = 'Agenda'
      breadcrumbElement.replaceChildren(label)
      return
    }

    if (view === 'stream') {
      const dot = document.createElement('span')
      dot.className = 'breadcrumb-dot'
      dot.setAttribute('aria-hidden', 'true')

      const label = document.createElement('span')
      label.className = 'breadcrumb-current'
      label.textContent = 'Stream'

      breadcrumbElement.replaceChildren(dot, label)
      return
    }

    const streamLink = document.createElement('button')
    streamLink.type = 'button'
    streamLink.id = 'breadcrumb-stream'
    streamLink.className = 'breadcrumb-link'
    streamLink.textContent = 'Stream'
    streamLink.title = 'Back to Stream'
    streamLink.addEventListener('click', () => void openStream())

    const separator = document.createElement('span')
    separator.className = 'breadcrumb-separator'
    separator.textContent = '/'
    separator.setAttribute('aria-hidden', 'true')

    const current = document.createElement('span')
    current.className = 'breadcrumb-current'
    current.textContent = navigator.currentTitle() || 'Untitled'
    current.title = current.textContent

    breadcrumbElement.replaceChildren(streamLink, separator, current)
  }

  async function openStream(): Promise<void> {
    if (navigator === null) return
    pastPageSize = STREAM_PAGE_SIZE
    streamScroll = 'top'
    await navigator.openToday()
    if (!agendaVisible && currentNavigator.value?.currentIsDaily() === true) {
      applyView('stream')
      // The render triggered by navigation may already have consumed `top`;
      // the awaited render below is the one that must land at the top.
      streamScroll = 'top'
      await renderStream()
    }
    editor.focus()
  }

  async function openDocument(documentPath: string): Promise<void> {
    if (navigator === null) return
    await navigator.navigate(documentPath)
  }

  async function renderStream(): Promise<void> {
    if (navigator === null) return
    const request = ++streamRequest
    const now = clock.now()
    const iso = clock.today()
    const plan = deriveStreamDays(navigator.documents(), now, pastPageSize)
    const activeIso = activeStreamIso()
    const todayActive = activeIso === iso
    const scrollTop = streamScroll === 'top' ? 0 : stream.scrollTop()
    streamScroll = 'keep'

    let todayText = ''
    if (!todayActive) {
      try {
        const snapshot = await api.readDocument(navigator.todayDocumentPath())
        todayText = splitDocumentTitle(snapshot.text).body
      } catch {
        todayText = ''
      }
    }

    const days = await Promise.all(
      plan.days.map(async (day) => {
        if (activeIso === day.iso) return { ...day, text: '', active: true }

        try {
          const snapshot = await api.readDocument(day.documentPath)
          return { ...day, text: splitDocumentTitle(snapshot.text).body, active: false }
        } catch {
          return { ...day, text: '', active: false }
        }
      })
    )

    if (request !== streamRequest || view !== 'stream' || agendaVisible) return

    // Re-rendering day blocks paints the previously active day as a preview
    // and can move the one editor. If it held focus before the swap, it gets
    // focus back after landing in its new block.
    const hadFocus = editorElement.contains(document.activeElement)

    stream.renderToday(formatStreamDayHeader(iso, now), `${iso}.md`, todayText, todayActive, now)
    stream.renderDays(days, plan.hasMore, now)
    placeEditor()
    if (hadFocus) editor.focus()
    stream.setScrollTop(scrollTop)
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
    rail.render(board, justDoneId, clock.now())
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
    const capture = taskCaptureLine(line, clock.now())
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
    clock,
    onBackAvailability: (canGoBack) => {
      backButton.disabled = !canGoBack
    },
    onAgenda: renderAgenda,
    onChrome: () => {
      if (!agendaVisible) {
        applyView(desiredView())
        if (view === 'stream') void renderStream()
      } else {
        renderBreadcrumb()
      }
      void refreshTasks()
    },
    onTasks: (agenda) => {
      renderMeter(agenda)
    }
  })

  let lastRolloverIso = todayIso()
  let refreshedTasksIso = lastRolloverIso
  let midnightTimer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let rolloverChecking = false

  function scheduleMidnight(): void {
    if (midnightTimer !== null) clearTimeout(midnightTimer)
    midnightTimer = window.setTimeout(() => {
      midnightTimer = null
      void checkRollover()
    }, millisecondsUntilNextLocalMidnight(clock.now()))
  }

  /** The old Today has an overlay or an IME; try again without a big timer. */
  function scheduleRolloverRetry(): void {
    if (retryTimer !== null) return
    retryTimer = window.setTimeout(() => {
      retryTimer = null
      void checkRollover()
    }, 1000)
  }

  /**
   * The one local-day reaction. Focus, visibility, the midnight timer and the
   * E2E clock hook all land here. Task surfaces refresh first; then a clean
   * Stream rolls forward, a dirty Stream relabels in place, and every other
   * view stays exactly where the person left it.
   */
  async function checkRollover(): Promise<void> {
    if (rolloverChecking) return
    rolloverChecking = true

    try {
      const today = todayIso()

      if (today !== refreshedTasksIso) {
        await currentNavigator.value?.refreshTaskSurfaces()
        refreshedTasksIso = today
      }

      if (today === lastRolloverIso) return

      const decision = rolloverDecision({
        view: agendaVisible ? 'agenda' : view,
        activeIso: activeStreamIso(),
        previousTodayIso: lastRolloverIso,
        dirty: currentNavigator.value?.currentIsDirty() === true,
        overlayOpen: overlay.isOpen(),
        composing: editor.isComposing()
      })

      if (decision === 'defer') {
        scheduleRolloverRetry()
        return
      }

      lastRolloverIso = today
      if (retryTimer !== null) {
        clearTimeout(retryTimer)
        retryTimer = null
      }

      if (decision === 'roll') {
        await openStream()
      } else if (decision === 'relabel') {
        // A dirty old Today must keep a real file to live in before Stream
        // moves the editor into its YESTERDAY block. The buffer itself stays
        // untouched; no caret is reset and no words are discarded.
        await currentNavigator.value?.persist()
        await currentNavigator.value?.refreshWorkspace()
        await renderStream()
        reveal.flash('New day — ⌘T for Today')
      } else if (view === 'stream') {
        await renderStream()
      }
    } catch {
      // A failed refresh must not take the workbench down; the next trigger
      // (focus, visibility or midnight) tries again.
    } finally {
      rolloverChecking = false
      scheduleMidnight()
    }
  }

  /**
   * The floating panel's commit path is this window's own `⌘N` path: a clean
   * Today appends to the live buffer, dirty edits flush first, and the Index
   * and Focus rail refresh exactly as they do for an in-app capture.
   */
  api.onCaptureRequest(async (line) => {
    return currentNavigator.value?.captureToToday(line) ?? false
  })

  function openSwitcher(): void {
    const items = api.switcherItems()
    // `Move Node…` belongs to the editor: opening the switcher from chrome or
    // the Agenda must not offer to move a Node that has no caret.
    const editorActive = editorElement.contains(document.activeElement)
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
        toggleSidebar: () => currentNavigator.value?.toggleSidebar(),
        moveNode: () => openRefile(),
        canMoveNode: () => editorActive,
        trashDocument: () => {
          const documentPath = currentNavigator.value?.currentDocumentPath() ?? null
          if (documentPath !== null) void currentNavigator.value?.trash(documentPath)
        },
        // Only a persisted, non-daily topic Document can be trashed from here:
        // Stream's Today may not exist yet, and a draft has no path at all.
        canTrashDocument: () => {
          const nav = currentNavigator.value
          if (nav === null) return false
          const documentPath = nav.currentDocumentPath()
          if (documentPath === null || nav.currentIsDaily()) return false
          return nav.documents().some((document) => document.documentPath === documentPath)
        }
      }),
      onClose: () => {
        if (currentNavigator.value?.isAgendaOpen() === true) agendaViewElement.focus()
        else editor.focus()
        void checkRollover()
      }
    })
  }

  /**
   * `⌘⇧M`: choose a destination for the Node at the caret. The source buffer is
   * read now, and Esc hands back the exact selection and scroll untouched.
   */
  function openRefile(): void {
    if (overlay.isOpen()) return
    if (currentNavigator.value?.isAgendaOpen() === true) return

    const extraction = extractNode(editor.text(), editor.caret())
    if (extraction.kind === 'refused') {
      reveal.flash(extraction.message)
      return
    }

    const selection = editor.selection()
    const editorScrollTop = editor.scrollTop()
    const streamScrollTop = view === 'stream' ? streamViewElement.scrollTop : null

    overlay.open({
      ...createRefileConfig({
        loadItems: () => api.switcherItems(),
        documents: () => currentNavigator.value?.documents() ?? [],
        recentDocuments: () => currentNavigator.value?.recentDocuments() ?? [],
        currentDocumentPath: () => currentNavigator.value?.currentDocumentPath() ?? null,
        move: (destination) => void currentNavigator.value?.refile(destination)
      }),
      onClose: () => {
        editor.restoreSelection(selection, editorScrollTop)
        if (streamScrollTop !== null) streamViewElement.scrollTop = streamScrollTop
      }
    })
  }

  function openSearch(): void {
    overlay.open({
      ...createSearchConfig({
        search: (query) => api.search(query),
        openResult: (result) => {
          void currentNavigator.value?.openResult(result)
        },
        createDocument: (query) => void currentNavigator.value?.createAndOpen(query)
      }),
      onClose: () => {
        if (currentNavigator.value?.isAgendaOpen() === true) agendaViewElement.focus()
        else editor.focus()
        void checkRollover()
      }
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
    const streamScrollTop = view === 'stream' ? streamViewElement.scrollTop : null
    const agendaScrollTop =
      currentNavigator.value?.isAgendaOpen() === true ? agendaViewElement.scrollTop : null

    overlay.open({
      ...createCaptureConfig({
        submit: (line) => currentNavigator.value?.captureToToday(line) ?? Promise.resolve(false),
        now: () => clock.now()
      }),
      onClose: () => {
        editor.restoreSelection(selection, editorScrollTop)
        if (streamScrollTop !== null) streamViewElement.scrollTop = streamScrollTop
        if (agendaScrollTop !== null) agendaViewElement.scrollTop = agendaScrollTop
        void checkRollover()
      }
    })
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

    // `⌘⇧M` moves the Node at the caret. The Agenda has its own keys and no
    // editable caret, so the chord is ignored while it owns the canvas.
    if (
      mod &&
      event.shiftKey &&
      !event.altKey &&
      !event.repeat &&
      (key === 'm' || event.code === 'KeyM')
    ) {
      if (nav?.isAgendaOpen() === true) return
      event.preventDefault()
      openRefile()
      return
    }

    // `⌘1` and `⌘T` both land on Today at the top of Stream. There are no
    // shifting MRU tabs to cycle: one navigation model, one breadcrumb.
    if (mod && !event.shiftKey && !event.altKey && !event.repeat) {
      const slot = /^(?:Digit|Numpad)1$/.exec(event.code)
      if (slot !== null) {
        event.preventDefault()
        void openStream()
        return
      }
    }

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
  window.addEventListener('focus', () => {
    void currentNavigator.value?.checkExternal()
    void checkRollover()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkRollover()
  })

  const flushBeforeWindowGoes = (): void => currentNavigator.value?.flushSync()
  const stopRolloverTimers = (): void => {
    if (midnightTimer !== null) clearTimeout(midnightTimer)
    if (retryTimer !== null) clearTimeout(retryTimer)
    midnightTimer = null
    retryTimer = null
  }
  window.addEventListener('pagehide', () => {
    flushBeforeWindowGoes()
    stopRolloverTimers()
  })
  window.addEventListener('beforeunload', () => {
    flushBeforeWindowGoes()
    stopRolloverTimers()
  })

  reveal.start()
  reveal.setSaveState({ kind: 'idle' })
  editor.start()
  // Arm the first local-midnight boundary, and catch a launch that crossed it.
  void checkRollover()

  // A shortcut another app already owns is explained once, on the Reveal line.
  void api
    .globalCaptureStatus()
    .then((status) => {
      if (status.notice !== null) reveal.flash(status.notice)
    })
    .catch(() => {
      // A missing status reply changes no buffer; the rest of the app is calm.
    })

  if (testClock !== null) {
    const manual: TestClock = testClock
    window.__orgxTestClock = {
      now: () => clock.now().toISOString(),
      set: async (iso) => {
        const next = new Date(iso)
        if (Number.isNaN(next.getTime())) throw new Error('test clock: invalid ISO date')
        manual.set(next)
        await checkRollover()
        return clock.today()
      },
      advance: async (milliseconds) => {
        manual.advance(milliseconds)
        await checkRollover()
        return clock.today()
      }
    }
  }

  rootElement.dataset.ready = 'true'
  api.editable()
}

start().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message : String(error)
  noticeElement.textContent = `orgx could not start: ${detail}`
  noticeElement.hidden = false
})
