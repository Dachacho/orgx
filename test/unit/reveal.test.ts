// @vitest-environment happy-dom
/// <reference lib="dom" />

import { afterEach, describe, expect, it } from 'vitest'
import {
  RevealLine,
  revealZoneOf,
  type RevealContexts
} from '../../src/renderer/src/reveal'

const contexts: RevealContexts = {
  outline: [
    { id: 'fold', keys: ['Alt', '←'], label: 'Fold' },
    { id: 'unfold', keys: ['Alt', '→'], label: 'Unfold' }
  ],
  overlay: [{ id: 'close', keys: ['Esc'], label: 'Close' }],
  capture: [],
  agenda: [],
  'agenda-done': []
}

let line: RevealLine | null = null

afterEach(() => {
  line?.destroy()
  line = null
  document.body.replaceChildren()
})

function mount(): { element: HTMLElement; outline: HTMLElement; overlay: HTMLElement } {
  const element = document.createElement('div')
  const outline = document.createElement('div')
  outline.setAttribute('data-reveal-zone', 'outline')
  const overlay = document.createElement('button')
  overlay.setAttribute('data-reveal-zone', 'overlay')
  document.body.append(element, outline, overlay)

  line = new RevealLine(element, contexts, 'outline')
  line.start()
  return { element, outline, overlay }
}

function focusIn(element: Element): void {
  element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
}

describe('RevealLine', () => {
  it('shows every command for the fallback context with its keys', () => {
    const { element } = mount()

    expect(element.dataset.revealContext).toBe('outline')
    expect([...element.querySelectorAll('[data-command]')].map((node) => node.getAttribute('data-command'))).toEqual([
      'fold',
      'unfold'
    ])
    expect([...element.querySelectorAll('kbd')].map((node) => node.textContent)).toEqual([
      'Alt',
      '←',
      'Alt',
      '→'
    ])
    expect(element.textContent).toContain('Fold')
    expect(element.textContent).toContain('Unfold')
  })

  it('switches context when focus moves to another zone and back', () => {
    const { element, outline, overlay } = mount()

    focusIn(overlay)
    expect(element.dataset.revealContext).toBe('overlay')
    expect(element.textContent).toContain('Close')
    expect(element.textContent).not.toContain('Fold')

    focusIn(outline)
    expect(element.dataset.revealContext).toBe('outline')
    expect(element.textContent).toContain('Fold')
  })

  it('keeps the current line when focus leaves every known zone', () => {
    const { element } = mount()
    const unknown = document.createElement('input')
    document.body.append(unknown)

    focusIn(unknown)
    expect(element.dataset.revealContext).toBe('outline')
  })

  it('ignores a context nothing has registered', () => {
    const { element } = mount()
    line?.show('nothing')

    expect(element.dataset.revealContext).toBe('outline')
  })

  it('finds the zone on an ancestor, not just the focused node', () => {
    const { overlay } = mount()
    const nested = document.createElement('span')
    overlay.append(nested)

    expect(revealZoneOf(nested)).toBe('overlay')
    expect(revealZoneOf(document.body)).toBeNull()
    expect(revealZoneOf(null)).toBeNull()
  })

  it('explains a no-op in one line without dropping the commands', () => {
    const { element } = mount()

    line?.flash('Already first among its siblings — nothing to nest under.')

    expect(element.textContent).toContain('Already first among its siblings')
    expect(element.querySelectorAll('[data-command]')).toHaveLength(2)
  })

  it('clears the explanation when focus moves to another context', () => {
    const { element, overlay } = mount()
    line?.flash('A one-line explanation')

    focusIn(overlay)

    expect(element.textContent).not.toContain('A one-line explanation')
    expect(element.textContent).toContain('Close')
  })

  it('keeps the explanation until the next command or context', () => {
    const { element } = mount()
    line?.flash('A one-line explanation')

    expect(element.textContent).toContain('A one-line explanation')

    line?.clear()

    expect(element.textContent).not.toContain('A one-line explanation')
    expect(element.textContent).toContain('Fold')
  })
})
