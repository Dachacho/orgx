import { history, undo } from '@codemirror/commands'
import { EditorState, type Transaction } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { restoreState, snapshotState } from '../../src/renderer/src/undo-snapshot'

function stateWithChange(): EditorState {
  const initial = EditorState.create({ doc: 'hello', extensions: [history()] })
  return initial.update({
    changes: { from: 5, insert: ' world' },
    userEvent: 'input.type'
  }).state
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
