/**
 * Navigation owns the open Document: switching, the back stack, the Inline
 * Title's rename path, New Document, and the light UI prefs.
 *
 * Everything that changes which bytes are on screen goes through one place,
 * so a pending save is flushed before the buffer changes and the undo snapshot
 * follows the Document, never a stale path.
 */

import type {
  BootstrapState,
  DocumentSnapshot,
  DocumentStamp,
  DocumentSummary,
  OrgxApi,
  SearchRecord,
  SwitcherRecord,
  UiPrefs
} from '../../shared/api'
import {
  buildAgenda,
  toggleTaskDone,
  type AgendaRow,
  type AgendaSection,
  type AgendaSourceNode
} from '../../shared/agenda'
import {
  fileName,
  formatCalendarDay,
  isDailyFilename,
  titleFromFilename
} from '../../shared/filename'
import { AGENDA_ENTRY, createBackStack, type BackEntry } from './back-stack'
import type { SaveBanner } from './banner'
import type { EditorPosition, OutlineEditor } from './editor'
import type { RevealLine } from './reveal'
import { createSaveController, reasonOf, type SaveController } from './save-controller'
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
  initialPrefs: UiPrefs
  onBackAvailability: (canGoBack: boolean) => void
  /** The Agenda opened with these sections, or closed with null. */
  onAgenda: (sections: readonly AgendaSection[] | null) => void
}

export interface Navigator {
  /** Adopt the Document the editor was created with. */
  initial(bootstrap: BootstrapState): Promise<void>
  navigate: (documentPath: string, position?: EditorPosition) => Promise<void>
  openItem: (item: SwitcherRecord) => Promise<void>
  openResult: (result: SearchRecord) => Promise<void>
  openToday: () => Promise<void>
  /** Open the Agenda, flushing the current buffer first. */
  openAgenda: () => Promise<void>
  /** Leave the Agenda and restore whatever was open before it. */
  closeAgenda: () => Promise<void>
  /** Jump from the Agenda to its Node, pushing the Agenda back. */
  jumpToAgenda: (row: AgendaRow) => Promise<void>
  /** Mark an Agenda Task DONE through the atomic save path. */
  toggleAgendaState: (row: AgendaRow) => Promise<void>
  isAgendaOpen: () => boolean
  /** A switcher/search create offer: `<title>.md`, then open it. */
  createAndOpen: (title: string) => Promise<void>
  /** `⌘⇧N`: an untitled draft with the Title focused. */
  createDraft: () => Promise<void>
  /** Commit the Inline Title: rename, or create a draft's file. */
  commitTitle: (title: string) => Promise<TitleCommitResult>
  back: () => Promise<void>
  canGoBack: () => boolean
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  documents: () => readonly DocumentSummary[]
  recentDocuments: () => readonly string[]
  currentDocumentPath: () => string | null
  currentTitle: () => string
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
  isDaily: boolean
  draft: boolean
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
  const { api, editor, reveal, banner, title, sidebar } = options
  const backStack = createBackStack()

  let prefs: UiPrefs = {
    sidebarCollapsed: options.initialPrefs.sidebarCollapsed,
    recentDocuments: [...options.initialPrefs.recentDocuments]
  }
  let current: CurrentDocument = {
    documentPath: null,
    title: '',
    isDaily: false,
    draft: false
  }
  let documents: DocumentSummary[] = []
  let workspaceDir = ''
  let save: SaveController | null = null
  let undo: UndoPersistence | null = null
  let applyingReload = false
  let switching = false
  let agendaOpen = false

  /** Today's Daily Document may not exist on disk until its first write. */
  function isTodayPath(documentPath: string): boolean {
    const name = fileName(documentPath)
    return isDailyFilename(name) && titleFromFilename(name) === formatCalendarDay(new Date())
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

  function currentDocumentFromPath(documentPath: string): CurrentDocument {
    const name = fileName(documentPath)
    return {
      documentPath,
      title: titleFromFilename(name),
      isDaily: isDailyFilename(name),
      draft: false
    }
  }

  function createController(documentPath: string, stamp: DocumentStamp): void {
    save?.cancel()
    save = createSaveController({
      api,
      documentPath,
      initialStamp: stamp,
      getText: editor.text,
      onState: (state) => reveal.setSaveState(state),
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
        void adoptSavedCopy(savedPath)
      }
    })

    undo = createUndoPersistence(api, documentPath, editor.snapshot)
  }

  function syncChrome(): void {
    title.show({
      title: current.title,
      isDaily: current.isDaily,
      subtitle: current.isDaily ? dailySubtitle(current.title) : null
    })
    sidebar.setAgendaActive(agendaOpen)
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
    options.onBackAvailability(backStack.canGoBack())
  }

  async function refreshDocuments(): Promise<void> {
    try {
      documents = await api.listDocuments()
    } catch {
      return
    }
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
  }

  /** Map the Index's switcher rows to the plain records the Agenda consumes. */
  function agendaSources(items: readonly SwitcherRecord[]): AgendaSourceNode[] {
    return items
      .filter((item) => item.kind === 'node')
      .map((item) => ({
        documentPath: item.documentPath,
        documentTitle: titleFromFilename(fileName(item.documentPath)),
        title: item.title,
        headingPath: item.headingPath,
        state: item.state,
        deadline: item.deadline,
        line: item.line,
        offset: item.offset
      }))
  }

  async function loadAgendaSections(): Promise<readonly AgendaSection[]> {
    try {
      return buildAgenda(agendaSources(await api.switcherItems())).sections
    } catch {
      reveal.flash('Could not read the Workspace.')
      return []
    }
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
    backStack.pop()
    syncChrome()
  }

  async function flushCurrent(): Promise<boolean> {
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
    editor.load(snapshot.text, history ?? null, position)
    current = currentDocumentFromPath(snapshot.documentPath)
    createController(snapshot.documentPath, stampOf(snapshot))
  }

  async function adoptSavedCopy(savedPath: string): Promise<void> {
    current = currentDocumentFromPath(savedPath)
    undo = createUndoPersistence(api, savedPath, editor.snapshot)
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
   * The shared navigation body. `pushCurrent` is false only when the caller
   * already pushed a view (the Agenda) in place of the Document it leaves.
   */
  async function navigateTo(
    documentPath: string,
    position: EditorPosition | undefined,
    pushCurrent: boolean
  ): Promise<void> {
    await title.settle()

    if (current.draft) {
      // Moving away from a draft commits it as an Untitled Document first.
      const committed = await commitDraft('')
      if (!committed) return
    }

    if (current.documentPath === documentPath) {
      if (position !== undefined) {
        if (pushCurrent) {
          const previous = captureForCurrent()
          if (previous !== null) backStack.push(previous)
        }
        editor.goTo(position)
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

  async function navigate(documentPath: string, position?: EditorPosition): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    leaveAgendaView()
    switching = true
    try {
      await navigateTo(documentPath, position, true)
    } finally {
      switching = false
    }
  }

  async function openAgenda(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (current.draft) {
      const committed = await commitDraft('')
      if (!committed) return
    }

    if (!(await flushCurrent())) return

    if (agendaOpen) {
      options.onAgenda(await loadAgendaSections())
      return
    }

    switching = true
    try {
      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)

      agendaOpen = true
      await refreshDocuments()
      const sections = await loadAgendaSections()
      options.onAgenda(sections)
      syncChrome()
    } finally {
      switching = false
    }
  }

  async function closeAgenda(): Promise<void> {
    if (switching || !agendaOpen) return
    await title.settle()
    if (switching) return

    switching = true
    try {
      agendaOpen = false
      options.onAgenda(null)

      const entry = backStack.pop()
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

      await navigateTo(row.documentPath, { offset: row.offset, line: row.line }, false)
    } finally {
      switching = false
    }
  }

  async function toggleAgendaState(row: AgendaRow): Promise<void> {
    if (row.state !== 'TODO' || switching) return

    switching = true
    try {
      if (!(await flushCurrent())) return

      const snapshot = await api.readDocument(row.documentPath)
      const text = toggleTaskDone(snapshot.text, row.offset)
      if (text === null) {
        reveal.flash('That Task is no longer in the file.')
        options.onAgenda(await loadAgendaSections())
        return
      }

      const result = await api.write(row.documentPath, text, stampOf(snapshot))
      if (result.kind === 'conflict') {
        reveal.flash('That Document changed on disk. Reopen the Agenda.')
        options.onAgenda(await loadAgendaSections())
        return
      }

      // The Agenda and the editor must share one stamp after an in-place write;
      // otherwise returning to the Document would look like an external edit.
      if (current.documentPath === result.documentPath) {
        applyingReload = true
        editor.replaceDoc(result.text)
        applyingReload = false
        save?.adoptDisk(stampOf(result))
      }

      await refreshDocuments()
      options.onAgenda(await loadAgendaSections())
    } catch (error) {
      reveal.flash(`Could not mark that Task DONE — ${reasonOf(error)}`)
    } finally {
      switching = false
    }
  }

  async function openItem(item: SwitcherRecord): Promise<void> {
    await navigate(
      item.documentPath,
      item.kind === 'node' ? { offset: item.offset, line: item.line } : undefined
    )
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

  async function openToday(): Promise<void> {
    const day = formatCalendarDay(new Date())
    leaveAgendaView()
    if (!current.draft && current.isDaily && current.title === day) {
      syncChrome()
      editor.focus()
      return
    }

    await refreshDocuments()
    const existing = documents.find((document) => document.isDaily && document.title === day)

    if (existing !== undefined) {
      await navigate(existing.documentPath)
      return
    }

    if (workspaceDir !== '') {
      await navigate(`${workspaceDir}${day}.md`)
      return
    }

    await createAndOpen(day)
  }

  async function createDraft(): Promise<void> {
    if (switching) return
    await title.settle()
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
      current = { documentPath: null, title: '', isDaily: false, draft: true }

      title.beginDraft()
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
    if (current.draft) return (await commitDraft(titleText)) ? 'ok' : 'refused'
    if (current.documentPath === null) return 'refused'
    if (current.isDaily) {
      reveal.flash('Daily Document titles are their dates.')
      return 'refused'
    }

    if (!(await flushCurrent())) return 'refused'

    const oldPath = current.documentPath
    const result = await api.renameDocument(oldPath, titleText)

    if (result.kind === 'refused') {
      const message = refusalMessage(result.reason)
      title.setError(message)
      reveal.flash(message)
      return 'refused'
    }

    const historySnapshot = editor.snapshot()
    save?.cancel()

    current = currentDocumentFromPath(result.documentPath)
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

  async function back(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (agendaOpen) {
      await closeAgenda()
      return
    }

    if (!current.draft && !(await flushCurrent())) return

    const entry = backStack.pop()
    options.onBackAvailability(backStack.canGoBack())
    if (entry === undefined) return

    switching = true
    try {
      if (entry.agenda === true) {
        agendaOpen = true
        const sections = await loadAgendaSections()
        await refreshDocuments()
        syncChrome()
        options.onAgenda(sections)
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

  async function initial(bootstrap: BootstrapState): Promise<void> {
    const name = fileName(bootstrap.documentPath)
    workspaceDir = bootstrap.documentPath.slice(0, bootstrap.documentPath.length - name.length)
    current = currentDocumentFromPath(bootstrap.documentPath)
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
    toggleAgendaState,
    isAgendaOpen: () => agendaOpen,
    createAndOpen,
    createDraft,
    commitTitle,
    back,
    canGoBack: () => backStack.canGoBack(),
    toggleSidebar,
    setSidebarCollapsed,
    documents: () => documents,
    recentDocuments: () => prefs.recentDocuments,
    currentDocumentPath: () => current.documentPath,
    currentTitle: () => current.title,
    noteEdit: () => {
      if (applyingReload) return
      save?.touch()
      undo?.touch()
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
