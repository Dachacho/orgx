import { describe, expect, it } from 'vitest'
import {
  AGENDA_ENTRY,
  createBackStack,
  type BackEntry
} from '../../src/renderer/src/back-stack'
import {
  createAgendaReturnTracker,
  resolveLiveHeadingOffset
} from '../../src/renderer/src/navigation'

function entry(path: string, scrollTop = 0, caret = 0): BackEntry {
  return { documentPath: path, scrollTop, caret }
}

describe('createBackStack', () => {
  it('starts empty', () => {
    const stack = createBackStack()
    expect(stack.canGoBack()).toBe(false)
    expect(stack.size()).toBe(0)
    expect(stack.peek()).toBeUndefined()
    expect(stack.pop()).toBeUndefined()
  })

  it('pushes, peeks and pops in last-in first-out order', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/a.md', 10, 4))
    stack.push(entry('/ws/b.md', 20, 8))

    expect(stack.canGoBack()).toBe(true)
    expect(stack.size()).toBe(2)
    expect(stack.peek()).toEqual(entry('/ws/b.md', 20, 8))
    expect(stack.pop()).toEqual(entry('/ws/b.md', 20, 8))
    expect(stack.peek()).toEqual(entry('/ws/a.md', 10, 4))
    expect(stack.pop()).toEqual(entry('/ws/a.md', 10, 4))
    expect(stack.canGoBack()).toBe(false)
  })

  it('ignores a redundant consecutive push', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/a.md', 10, 4))
    stack.push(entry('/ws/a.md', 10, 4))
    expect(stack.size()).toBe(1)
  })

  it('accepts the same Document at a different position', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/a.md', 10, 4))
    stack.push(entry('/ws/a.md', 50, 12))
    expect(stack.size()).toBe(2)
  })

  it('caps its depth, dropping the oldest entry', () => {
    const stack = createBackStack(2)
    stack.push(entry('/ws/a.md'))
    stack.push(entry('/ws/b.md'))
    stack.push(entry('/ws/c.md'))
    expect(stack.size()).toBe(2)
    expect(stack.peek()).toEqual(entry('/ws/c.md'))
    expect(stack.pop()).toEqual(entry('/ws/c.md'))
    expect(stack.pop()).toEqual(entry('/ws/b.md'))
  })

  it('remaps Document paths after a rename', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/old.md', 1, 2))
    stack.push(entry('/ws/other.md', 3, 4))
    stack.remap('/ws/old.md', '/ws/new.md')

    expect(stack.pop()).toEqual(entry('/ws/other.md', 3, 4))
    expect(stack.pop()).toEqual(entry('/ws/new.md', 1, 2))
  })

  it('drops every entry for a Document moved to the Trash', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/alpha.md', 1, 2))
    stack.push(entry('/ws/beta.md', 3, 4))
    stack.push(entry('/ws/alpha.md', 5, 6))

    stack.remove('/ws/alpha.md')

    expect(stack.size()).toBe(1)
    expect(stack.pop()).toEqual(entry('/ws/beta.md', 3, 4))
  })

  it('clears every entry', () => {
    const stack = createBackStack()
    stack.push(entry('/ws/a.md'))
    stack.clear()
    expect(stack.canGoBack()).toBe(false)
  })

  it('keeps the Agenda entry distinct from a Document with the same fields', () => {
    const stack = createBackStack()
    const emptyDocument = entry('', 0, 0)
    stack.push(emptyDocument)
    stack.push(AGENDA_ENTRY)
    expect(stack.size()).toBe(2)

    expect(stack.pop()).toEqual(AGENDA_ENTRY)
    expect(stack.pop()).toEqual(emptyDocument)
  })

  it('drops a redundant Agenda push but keeps Agenda and Document apart', () => {
    const stack = createBackStack()
    stack.push(AGENDA_ENTRY)
    stack.push(AGENDA_ENTRY)
    expect(stack.size()).toBe(1)

    stack.push(entry('/ws/a.md'))
    expect(stack.size()).toBe(2)
  })
})

describe('Agenda return bookkeeping', () => {
  it('keeps the Document beneath an Agenda re-entered through Back', () => {
    // A -> Agenda [A] -> jump B [A, AGENDA] -> Back to Agenda [A] -> leave to C.
    const stack = createBackStack()
    const returns = createAgendaReturnTracker()

    stack.push(entry('/ws/a.md'))
    returns.opened(true)

    stack.push(AGENDA_ENTRY)
    expect(stack.pop()).toEqual(AGENDA_ENTRY)
    returns.reentered()

    // Clicking a Document from this Agenda must not pop the unrelated A entry.
    expect(returns.leave(() => stack.pop())).toBe(false)
    expect(stack.size()).toBe(1)
    expect(stack.peek()).toEqual(entry('/ws/a.md'))
  })

  it('pops the return entry the current Agenda opening pushed', () => {
    const stack = createBackStack()
    const returns = createAgendaReturnTracker()

    stack.push(entry('/ws/a.md'))
    returns.opened(true)

    expect(returns.leave(() => stack.pop())).toBe(true)
    expect(stack.size()).toBe(0)
  })

  it('pops nothing when the opening had no Document to return to', () => {
    const stack = createBackStack()
    const returns = createAgendaReturnTracker()

    returns.opened(false)

    expect(returns.leave(() => stack.pop())).toBe(false)
    expect(stack.size()).toBe(0)
  })

  it('forgets the return entry once the Agenda closes through Back', () => {
    const stack = createBackStack()
    const returns = createAgendaReturnTracker()

    stack.push(entry('/ws/a.md'))
    returns.opened(true)
    const closed = stack.pop()
    expect(closed).toEqual(entry('/ws/a.md'))
    returns.closed()

    expect(returns.leave(() => stack.pop())).toBe(false)
    expect(stack.size()).toBe(0)
  })
})

describe('resolveLiveHeadingOffset', () => {
  it('finds a heading path in live text', () => {
    const text = 'intro\n\n# Alpha\n\nbody\n\n## Beta\n\nmore\n'
    const offset = resolveLiveHeadingOffset(text, { headingPath: 'Alpha › Beta' })

    expect(offset).not.toBeNull()
    expect(text.slice(offset!)).toBe('## Beta\n\nmore\n')
  })

  it('lands on the shifted heading after edits above it', () => {
    const original = '# Alpha\n\nbody\n\n## Beta\n\nmore\n'
    const stale = resolveLiveHeadingOffset(original, { headingPath: 'Alpha › Beta' })
    expect(stale).not.toBeNull()

    const prefix = 'one extra line\nanother\n\n'
    const live = prefix + original
    const fresh = resolveLiveHeadingOffset(live, { headingPath: 'Alpha › Beta' })

    // The Index offset is now short by the inserted lines; the path resolves
    // to where the heading actually is.
    expect(fresh).toBe(stale! + prefix.length)
  })

  it('returns null when the heading no longer exists', () => {
    expect(resolveLiveHeadingOffset('# Alpha\n', { headingPath: 'Alpha › Gone' })).toBeNull()
    expect(resolveLiveHeadingOffset('# Alpha\n', { headingPath: '' })).toBeNull()
  })

  it('uses the recorded line to choose between duplicate paths', () => {
    const text = '# Repeat\n\none\n\n# Repeat\n\ntwo\n'
    const first = resolveLiveHeadingOffset(text, { headingPath: 'Repeat', line: 0 })
    const second = resolveLiveHeadingOffset(text, { headingPath: 'Repeat', line: 6 })

    expect(first).toBe(0)
    expect(second).toBe(text.indexOf('# Repeat', 1))
  })
})
