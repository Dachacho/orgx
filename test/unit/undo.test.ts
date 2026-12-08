// @vitest-environment happy-dom
/// <reference lib="dom" />

import { canUndoSelection, history, undo, undoDepth } from '@codemirror/commands'
import { EditorState, type Transaction } from '@codemirror/state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOutlineEditor, type OutlineEditor } from '../../src/renderer/src/editor'
import { restoreState, snapshotState } from '../../src/renderer/src/undo-snapshot'

function stateWithChange(): EditorState {
  const initial = EditorState.create({ doc: 'hello', extensions: [history()] })
  return initial.update({
    changes: { from: 5, insert: ' world' },
    userEvent: 'input.type'
  }).state
}

/**
 * A session whose history also stores a selection step. Mapping an edit through
 * a reload leaves that selection event behind even when the edit itself maps
 * away, so this is the history a stale `replaceDoc` reset fails to clear.
 */
function stateWithSelection(): EditorState {
  return stateWithChange().update({
    selection: { anchor: 3 },
    userEvent: 'select'
  }).state
}

/** The live editor's history, rebuilt as a state so it can be inspected. */
function restoredEditor(editor: OutlineEditor): EditorState {
  const snapshot = editor.snapshot()
  const restored = restoreState(snapshot, snapshot.doc, [history()])
  if (restored === null) throw new Error('expected the editor snapshot to restore')
  return restored
}

/** Whether the live editor still has an edit or a selection to undo. */
function historyIsEmpty(editor: OutlineEditor): boolean {
  const restored = restoredEditor(editor)
  return undoDepth(restored) === 0 && !canUndoSelection(restored)
}

let editor: OutlineEditor | null = null

afterEach(() => {
  editor?.destroy()
  editor = null
  document.body.replaceChildren()
})

function mount(options: {
  doc: string
  history?: unknown
  onDocChange?: (text: string) => void
}): OutlineEditor {
  const parent = document.createElement('div')
  document.body.append(parent)

  editor = createOutlineEditor({
    parent,
    doc: options.doc,
    history: options.history,
    onDocChange: options.onDocChange ?? (() => {}),
    loadTargets: async () => [],
    onFollowLink: () => {}
  })
  return editor
}

describe('undo snapshots', () => {
  it('restores history so a relaunched buffer can still undo', () => {
    const state = stateWithChange()
    const snapshot = snapshotState(state)

    const restored = restoreState(snapshot, 'hello world', [history()])
    if (restored === null) throw new Error('expected a restored state')

    const dispatched: Transaction[] = []
    undo({
      state: restored,
      dispatch: (transaction: Transaction) => {
        dispatched.push(transaction)
      }
    })

    const [undone] = dispatched
    if (undone === undefined) throw new Error('undo did not dispatch')
    expect(undone.state.doc.toString()).toBe('hello')
  })

  it('refuses a snapshot whose buffer no longer matches the file', () => {
    const snapshot = snapshotState(stateWithChange())

    expect(restoreState(snapshot, 'someone else wrote this', [history()])).toBeNull()
  })

  it('treats a malformed snapshot as no history instead of failing startup', () => {
    expect(restoreState({ doc: 'hello', history: 'nonsense' }, 'hello', [history()])).toBeNull()
    expect(restoreState('not an object', 'hello', [history()])).toBeNull()
  })
})

describe('editor reload resets undo history', () => {
  it('clears history when the reloaded bytes match the buffer', () => {
    // An external Title-only change reloads the same body. It must still be a
    // fresh start, not an edit that leaves the old history in place.
    const editor = mount({
      doc: 'hello world',
      history: snapshotState(stateWithSelection())
    })
    expect(historyIsEmpty(editor)).toBe(false)

    editor.resetDoc('hello world')

    expect(editor.text()).toBe('hello world')
    expect(historyIsEmpty(editor)).toBe(true)
  })

  it('clears history when the reloaded bytes differ', () => {
    const editor = mount({
      doc: 'hello world',
      history: snapshotState(stateWithChange())
    })
    expect(historyIsEmpty(editor)).toBe(false)

    editor.resetDoc('hello there')

    expect(editor.text()).toBe('hello there')
    expect(historyIsEmpty(editor)).toBe(true)
  })

  it('does not report a reload as a document edit', () => {
    const onDocChange = vi.fn()
    const editor = mount({
      doc: 'hello world',
      history: snapshotState(stateWithChange()),
      onDocChange
    })

    editor.resetDoc('hello there')

    expect(onDocChange).not.toHaveBeenCalled()
  })

  it('keeps history for an in-app Agenda replacement', () => {
    const editor = mount({
      doc: 'hello world',
      history: snapshotState(stateWithChange())
    })

    editor.replaceDoc('hello there')

    expect(editor.text()).toBe('hello there')
    expect(historyIsEmpty(editor)).toBe(false)
  })
})

describe('the Back shortcut in the editor', () => {
  it('never dedents the line or mutates the buffer', () => {
    const editor = mount({ doc: '  hello' })
    editor.goTo({ caret: 4 })

    const content = document.querySelector<HTMLElement>('.cm-content')
    if (content === null) throw new Error('expected CodeMirror to mount')

    // happy-dom is not macOS, so CodeMirror reads `Mod` as Ctrl here. The
    // window handler still owns Back; the editor must not touch the buffer.
    const event = new KeyboardEvent('keydown', {
      key: '[',
      code: 'BracketLeft',
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    })

    // The window handler is the only thing allowed to act on this chord.
    const back = vi.fn()
    window.addEventListener('keydown', back)
    try {
      content.dispatchEvent(event)
    } finally {
      window.removeEventListener('keydown', back)
    }

    expect(editor.text()).toBe('  hello')
    expect(event.defaultPrevented).toBe(true)
    expect(back).toHaveBeenCalledOnce()
  })
})
