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
  composeDocumentText,
  fileName,
  formatCalendarDay,
  isDailyFilename,
  needsTitleProperty,
  splitDocumentTitle,
  titleFromFilename
} from '../../shared/filename'
import { createLinkResolver, type LinkTarget } from '../../shared/links'
import { createBackStack, type BackEntry } from './back-stack'
import type { BacklinksPanel } from './backlinks'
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
  backlinks: BacklinksPanel
  initialPrefs: UiPrefs
  onBackAvailability: (canGoBack: boolean) => void
}

export interface Navigator {
  /** Adopt the Document the editor was created with. */
  initial(bootstrap: BootstrapState): Promise<void>
  navigate: (documentPath: string, position?: EditorPosition) => Promise<void>
  openItem: (item: SwitcherRecord) => Promise<void>
  openResult: (result: SearchRecord) => Promise<void>
  openToday: () => Promise<void>
  /** A switcher/search create offer: `<title>.md`, then open it. */
  createAndOpen: (title: string) => Promise<void>
  /** `⌘⇧N`: an untitled draft with the Title focused. */
  createDraft: () => Promise<void>
  /** Commit the Inline Title: rename, or create a draft's file. */
  commitTitle: (title: string) => Promise<TitleCommitResult>
  /** Follow a `[[...]]` Link, creating a missing Document when asked. */
  followLink: (target: LinkTarget) => Promise<void>
  /** Jump to the Document and line a Backlink came from. */
  openBacklink: (backlink: BacklinkRecord) => Promise<void>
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
  /** Explicit `title::` line stored in the file when Title differs from filename. */
  titleProperty: string | null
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
  const { api, editor, reveal, banner, title, sidebar, backlinks } = options
  const backStack = createBackStack()

  let prefs: UiPrefs = {
    sidebarCollapsed: options.initialPrefs.sidebarCollapsed,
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
  let backlinkTimer: ReturnType<typeof setTimeout> | null = null
  let backlinkRequest = 0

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
        applyingReload = true
        editor.replaceDoc(split.body)
        applyingReload = false
        syncChrome()
      },
      onSavedCopy: (savedPath) => {
        void adoptSavedCopy(savedPath)
      }
    })

    undo = createUndoPersistence(api, documentPath, editor.snapshot)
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
      subtitle: current.isDaily ? dailySubtitle(current.title) : null
    })
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
    options.onBackAvailability(backStack.canGoBack())

    editor.refreshLinks()
    if (backlinkTimer !== null) {
      clearTimeout(backlinkTimer)
      backlinkTimer = null
    }
    void refreshBacklinks()
  }

  async function refreshDocuments(): Promise<void> {
    try {
      documents = await api.listDocuments()
    } catch {
      return
    }
    sidebar.render(documents, current.documentPath, prefs.recentDocuments)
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
    const split = splitDocumentTitle(snapshot.text)
    editor.load(split.body, history ?? null, position)
    current = currentDocumentFrom(snapshot.documentPath, split.title)
    createController(snapshot.documentPath, stampOf(snapshot))
  }

  async function adoptSavedCopy(savedPath: string): Promise<void> {
    current = currentDocumentFrom(savedPath, current.titleProperty)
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

  async function navigate(documentPath: string, position?: EditorPosition): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (current.draft) {
      // Moving away from a draft commits it as an Untitled Document first.
      const committed = await commitDraft('')
      if (!committed) return
    }

    if (current.documentPath === documentPath) {
      if (position !== undefined) {
        const previous = captureForCurrent()
        if (previous !== null) backStack.push(previous)
        editor.goTo(position)
        options.onBackAvailability(backStack.canGoBack())
      }
      editor.focus()
      return
    }

    switching = true
    try {
      if (!(await flushCurrent())) return

      const snapshot = await api.readDocument(documentPath)
      if (!snapshot.exists && !isTodayPath(documentPath)) {
        reveal.flash('That Document is no longer on disk.')
        return
      }

      const history = await loadHistory(documentPath)
      const previous = captureForCurrent()
      if (previous !== null) backStack.push(previous)

      adoptDocument(snapshot, history, position)
      recordRecent(documentPath)
      await refreshDocuments()
      syncChrome()
      editor.focus()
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

  async function followLink(target: LinkTarget): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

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
        await navigate(record.documentPath, { offset: record.offset, line: record.line })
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
    const day = formatCalendarDay(new Date())
    if (!current.draft && current.isDaily && current.title === day) {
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

  async function back(): Promise<void> {
    if (switching) return
    await title.settle()
    if (switching) return

    if (!current.draft && !(await flushCurrent())) return

    const entry = backStack.pop()
    options.onBackAvailability(backStack.canGoBack())
    if (entry === undefined) return

    switching = true
    try {
      const snapshot = await api.readDocument(entry.documentPath)
      if (!snapshot.exists && !isTodayPath(entry.documentPath)) {
        reveal.flash('That Document is no longer on disk.')
        return
      }

      const history = await loadHistory(entry.documentPath)
      adoptDocument(snapshot, history, { caret: entry.caret, scrollTop: entry.scrollTop })
      recordRecent(entry.documentPath)
      await refreshDocuments()
      syncChrome()
      editor.focus()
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
    createAndOpen,
    createDraft,
    commitTitle,
    followLink,
    openBacklink,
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
