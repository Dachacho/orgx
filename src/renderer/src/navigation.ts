/**
 * Navigation owns the open Document: switching, the back stack, the Inline
 * Title's rename path, New Document, and the light UI prefs.
 *
 * Everything that changes which bytes are on screen goes through one place,
 * so a pending save is flushed before the buffer changes and the undo snapshot
 * follows the Document, never a stale path.
 */

import type {
  BacklinkRecord,
  BootstrapState,
  DocumentSnapshot,
  DocumentStamp,
  DocumentSummary,
  LinkTargetRecord,
  OrgxApi,
  SearchRecord,
  SwitcherRecord,
  UiPrefs
} from '../../shared/api'
import {
  buildAgenda,
  closeAgendaTask,
  setAgendaRowDeadline,
  toggleAgendaRowState,
  type Agenda,
  type AgendaRow,
  type AgendaSourceNode
} from '../../shared/agenda'
import {
  composeDocumentText,
  fileName,
  isDailyFilename,
  needsTitleProperty,
  normalizeDisplayTitle,
  splitDocumentTitle,
  titleFromFilename
} from '../../shared/filename'
import type { Clock } from '../../shared/clock'
import { createLinkResolver, type LinkTarget } from '../../shared/links'
import { outlineHeadings } from '../../shared/markdown'
import { extractNode, moveNodeWithinDocument } from '../../shared/refile'
import { AGENDA_ENTRY, createBackStack, type BackEntry } from './back-stack'
import type { BacklinksPanel } from './backlinks'
import type { SaveBanner } from './banner'
import { appendCaptureNode } from './capture'
import type { EditorPosition, OutlineEditor } from './editor'
import type { RefileDestination } from './refile'
import type { RevealLine } from './reveal'
import {
  createSaveController,
  CONFLICT_REASON,
  reasonOf,
  type SaveController
} from './save-controller'
import type { Sidebar } from './sidebar'
import type { InlineTitle, TitleCommitResult } from './title'
import { createUndoPersistence, type UndoPersistence } from './undo-persistence'

export interface NavigatorOptions {
  api: OrgxApi
  editor: OutlineEditor
  reveal: RevealLine
  banner: SaveBanner
  title: InlineTitle
  sidebar: Sidebar
  backlinks: BacklinksPanel
  initialPrefs: UiPrefs
  /** The one local-calendar clock: Today paths and Agenda buckets read it. */
  clock: Clock
  onBackAvailability: (canGoBack: boolean) => void
  /** The Agenda opened with its active and settled rows, or closed with null. */
  onAgenda: (agenda: Agenda | null) => void
  /** Chrome-level facts changed: tabs, Stream day list, current Document. */
  onChrome?: () => void
  /** The Focus rail's flat task state changed (save, capture, toggle, close). */
  onTasks?: (agenda: Agenda) => void
}

export interface Navigator {
  /** Adopt the Document the editor was created with. */
  initial(bootstrap: BootstrapState): Promise<void>
  navigate: (
    documentPath: string,
    position?: EditorPosition,
    node?: LiveHeadingHint
  ) => Promise<void>
  openItem: (item: SwitcherRecord) => Promise<void>
  openResult: (result: SearchRecord) => Promise<void>
  openToday: () => Promise<void>
  /** Open the Agenda, flushing the current buffer first. */
  openAgenda: () => Promise<void>
  /** Leave the Agenda and restore whatever was open before it. */
  closeAgenda: () => Promise<void>
  /** Jump from the Agenda to its Node, pushing the Agenda back. */
  jumpToAgenda: (row: AgendaRow) => Promise<void>
  /** Jump from the Focus rail to its Node, pushing the prior spot back. */
  jumpToTask: (row: AgendaRow) => Promise<void>
  /** Mark an Agenda Task DONE through the atomic save path. */
  toggleAgendaState: (row: AgendaRow) => Promise<void>
  /** Set, replace or clear an Agenda row's deadline atomically. */
  rescheduleAgendaRow: (row: AgendaRow, isoDate: string | null) => Promise<boolean>
  /** Mark a Focus rail Task DONE through the same atomic save path. */
  toggleFocusTask: (row: AgendaRow) => Promise<void>
  /** Write `closed:: YYYY-MM-DD` to one finished Task. */
  closeDoneTask: (row: AgendaRow) => Promise<void>
  /** Write `closed:: YYYY-MM-DD` to every finished Task in one step. */
  closeAllDoneTasks: () => Promise<void>
  isAgendaOpen: () => boolean
  /** A switcher/search create offer: `<title>.md`, then open it. */
  createAndOpen: (title: string) => Promise<void>
  /**
   * Move the Node at the caret to another Document, another heading, or the
   * end of the same Document. The destination is written before the source.
   */
  refile: (destination: RefileDestination) => Promise<boolean>
  /** `⌘N`: append one capture line to today's Daily Document. */
  captureToToday: (line: string) => Promise<boolean>
  /** `⌘⇧N`: an untitled draft with the Title focused. */
  createDraft: () => Promise<void>
  /** Commit the Inline Title: rename, or create a draft's file. */
  commitTitle: (title: string) => Promise<TitleCommitResult>
  /** Move a topic Document to the OS Trash and sync the whole workbench. */
  trash: (documentPath: string) => Promise<boolean>
  /** Follow a `[[...]]` Link, creating a missing Document when asked. */
  followLink: (target: LinkTarget) => Promise<void>
  /** Jump to the Document and line a Backlink came from. */
  openBacklink: (backlink: BacklinkRecord) => Promise<void>
  back: () => Promise<void>
  canGoBack: () => boolean
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleFocusRail: () => boolean
  setFocusRailCollapsed: (collapsed: boolean) => void
  focusRailCollapsed: () => boolean
  documents: () => readonly DocumentSummary[]
  recentDocuments: () => readonly string[]
  currentDocumentPath: () => string | null
  currentTitle: () => string
  currentIsDaily: () => boolean
  /** Absolute path of today's `YYYY-MM-DD.md`, whether or not it exists yet. */
  todayDocumentPath: () => string
  /** The derived agenda, without switching the left pane to it. */
  taskBoard: () => Promise<Agenda>
  /** Rebuild the Focus rail and an open Agenda against the live clock. */
  refreshTaskSurfaces: () => Promise<void>
  /** Refresh the Workspace's Document list, then chrome that depends on it. */
  refreshWorkspace: () => Promise<void>
  /** Write the current buffer through the one save path. */
  persist: () => Promise<boolean>
  /** True while the current buffer has edits the save loop has not written. */
  currentIsDirty: () => boolean
  noteEdit: () => void
  reloadFromDisk: () => Promise<void>
  saveAsCopy: () => Promise<void>
  checkExternal: () => Promise<void>
  flush: () => void
  flushSync: () => void
}

interface CurrentDocument {
  documentPath: string | null
  title: string
  /** Explicit `title::` line stored in the file when Title differs from filename. */
  titleProperty: string | null
  isDaily: boolean
  draft: boolean
}

/**
 * A Node remembered by the Index. Its heading path is the stable identity: the
 * line and offset drift as soon as unsaved edits move text above the target.
 */
export interface LiveHeadingHint {
  /** Ancestors and the heading itself, joined with ` › `. */
  headingPath: string
  /** The line the Index recorded, used only to choose between duplicates. */
  line?: number
}

/** The full heading path the Index gives a Node: ancestors, then itself. */
function headingPathWith(ancestors: string, title: string): string {
  return ancestors === '' ? title : `${ancestors} › ${title}`
}

function lineAtOffset(text: string, offset: number): number {
  let line = 0
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text[index] === '\n') line += 1
  }
  return line
}

/**
 * Find a Node's heading in the live buffer, returning the offset of its first
 * character. Same-Document jumps arrive with Index offsets that predate any
 * unsaved edits above the target; the heading path survives those edits, so it
 * is what a jump resolves against.
 */
export function resolveLiveHeadingOffset(
  text: string,
  hint: LiveHeadingHint
): number | null {
  const wanted = hint.headingPath.trim()
  if (wanted === '') return null

  const stack: { title: string; level: number }[] = []
  let best: { offset: number; distance: number } | null = null

  for (const heading of outlineHeadings(text)) {
    while (stack.length > 0 && stack[stack.length - 1]!.level >= heading.level) stack.pop()
    const path = [...stack.map((entry) => entry.title), heading.title].join(' › ')
    stack.push({ title: heading.title, level: heading.level })

    if (path !== wanted) continue

    const distance =
      hint.line === undefined ? 0 : Math.abs(lineAtOffset(text, heading.from) - hint.line)
    if (best === null || distance < best.distance) {
      best = { offset: heading.from, distance }
    }
  }

  return best?.offset ?? null
}

/**
 * The Agenda rides the back stack with one optional return entry. Only the
 * opening that pushed that entry may pop it: re-entering the Agenda through
 * Back must leave the entries beneath it alone when the reader later leaves.
 */
export interface AgendaReturnTracker {
  /** The Agenda opened; `pushed` says whether it added a return entry. */
  opened(pushed: boolean): void
  /** The Agenda was re-entered through Back, so it pushed nothing this time. */
  reentered(): void
  /** The Agenda closed through Back, consuming its return entry. */
  closed(): void
  /** Pop the return entry only when this opening put it there. */
  leave(pop: () => void): boolean
}

export function createAgendaReturnTracker(): AgendaReturnTracker {
  let pushed = false
  return {
    opened(didPush) {
      pushed = didPush
    },
    reentered() {
      pushed = false
    },
    closed() {
      pushed = false
    },
    leave(pop) {
      const shouldPop = pushed
      pushed = false
      if (shouldPop) pop()
      return shouldPop
    }
  }
}

function stampOf(snapshot: DocumentSnapshot): DocumentStamp {
  return { exists: snapshot.exists, mtimeMs: snapshot.mtimeMs, hash: snapshot.hash }
}

function dailySubtitle(title: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(title)
  if (match === null) return null

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  })
}

function refusalMessage(reason: string): string {
  switch (reason) {
    case 'collision':
      return 'That name is already taken. Keeping the old Title.'
    case 'daily':
      return 'Daily Document titles are their dates.'
    case 'invalid':
      return 'A Document needs a name.'
    default:
      return 'That Document is no longer on disk.'
  }
}

export function createNavigator(options: NavigatorOptions): Navigator {
  const { api, editor, reveal, banner, title, sidebar, backlinks, clock } = options
  const backStack = createBackStack()
  const agendaReturn = createAgendaReturnTracker()

  let prefs: UiPrefs = {
    sidebarCollapsed: options.initialPrefs.sidebarCollapsed,
    focusRailCollapsed: options.initialPrefs.focusRailCollapsed,
    recentDocuments: [...options.initialPrefs.recentDocuments]
  }
  let current: CurrentDocument = {
    documentPath: null,
    title: '',
    titleProperty: null,
    isDaily: false,
    draft: false
  }
  let documents: DocumentSummary[] = []
  let workspaceDir = ''
  let save: SaveController | null = null
  let undo: UndoPersistence | null = null
  let applyingReload = false
  let switching = false
  /**
   * A draft's first body keystroke creates its file lazily. Every navigation
   * waits for this before switching, so the typed body is already on disk and
   * the committed path is the one the next Document replaces.
   */
  let draftCommitInFlight: Promise<boolean> | null = null
  let backlinkTimer: ReturnType<typeof setTimeout> | null = null
  let backlinkRequest = 0
  let taskTimer: ReturnType<typeof setTimeout> | null = null
  let agendaOpen = false

  /** Today's Daily Document may not exist on disk until its first write. */
  function isTodayPath(documentPath: string): boolean {
    const name = fileName(documentPath)
    return isDailyFilename(name) && titleFromFilename(name) === clock.today()
  }

  /** `YYYY-MM-DD.md` beside the other Documents, created on first write. */
  function todayDocumentPath(): string {
    return `${workspaceDir}${clock.today()}.md`
  }

  function persistPrefs(): void {
    void api
      .writePrefs(prefs)
      .then((saved) => {
        prefs = saved
      })
      .catch(() => {
        // Prefs are a convenience; never block navigation on them.
      })
  }

  function recordRecent(documentPath: string): void {
    prefs = {
      ...prefs,
      recentDocuments: [documentPath, ...prefs.recentDocuments.filter((path) => path !== documentPath)].slice(
        0,
        10
      )
    }
    persistPrefs()
  }

  function replaceRecent(oldPath: string, newPath: string): void {
    prefs = {
      ...prefs,
      recentDocuments: prefs.recentDocuments.map((path) => (path === oldPath ? newPath : path))
    }
    persistPrefs()
  }

  function captureForCurrent(): BackEntry | null {
    if (current.documentPath === null) return null
    const capture = editor.capture()
    return {
      documentPath: current.documentPath,
      scrollTop: capture.scrollTop,
      caret: capture.caret
    }
  }

  function currentDocumentFrom(
    documentPath: string,
    titleProperty: string | null
  ): CurrentDocument {
    const name = fileName(documentPath)
    const stem = titleFromFilename(name)
    return {
      documentPath,
      title: titleProperty ?? stem,
      titleProperty,
      isDaily: isDailyFilename(name),
      draft: false
    }
  }

  function createController(documentPath: string, stamp: DocumentStamp): void {
    save?.cancel()
    // The old schedule must not fire after this Document is gone: its timer
    // would write a stale snapshot under the new path's undo file.
    undo?.cancel()
    save = createSaveController({
      api,
      documentPath,
      initialStamp: stamp,
      getText: () => composeDocumentText(current.titleProperty, editor.text()),
      onState: (state) => {
        reveal.setSaveState(state)
        if (state.kind === 'saved') {
          // A new or edited Link changes resolution and incoming Links.
          editor.refreshLinks()
          scheduleBacklinks()
          // A State or deadline edited in the buffer reaches the Focus rail.
          scheduleTasks()
        }
      },
      onConflict: (conflict) => {
        if (conflict === null) banner.hide()
        else banner.show(conflict.disk.exists ? 'File changed on disk' : 'File removed on disk')
      },
      onReload: (rawText) => {
        const split = splitDocumentTitle(rawText)
        if (current.documentPath !== null) {
          current = currentDocumentFrom(current.documentPath, split.title)
        }
        // The reload replaces the history with fresh bytes; a pending undo
        // debounce from before the reload would serialize the stale document.
        undo?.cancel()
        applyingReload = true
        editor.resetDoc(split.body)
        applyingReload = false
        syncChrome()
      },
      onSavedCopy: (savedPath) => {
        void adoptSavedCopy(savedPath)
      },
      debounceMs: api.timings.saveDebounceMs,
      maxWaitMs: api.timings.saveMaxWaitMs
    })

    undo = createUndoPersistence(
      api,
      documentPath,
      editor.snapshot,
      api.timings.undoSaveDelayMs
    )
  }

  async function refreshBacklinks(): Promise<void> {
    const documentPath = current.documentPath
    const request = ++backlinkRequest

    if (documentPath === null) {
      backlinks.render([], null)
      return
    }

    try {
      const rows = await api.backlinks(documentPath)
      if (request !== backlinkRequest || current.documentPath !== documentPath) return
      backlinks.render(rows, documentPath)
    } catch {
      if (request === backlinkRequest && current.documentPath === documentPath) {
        backlinks.render([], documentPath)
      }
    }
  }

  /** Typing saves in bursts; one Backlinks refresh after the burst is enough. */
  function scheduleBacklinks(): void {
    if (backlinkTimer !== null) clearTimeout(backlinkTimer)
    backlinkTimer = setTimeout(() => {
      backlinkTimer = null
      void refreshBacklinks()
    }, 150)
  }

  function syncChrome(): void {
    title.show({
      title: current.title,
      isDaily: current.isDaily,
      subtitle: current.isDaily
        ? dailySubtitle(current.title)
        : current.documentPath === null
          ? null
          : fileName(current.documentPath)
    })
    sidebar.setAgendaActive(agendaOpen)
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
    options.onBackAvailability(backStack.canGoBack())

    editor.refreshLinks()
    if (backlinkTimer !== null) {
      clearTimeout(backlinkTimer)
      backlinkTimer = null
    }
    options.onChrome?.()
    void refreshBacklinks()
  }

  async function refreshDocuments(): Promise<void> {
    try {
      documents = await api.listDocuments()
    } catch {
      return
    }
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
    options.onChrome?.()
  }

  /** Map the Index's switcher rows to the plain records the Agenda consumes. */
  function agendaSources(items: readonly SwitcherRecord[]): AgendaSourceNode[] {
    const documentTitles = new Map<string, string>()
    for (const item of items) {
      if (item.kind === 'document') documentTitles.set(item.documentPath, item.title)
    }

    return items
      .filter((item) => item.kind === 'node')
      .map((item) => ({
        documentPath: item.documentPath,
        documentTitle:
          documentTitles.get(item.documentPath) ?? titleFromFilename(fileName(item.documentPath)),
        title: item.title,
        headingPath: item.headingPath,
        state: item.state,
        deadline: item.deadline,
        closed: item.closed,
        line: item.line,
        offset: item.offset
      }))
  }

  async function loadAgenda(): Promise<Agenda> {
    try {
      return buildAgenda(agendaSources(await api.switcherItems()), clock.now())
    } catch {
      reveal.flash('Could not read the Workspace.')
      return { sections: [], rows: [], done: [], taskCount: 0 }
    }
  }

  /**
   * Push a fresh agenda to every task surface. The Focus rail is always told;
   * the full Agenda only redraws while it is the open view, so a check-off in
   * the rail can never yank the left pane away.
   */
  async function publishTasks(agenda?: Agenda): Promise<void> {
    if (options.onTasks === undefined && !agendaOpen) return
    const next = agenda ?? (await loadAgenda())
    options.onTasks?.(next)
    if (agendaOpen) options.onAgenda(next)
  }

  /** Typing saves in bursts; one task refresh after the burst is enough. */
  function scheduleTasks(): void {
    if (options.onTasks === undefined) return
    if (taskTimer !== null) clearTimeout(taskTimer)
    taskTimer = setTimeout(() => {
      taskTimer = null
      void publishTasks()
    }, 150)
  }

  /**
   * A Document was chosen while the Agenda was open (sidebar, switcher, Today).
   * Drop the view and the entry that opening it pushed, so the next Back does
   * not resurrect a view the person already left.
   */
  function leaveAgendaView(): void {
    if (!agendaOpen) return
    agendaOpen = false
    options.onAgenda(null)
    // Only the opening that pushed a return entry may pop it. An Agenda
    // re-entered through Back sits above someone else's entry, which a plain
    // pop here would silently discard.
    agendaReturn.leave(() => backStack.pop())
    syncChrome()
  }

  /** A draft is worth committing once either the Title or the body has words. */
  function draftHasContent(): boolean {
    return editor.text() !== '' || normalizeDisplayTitle(title.value()) !== ''
  }

  async function flushCurrent(): Promise<boolean> {
    // A lazy draft commit may still be writing the body. Finish it first so the
    // flush that follows sees a real Document, not the empty draft shell.
    if (draftCommitInFlight !== null) {
      const committed = await draftCommitInFlight
      if (!committed) return false
    }
    if (current.draft) return true
    if (save === null) return true

    const result = await save.flushNow()
    if (!result.ok) {
      reveal.flash(result.reason)
      return false
    }

    undo?.flush()
    return true
  }

  function adoptDocument(
    snapshot: DocumentSnapshot,
    history: unknown,
    position?: EditorPosition
  ): void {
    const split = splitDocumentTitle(snapshot.text)
    editor.load(split.body, history ?? null, position)
    current = currentDocumentFrom(snapshot.documentPath, split.title)
    createController(snapshot.documentPath, stampOf(snapshot))
  }

  async function adoptSavedCopy(savedPath: string): Promise<void> {
    // The old instance's debounce timer would otherwise fire later and write
    // the copy's snapshot over the original Document's undo file.
    undo?.cancel()
    current = currentDocumentFrom(savedPath, current.titleProperty)
    undo = createUndoPersistence(api, savedPath, editor.snapshot, api.timings.undoSaveDelayMs)
    recordRecent(savedPath)
    await refreshDocuments()
    syncChrome()
  }

  async function loadHistory(documentPath: string): Promise<unknown> {
    try {
      return await api.loadUndo(documentPath)
    } catch {
      return null
    }
  }

  async function restoreDocumentEntry(entry: BackEntry): Promise<void> {
    const snapshot = await api.readDocument(entry.documentPath)
    if (!snapshot.exists && !isTodayPath(entry.documentPath)) {
      reveal.flash('That Document is no longer on disk.')
      syncChrome()
      return
    }

    const history = await loadHistory(entry.documentPath)
    adoptDocument(snapshot, history, { caret: entry.caret, scrollTop: entry.scrollTop })
    recordRecent(entry.documentPath)
    await refreshDocuments()
    syncChrome()
    editor.focus()
  }

  /**
   * Create the draft's file on the first body keystroke. This is deliberately
   * not `commitDraft`: the editor must never be reloaded here, because the
   * person keeps typing while the IPC call is out. The file gets the buffer as
   * it was when the write started; any newer characters are marked dirty on the
   * fresh controller so the normal debounce writes them next.
   */
  async function commitDraftFromEdit(): Promise<boolean> {
    const createdBody = editor.text()
    const draftTitle = title.value()

    try {
      const result = await api.createDocument(draftTitle, createdBody)
      if (!current.draft) return true

      const stem = titleFromFilename(fileName(result.documentPath))
      const titleProp = needsTitleProperty(result.title, stem) ? result.title : null
      current = currentDocumentFrom(result.documentPath, titleProp)

      // Show the committed Title without moving focus out of the editor.
      title.show({
        title: current.title,
        isDaily: current.isDaily,
        subtitle: current.isDaily ? dailySubtitle(current.title) : null
      })
      createController(result.documentPath, result.stamp)
      // Persist undo for the first keystroke, and if the user typed past the
      // captured bytes while `createDocument` was in flight, mark the buffer
      // dirty immediately before awaiting `refreshDocuments()` so a close or
      // navigation during the refresh cannot drop those characters.
      undo?.touch()
      if (editor.text() !== createdBody) {
        save?.touch()
      }
      recordRecent(result.documentPath)

      await refreshDocuments()
      if (!title.isEditing()) {
        syncChrome()
      } else {
        sidebar.render(documents, current.documentPath, prefs.recentDocuments)
      }
      return true
    } catch (error) {
      reveal.flash(`Could not create the Document — ${reasonOf(error)}`)
      return false
    }
  }

  /** Coalesce the first body keystroke into one in-flight draft creation. */
  function startDraftCommit(): void {
    if (draftCommitInFlight !== null) return
    draftCommitInFlight = commitDraftFromEdit().finally(() => {
      draftCommitInFlight = null
    })
  }

  /**
   * The shared navigation body. `pushCurrent` is false only when the caller
   * already pushed a view (the Agenda) in place of the Document it leaves.
   */
  async function navigateTo(
    documentPath: string,
    position: EditorPosition | undefined,
    pushCurrent: boolean,
    node?: LiveHeadingHint
  ): Promise<void> {
    await title.settle()

    if (draftCommitInFlight !== null) {
      const committed = await draftCommitInFlight
      if (!committed) return
    }

    if (current.draft && draftHasContent()) {
      // Moving away from a draft with words commits it as a Document first.
      // An untouched draft (no Title, no body) is simply abandoned below.
      const committed = await commitDraft(title.value())
      if (!committed) return
    }

    if (current.documentPath === documentPath) {
      if (position !== undefined) {
        let target = position
        // The Index's offsets were taken from bytes that may have moved since,
        // and the autosave debounce can finish while the switcher is open
        // (`isDirty()` goes false while its rows keep the older offsets).
        // Resolve a Node against the live buffer whenever we have one.
        const liveOffset =
          node === undefined ? null : resolveLiveHeadingOffset(editor.text(), node)
        if (liveOffset !== null) {
          target = { caret: liveOffset }
        } else if (save?.isDirty() === true) {
          // No heading to resolve against: flush first so the disk the offsets
          // came from is at least current.
          if (!(await flushCurrent())) return
        }

        if (pushCurrent) {
          const previous = captureForCurrent()
          if (previous !== null) backStack.push(previous)
        }
        editor.goTo(target)
        options.onBackAvailability(backStack.canGoBack())
      }
      editor.focus()
      return
    }

    if (!(await flushCurrent())) return

    const snapshot = await api.readDocument(documentPath)
    if (!snapshot.exists && !isTodayPath(documentPath)) {
      reveal.flash('That Document is no longer on disk.')
      return
    }

    const history = await loadHistory(documentPath)
    if (pushCurrent) {
      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)
    }

    adoptDocument(snapshot, history, position)
    recordRecent(documentPath)
    await refreshDocuments()
    syncChrome()
    editor.focus()
  }

  async function navigate(
    documentPath: string,
    position?: EditorPosition,
    node?: LiveHeadingHint
  ): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    leaveAgendaView()
    switching = true
    try {
      await navigateTo(documentPath, position, true, node)
    } finally {
      switching = false
    }
  }

  async function openAgenda(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    // Hold the switch across the flush and the transition: another navigation
    // must not interleave between the guard above and the Agenda becoming open.
    switching = true
    try {
      if (draftCommitInFlight !== null) {
        const committed = await draftCommitInFlight
        if (!committed) return
      }

      if (current.draft && draftHasContent()) {
        const committed = await commitDraft(title.value())
        if (!committed) return
      }

      if (!(await flushCurrent())) return

      if (agendaOpen) {
        options.onAgenda(await loadAgenda())
        return
      }

      const beforeSize = backStack.size()
      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)

      // A deduplicated push leaves the earlier entry untouched; recording
      // `true` here would let leaving the Agenda pop someone else's Document.
      agendaReturn.opened(backStack.size() > beforeSize)
      agendaOpen = true
      await refreshDocuments()
      const agenda = await loadAgenda()
      options.onAgenda(agenda)
      syncChrome()
    } finally {
      switching = false
    }
  }

  async function closeAgenda(): Promise<void> {
    if (switching || !agendaOpen) return
    await title.settle()
    // Another switch may have finished while the Title settled.
    if (switching || !agendaOpen) return

    switching = true
    try {
      agendaOpen = false
      options.onAgenda(null)

      const entry = backStack.pop()
      agendaReturn.closed()
      options.onBackAvailability(backStack.canGoBack())

      if (entry !== undefined && entry.agenda !== true) {
        await restoreDocumentEntry(entry)
      } else {
        await refreshDocuments()
        syncChrome()
        editor.focus()
      }
    } finally {
      switching = false
    }
  }

  async function jumpToAgenda(row: AgendaRow): Promise<void> {
    if (!agendaOpen) {
      await navigate(row.documentPath, { offset: row.offset, line: row.line })
      return
    }
    if (switching) return

    await title.settle()
    if (switching) return

    switching = true
    try {
      if (!(await flushCurrent())) return

      agendaOpen = false
      options.onAgenda(null)
      backStack.push(AGENDA_ENTRY)
      syncChrome()

      await navigateTo(
        row.documentPath,
        { offset: row.offset, line: row.line },
        false,
        { headingPath: headingPathWith(row.headingPath, row.title), line: row.line }
      )
    } finally {
      switching = false
    }
  }

  /**
   * Clicking a Focus rail title jumps to its Node with the same live-heading
   * resolution and back-stack push as the Agenda.
   */
  async function jumpToTask(row: AgendaRow): Promise<void> {
    await navigate(
      row.documentPath,
      { offset: row.offset, line: row.line },
      { headingPath: headingPathWith(row.headingPath, row.title), line: row.line }
    )
  }

  /**
   * Write a changed body through the atomic path and keep the editor's stamp in
   * step when the file on screen is the one that changed.
   */
  async function writeAgendaBody(
    snapshot: DocumentSnapshot,
    titleProperty: string | null,
    nextBody: string
  ): Promise<boolean> {
    const nextText = composeDocumentText(titleProperty, nextBody)
    const result = await api.write(snapshot.documentPath, nextText, stampOf(snapshot))
    if (result.kind === 'conflict') {
      reveal.flash('That Document changed on disk.')
      await publishTasks()
      return false
    }

    // The Agenda and the editor must share one stamp and undo snapshot after an
    // in-place write; otherwise returning to the Document would look like an
    // external edit or discard the open Document's undo history.
    if (current.documentPath === result.documentPath) {
      applyingReload = true
      editor.replaceDoc(nextBody)
      applyingReload = false
      save?.adoptDisk(stampOf(result))
      undo?.touch()
      undo?.flush()
      const top = backStack.peek()
      if (top !== undefined && top.agenda !== true && top.documentPath === result.documentPath) {
        top.caret = editor.caret()
      }
    }

    return true
  }

  async function editAgendaRow(
    row: AgendaRow,
    mutate: (body: string) => string | null,
    missingMessage: string,
    failurePrefix: string,
    successNotice?: string
  ): Promise<boolean> {
    if (switching) return false

    switching = true
    try {
      if (!(await flushCurrent())) return false

      const snapshot = await api.readDocument(row.documentPath)
      const split = splitDocumentTitle(snapshot.text)
      const nextBody = mutate(split.body)
      if (nextBody === null) {
        reveal.flash(missingMessage)
        await publishTasks()
        return false
      }

      if (nextBody !== split.body) {
        const written = await writeAgendaBody(snapshot, split.title, nextBody)
        if (!written) return false
      }

      await refreshDocuments()
      await publishTasks()
      if (successNotice !== undefined) reveal.flash(successNotice)
      return true
    } catch (error) {
      reveal.flash(`${failurePrefix} — ${reasonOf(error)}`)
      return false
    } finally {
      switching = false
    }
  }

  async function toggleAgendaState(row: AgendaRow): Promise<void> {
    await editAgendaRow(
      row,
      (body) => toggleAgendaRowState(body, row.offset, row.title),
      'That Task is no longer in the file.',
      'Could not update that Task'
    )
  }

  /**
   * Set, replace or clear one row's `deadline::` through the exact seam used by
   * the in-place State toggle and Close: background Documents save atomically,
   * and the loaded editor buffer adopts the rewritten bytes with its stamp, so
   * no conflict banner appears.
   */
  async function rescheduleAgendaRow(
    row: AgendaRow,
    isoDate: string | null
  ): Promise<boolean> {
    return editAgendaRow(
      row,
      (body) => setAgendaRowDeadline(body, row.offset, isoDate, row.title),
      'That Task is no longer in the file.',
      'Could not reschedule that Task'
    )
  }

  /** The Focus rail's checkbox: the exact same atomic State toggle as Agenda. */
  async function toggleFocusTask(row: AgendaRow): Promise<void> {
    await toggleAgendaState(row)
  }

  /** Close one finished Task by writing `closed:: <local today>`. */
  async function closeDoneTask(row: AgendaRow): Promise<void> {
    const isoDate = clock.today()
    await editAgendaRow(
      row,
      (body) => closeAgendaTask(body, row.offset, isoDate, row.title),
      'That Task is no longer finished.',
      'Could not close that Task',
      `Closed “${row.title}”.`
    )
  }

  /**
   * Close every unclosed DONE Task. Rows inside one Document are edited from
   * the bottom up so earlier insertions can never move a later heading offset.
   */
  async function closeAllDoneTasks(): Promise<void> {
    if (switching) return

    switching = true
    try {
      if (!(await flushCurrent())) return

      const agenda = await loadAgenda()
      const byDocument = new Map<string, AgendaRow[]>()
      for (const row of agenda.done) {
        const rows = byDocument.get(row.documentPath) ?? []
        rows.push(row)
        byDocument.set(row.documentPath, rows)
      }

      const isoDate = clock.today()
      let closedCount = 0
      let hadConflict = false
      for (const [documentPath, rows] of byDocument) {
        const snapshot = await api.readDocument(documentPath)
        const split = splitDocumentTitle(snapshot.text)
        let nextBody = split.body
        let docClosed = 0

        for (const row of [...rows].sort((left, right) => right.offset - left.offset)) {
          const updated = closeAgendaTask(nextBody, row.offset, isoDate, row.title)
          if (updated !== null && updated !== nextBody) {
            nextBody = updated
            docClosed += 1
          }
        }

        if (nextBody === split.body) continue
        const written = await writeAgendaBody(snapshot, split.title, nextBody)
        if (!written) {
          hadConflict = true
          break
        }
        closedCount += docClosed
      }

      await refreshDocuments()
      await publishTasks()
      if (!hadConflict && closedCount > 0) {
        reveal.flash(closedCount === 1 ? 'Closed 1 Task.' : `Closed ${closedCount} Tasks.`)
      }
    } catch (error) {
      reveal.flash(`Could not close the finished Tasks — ${reasonOf(error)}`)
    } finally {
      switching = false
    }
  }

  async function openItem(item: SwitcherRecord): Promise<void> {
    if (item.kind !== 'node') {
      await navigate(item.documentPath)
      return
    }

    await navigate(item.documentPath, { offset: item.offset, line: item.line }, {
      headingPath: headingPathWith(item.headingPath, item.title),
      line: item.line
    })
  }

  async function openResult(result: SearchRecord): Promise<void> {
    await navigate(result.documentPath, { offset: result.offset, line: result.line })
  }

  async function createAndOpen(titleText: string): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return
    leaveAgendaView()
    switching = true
    try {
      if (!(await flushCurrent())) return

      const result = await api.createDocument(titleText, '')
      if (result.kind === 'existing') {
        switching = false
        await navigate(result.documentPath)
        return
      }

      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)

      const snapshot = await api.readDocument(result.documentPath)
      adoptDocument(snapshot, null)
      recordRecent(result.documentPath)
      await refreshDocuments()
      syncChrome()
      editor.focus()
    } catch (error) {
      reveal.flash(`Could not create the Document — ${reasonOf(error)}`)
    } finally {
      switching = false
    }
  }

  /**
   * `Move Node…`: extract the Node at the caret, publish the destination first,
   * then remove it from the source buffer as one isolated undo step. The source
   * Document (or Stream) stays open so triage can continue.
   */
  async function refile(destination: RefileDestination): Promise<boolean> {
    if (switching) return false

    switching = true
    try {
      const source = editor.text()
      const caret = editor.caret()
      const sameDocument =
        destination.documentPath !== null && destination.documentPath === current.documentPath

      if (sameDocument) {
        const move = moveNodeWithinDocument(source, caret, destination.headingPath)
        if (move.kind === 'refused') {
          reveal.flash(move.message)
          return false
        }

        editor.applyStructural(move.changes, move.selection)
        // The switch guard above made `noteEdit` ignore the dispatch; this edit
        // is still real, so mark it dirty and persist it in one undo snapshot.
        save?.touch()
        undo?.touch()
        editor.focus()

        if (!(await flushCurrent())) return false
        await refreshDocuments()
        syncChrome()
        await publishTasks()
        reveal.flash(`Moved to ${destination.title}`)
        return true
      }

      const extraction = extractNode(source, caret)
      if (extraction.kind === 'refused') {
        reveal.flash(extraction.message)
        return false
      }
      const node = extraction.node

      // Data safety: main writes and indexes the destination first. If this
      // throws, the source buffer has not been touched yet.
      let result: Awaited<ReturnType<OrgxApi['refileNode']>>
      try {
        result = await api.refileNode({
          destinationPath: destination.documentPath,
          createTitle: destination.createTitle,
          parentHeadingPath: destination.headingPath,
          nodeText: node.text
        })
      } catch (error) {
        reveal.flash(`Could not refile — ${reasonOf(error)}`)
        return false
      }

      // The destination is safe. If the source buffer moved under the write,
      // leave the Node there rather than removing the wrong bytes; the copy is
      // already on disk and reported, so no words are lost.
      if (editor.text() !== source) {
        reveal.flash(`Moved to ${result.title} — the source changed while moving.`)
        return false
      }

      editor.applyStructural(
        [{ from: node.start, to: node.end, insert: '' }],
        node.caretAfterRemoval
      )
      save?.touch()
      undo?.touch()
      editor.focus()

      const flushed = await flushCurrent()
      await refreshDocuments()
      syncChrome()
      await publishTasks()

      if (!flushed) {
        reveal.flash(`Moved to ${result.title} — the source could not be saved.`)
      } else {
        reveal.flash(`Moved to ${result.title}`)
      }
      return true
    } finally {
      switching = false
    }
  }

  async function captureToToday(line: string): Promise<boolean> {
    if (switching) return false
    if (workspaceDir === '') return false

    const documentPath = todayDocumentPath()

    /** The Index rescans on read; the visible chrome must catch up now. */
    async function afterWrite(): Promise<void> {
      await refreshDocuments()
      await publishTasks()
    }

    try {
      // Today's Document is already on screen: keep its unsaved edits, append
      // to the live buffer, and let the one save path write the whole thing.
      if (current.documentPath === documentPath) {
        if (save === null) return false
        if (save.isConflicted()) {
          reveal.flash(CONFLICT_REASON)
          return false
        }

        const previousBody = editor.text()
        const nextBody = appendCaptureNode(previousBody, line, clock.now())
        if (nextBody === null || !nextBody.startsWith(previousBody)) {
          if (line.trim() !== '') reveal.flash('Add a title to capture.')
          return false
        }

        const suffix = nextBody.slice(previousBody.length)
        editor.appendDoc(suffix)

        const flushed = await save.flushNow()
        if (!flushed.ok) {
          // Put the live buffer back exactly where it was; Esc then leaves
          // nothing written and a retried Enter cannot append twice.
          editor.trimDocEnd(suffix.length)
          reveal.flash(flushed.reason)
          return false
        }

        await afterWrite()
        return true
      }

      // Today's Document is elsewhere or not written yet: append on disk with
      // the atomic save path, then let the Index rescan it on the next read.
      const snapshot = await api.readDocument(documentPath)
      const nextText = appendCaptureNode(snapshot.text, line, clock.now())
      if (nextText === null) {
        if (line.trim() !== '') reveal.flash('Add a title to capture.')
        return false
      }

      const result = await api.write(documentPath, nextText, stampOf(snapshot))
      if (result.kind === 'conflict') {
        reveal.flash('Today’s Daily Document changed on disk. Try capturing again.')
        return false
      }

      await afterWrite()
      return true
    } catch (error) {
      reveal.flash(`Could not capture — ${reasonOf(error)}`)
      return false
    }
  }

  async function followLink(target: LinkTarget): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (!current.draft && !(await flushCurrent())) return

    let targets: readonly LinkTargetRecord[]
    try {
      targets = await api.linkTargets()
    } catch {
      reveal.flash('Could not read the Workspace Index.')
      return
    }

    const resolution = createLinkResolver(targets).resolve(target)

    switch (resolution.kind) {
      case 'resolved': {
        const record = resolution.target
        const node =
          record.kind === 'node'
            ? { headingPath: headingPathWith(record.headingPath, record.title), line: record.line }
            : undefined
        await navigate(record.documentPath, { offset: record.offset, line: record.line }, node)
        return
      }

      case 'missing-heading': {
        // The Document exists; open it and say why the heading did not.
        await navigate(resolution.documentPath)
        reveal.flash(
          `No heading “${resolution.heading}” in “${resolution.documentTitle}”.`
        )
        return
      }

      case 'missing-document': {
        // Obsidian style: create immediately, no confirm dialog. A heading that
        // was requested with the new Document is reported, never invented.
        const documentTitle = resolution.title
        await createAndOpen(documentTitle)
        if (resolution.heading !== null) {
          reveal.flash(
            `Created “${documentTitle}” — it has no heading “${resolution.heading}” yet.`
          )
        }
        return
      }

      case 'missing-id': {
        reveal.flash(`No Node has id:: ${resolution.id}.`)
        return
      }
    }
  }

  async function openBacklink(backlink: BacklinkRecord): Promise<void> {
    await navigate(backlink.documentPath, {
      offset: backlink.offset,
      line: backlink.line
    })
  }

  async function openToday(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    const day = clock.today()
    if (!current.draft && current.isDaily && current.title === day) {
      leaveAgendaView()
      syncChrome()
      editor.focus()
      return
    }

    // Hold the switch across the Index read, then release it for the ordinary
    // navigate/create path (which takes the lock itself). Without this, another
    // switch could begin while the Index answers and replace the buffer under us.
    let documentPath: string | null = null
    switching = true
    try {
      await refreshDocuments()
      const existing = documents.find((document) => document.isDaily && document.title === day)
      if (existing !== undefined) documentPath = existing.documentPath
      else if (workspaceDir !== '') documentPath = `${workspaceDir}${day}.md`
    } finally {
      switching = false
    }

    if (documentPath !== null) {
      await navigate(documentPath)
      return
    }

    await createAndOpen(day)
  }

  async function createDraft(): Promise<void> {
    if (switching) return
    await title.settle()
    if (draftCommitInFlight !== null) {
      const committed = await draftCommitInFlight
      if (!committed) return
    }
    if (switching) return
    leaveAgendaView()
    if (current.draft) {
      title.focus()
      return
    }

    switching = true
    try {
      if (!(await flushCurrent())) return

      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)

      save?.cancel()
      undo?.flush()
      save = null
      undo = null

      editor.load('', null)
      current = {
        documentPath: null,
        title: '',
        titleProperty: null,
        isDaily: false,
        draft: true
      }

      // A draft lives in the single-Document view, never the Stream.
      options.onChrome?.()
      title.beginDraft()
      backlinks.render([], null)
      sidebar.render(documents, null, prefs.recentDocuments)
      options.onBackAvailability(backStack.canGoBack())
    } finally {
      switching = false
    }
  }

  async function commitDraft(titleText: string): Promise<boolean> {
    try {
      const result = await api.createDocument(titleText, editor.text())
      const snapshot = await api.readDocument(result.documentPath)

      adoptDocument(snapshot, null)
      recordRecent(result.documentPath)
      await refreshDocuments()
      syncChrome()
      editor.focus()
      return true
    } catch (error) {
      reveal.flash(`Could not create the Document — ${reasonOf(error)}`)
      return false
    }
  }

  async function commitTitle(titleText: string): Promise<TitleCommitResult> {
    if (draftCommitInFlight !== null) {
      const committed = await draftCommitInFlight
      if (!committed) return 'refused'
    }
    if (current.draft) return (await commitDraft(titleText)) ? 'ok' : 'refused'
    if (current.documentPath === null) return 'refused'
    if (current.isDaily) {
      reveal.flash('Daily Document titles are their dates.')
      return 'refused'
    }

    if (!(await flushCurrent())) return 'refused'

    const oldPath = current.documentPath
    let result: Awaited<ReturnType<OrgxApi['renameDocument']>>
    try {
      result = await api.renameDocument(oldPath, titleText)
    } catch (error) {
      // The rename failed before the Title was committed: keep the old Title
      // and tell the reader, never leave the header lying about the filename.
      const message = `Could not rename that Document — ${reasonOf(error)}`
      title.setError(message)
      reveal.flash(message)
      return 'refused'
    }

    if (result.kind === 'refused') {
      const message = refusalMessage(result.reason)
      title.setError(message)
      reveal.flash(message)
      return 'refused'
    }

    const historySnapshot = editor.snapshot()
    save?.cancel()

    const stem = titleFromFilename(fileName(result.documentPath))
    const titleProp = needsTitleProperty(result.title, stem) ? result.title : null
    current = currentDocumentFrom(result.documentPath, titleProp)
    createController(result.documentPath, result.stamp)
    api.saveUndo(result.documentPath, historySnapshot)

    backStack.remap(oldPath, result.documentPath)
    replaceRecent(oldPath, result.documentPath)
    recordRecent(result.documentPath)

    await refreshDocuments()
    syncChrome()
    editor.focus()
    return 'ok'
  }

  async function trash(documentPath: string): Promise<boolean> {
    if (switching) return false
    if (isDailyFilename(fileName(documentPath))) return false

    await title.settle()
    if (switching) return false

    // Only the open Document can have a pending debounce or in-flight write.
    // Flush it first so the Trash receives the words the person can see, then
    // cancel the timers before the file leaves the Workspace.
    const active = current.documentPath === documentPath && !current.draft

    switching = true
    let result: Awaited<ReturnType<OrgxApi['trashDocument']>> | null = null
    try {
      if (active) {
        if (!(await flushCurrent())) return false
        save?.cancel()
        undo?.cancel()
      }

      result = await api.trashDocument(documentPath)
      if (result.kind === 'refused') {
        reveal.flash(
          result.reason === 'daily'
            ? 'Daily Documents cannot be moved to Trash.'
            : 'That Document is no longer on disk.'
        )
        return false
      }

      // The file is safely reversible in the OS Trash. Drop every reference to
      // it before any surface redraws: recents, the back stack and, when it was
      // open, the editor's controller and current Document.
      backStack.remove(documentPath)
      prefs = {
        ...prefs,
        recentDocuments: prefs.recentDocuments.filter((path) => path !== documentPath)
      }
      persistPrefs()

      if (active) {
        save = null
        undo = null
        current = {
          documentPath: null,
          title: '',
          titleProperty: null,
          isDaily: false,
          draft: false
        }
      }
    } catch (error) {
      reveal.flash(`Could not move that Document to Trash — ${reasonOf(error)}`)
      return false
    } finally {
      switching = false
    }

    if (result === null || result.kind !== 'trashed') return false

    if (active) {
      // Stream is the calm home after the open Document leaves: Today at the
      // top, the editor ready, and no dead breadcrumb into a missing file.
      await openToday()
    } else {
      await refreshDocuments()
      await publishTasks()
      syncChrome()
    }

    reveal.flash(`Moved "${result.title}" to Trash`)
    return true
  }

  async function back(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (agendaOpen) {
      await closeAgenda()
      return
    }

    // The flush is part of the switch: setting the flag afterwards would let
    // another navigation start while this one is mid-flight and pop twice.
    switching = true
    try {
      if (draftCommitInFlight !== null) {
        const committed = await draftCommitInFlight
        if (!committed) return
      }

      // Typed body text must never be lost on Esc/⌘[: commit the draft first.
      // An untouched draft (or one the Title's Esc already reverted) has no
      // content and is simply abandoned.
      if (current.draft && draftHasContent()) {
        if (!(await commitDraft(title.value()))) return
      }

      if (!current.draft && !(await flushCurrent())) return

      const entry = backStack.pop()
      options.onBackAvailability(backStack.canGoBack())
      if (entry === undefined) return

      if (entry.agenda === true) {
        agendaReturn.reentered()
        agendaOpen = true
        const agenda = await loadAgenda()
        await refreshDocuments()
        syncChrome()
        options.onAgenda(agenda)
        return
      }

      await restoreDocumentEntry(entry)
    } finally {
      switching = false
    }
  }

  function toggleSidebar(): void {
    sidebar.toggle()
  }

  function setSidebarCollapsed(collapsed: boolean): void {
    prefs = { ...prefs, sidebarCollapsed: collapsed }
    persistPrefs()
  }

  /** The Focus rail's hidden/shown choice is a UI preference, never a file. */
  function setFocusRailCollapsed(collapsed: boolean): void {
    prefs = { ...prefs, focusRailCollapsed: collapsed }
    persistPrefs()
  }

  function toggleFocusRail(): boolean {
    const collapsed = !prefs.focusRailCollapsed
    setFocusRailCollapsed(collapsed)
    return collapsed
  }

  async function initial(bootstrap: BootstrapState): Promise<void> {
    const name = fileName(bootstrap.documentPath)
    workspaceDir = bootstrap.documentPath.slice(0, bootstrap.documentPath.length - name.length)
    const split = splitDocumentTitle(bootstrap.text)
    current = currentDocumentFrom(bootstrap.documentPath, split.title)
    createController(bootstrap.documentPath, bootstrap.stamp)
    recordRecent(bootstrap.documentPath)
    syncChrome()
    // The editor is ready now; the sidebar fills in when the Index answers.
    void refreshDocuments()
  }

  return {
    initial,
    navigate,
    openItem,
    openResult,
    openToday,
    openAgenda,
    closeAgenda,
    jumpToAgenda,
    jumpToTask,
    toggleAgendaState,
    toggleFocusTask,
    rescheduleAgendaRow,
    closeDoneTask,
    closeAllDoneTasks,
    isAgendaOpen: () => agendaOpen,
    createAndOpen,
    refile,
    captureToToday,
    createDraft,
    commitTitle,
    trash,
    followLink,
    openBacklink,
    back,
    canGoBack: () => backStack.canGoBack(),
    toggleSidebar,
    setSidebarCollapsed,
    toggleFocusRail,
    setFocusRailCollapsed,
    focusRailCollapsed: () => prefs.focusRailCollapsed,
    documents: () => documents,
    recentDocuments: () => prefs.recentDocuments,
    currentDocumentPath: () => current.documentPath,
    currentTitle: () => current.title,
    currentIsDaily: () => current.isDaily,
    todayDocumentPath,
    taskBoard: () => loadAgenda(),
    refreshTaskSurfaces: () => publishTasks(),
    refreshWorkspace: () => refreshDocuments(),
    persist: () => flushCurrent(),
    currentIsDirty: () => save?.isDirty() === true,
    noteEdit: () => {
      if (applyingReload || switching) return
      save?.touch()
      undo?.touch()
      // The first body keystroke in a draft turns it into a real Document
      // without a Title commit ever firing (the Title blurred while empty).
      if (current.draft && editor.text() !== '' && !title.isEditing()) {
        startDraftCommit()
      }
    },
    reloadFromDisk: async () => {
      await save?.reloadFromDisk()
    },
    saveAsCopy: async () => {
      await save?.saveAsCopy()
    },
    checkExternal: async () => {
      await save?.checkExternal()
    },
    flush: () => {
      save?.flush()
      undo?.flush()
    },
    flushSync: () => {
      save?.flushSync()
      undo?.flush()
    }
  }
}
