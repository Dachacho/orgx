import { describe, expect, it } from 'vitest'
import {
  AGENDA_ENTRY,
  createBackStack,
  type BackEntry
} from '../../src/renderer/src/back-stack'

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
