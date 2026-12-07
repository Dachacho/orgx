/**
 * The editing surface for Task State and deadlines: a badge, a deadline chip,
 * one inline date input, and the two keys that open them.
 *
 * Everything writes to the Markdown buffer through a single transaction with an
 * isolated history event, so a click and a key both undo in one step.
 */

import { isolateHistory } from '@codemirror/commands'
import {
  StateEffect,
  StateField,
  type Extension,
  type Range
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type KeyBinding,
  type ViewUpdate
} from '@codemirror/view'
import type { NodeState, OutlineHeading } from '../../shared/markdown'
import { formatDeadline, parseDeadlineInput } from './dates'
import { outlineOf } from './outline'
import { nodeIndexAt } from './structure'
import { cycleState, readNodeDeadline, setDeadline } from './tasks'

type Notice = ((message: string | null) => void) | undefined

interface DeadlineEditorState {
  /** The Node whose deadline the input belongs to. */
  headingFrom: number
  /** The raw value the input starts with. */
  initial: string
}

const openDeadline = StateEffect.define<DeadlineEditorState>()
const closeDeadline = StateEffect.define<null>()

const deadlineEditor = StateField.define<DeadlineEditorState | null>({
  create: () => null,
  update(value, transaction) {
    let next = value

    for (const effect of transaction.effects) {
      if (effect.is(openDeadline)) next = effect.value
      else if (effect.is(closeDeadline)) next = null
    }

    if (next !== null && transaction.docChanged) {
      next = { ...next, headingFrom: transaction.changes.mapPos(next.headingFrom, 1) }
    }

    return next
  }
})

function applyResult(
  view: EditorView,
  result: ReturnType<typeof cycleState>,
  userEvent: string,
  notice: Notice
): boolean {
  notice?.(null)

  if (result === null) {
    notice?.('Put the caret under a heading first.')
    return false
  }

  if (result.kind === 'noop') {
    if (result.message !== '') notice?.(result.message)
    return true
  }

  view.dispatch({
    changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
    userEvent,
    annotations: isolateHistory.of('full')
  })
  return true
}

function cycleAt(view: EditorView, headingFrom: number, notice: Notice): void {
  applyResult(view, cycleState(view.state.doc.toString(), headingFrom), 'input.state', notice)
  view.focus()
}

function currentHeading(view: EditorView): OutlineHeading | null {
  const headings = outlineOf(view.state)
  const index = nodeIndexAt(headings, view.state.selection.main.head)
  return index === -1 ? null : (headings[index] ?? null)
}

function openAt(view: EditorView, heading: OutlineHeading): void {
  const deadline = readNodeDeadline(view.state.doc.toString(), heading)
  const initial =
    deadline === null ? '' : view.state.doc.sliceString(deadline.valueFrom, deadline.textEnd)

  view.dispatch({
    effects: openDeadline.of({ headingFrom: heading.from, initial }),
    scrollIntoView: true
  })
}

function openCurrent(view: EditorView, notice: Notice): void {
  notice?.(null)
  const heading = currentHeading(view)
  if (heading === null) {
    notice?.('Put the caret under a heading first.')
    return
  }
  openAt(view, heading)
}

const INVALID_DATE =
  'That date could not be read — try 2026-12-01, dec 1, tomorrow or next friday.'

function commitDeadline(
  view: EditorView,
  state: DeadlineEditorState,
  raw: string,
  notice: Notice
): boolean {
  const text = raw.trim()

  if (text !== '') {
    const iso = parseDeadlineInput(text)
    if (iso === null) {
      notice?.(INVALID_DATE)
      return false
    }

    return applyDeadline(view, state, iso, notice)
  }

  return applyDeadline(view, state, null, notice)
}

function applyDeadline(
  view: EditorView,
  state: DeadlineEditorState,
  iso: string | null,
  notice: Notice
): boolean {
  notice?.(null)
  const result = setDeadline(view.state.doc.toString(), state.headingFrom, iso)

  if (result === null) {
    view.dispatch({ effects: closeDeadline.of(null) })
    return false
  }

  if (result.kind === 'noop') {
    if (result.message !== '') notice?.(result.message)
    view.dispatch({ effects: closeDeadline.of(null) })
    return true
  }

  view.dispatch({
    changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
    effects: closeDeadline.of(null),
    userEvent: 'input.deadline',
    annotations: isolateHistory.of('full')
  })
  return true
}

class StateBadgeWidget extends WidgetType {
  constructor(
    private readonly headingFrom: number,
    private readonly state: NodeState | null,
    private readonly notice: Notice
  ) {
    super()
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof StateBadgeWidget &&
      other.headingFrom === this.headingFrom &&
      other.state === this.state
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const badge = document.createElement('span')
    badge.className = this.state === null ? 'state-badge state-badge-empty' : 'state-badge'
    badge.dataset.state = this.state ?? 'none'
    badge.setAttribute('role', 'button')
    badge.tabIndex = -1
    badge.setAttribute(
      'aria-label',
      this.state === null ? 'Mark as TODO' : `State ${this.state}, activate to cycle`
    )

    if (this.state !== null) badge.textContent = this.state

    badge.addEventListener('mousedown', (event) => event.preventDefault())
    badge.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      cycleAt(view, this.headingFrom, this.notice)
    })

    return badge
  }
}

class DeadlineChipWidget extends WidgetType {
  constructor(
    private readonly headingFrom: number,
    private readonly value: string
  ) {
    super()
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof DeadlineChipWidget &&
      other.headingFrom === this.headingFrom &&
      other.value === this.value
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const { label, overdue, iso } = formatDeadline(this.value)

    const chip = document.createElement('span')
    chip.className = 'deadline-chip'
    chip.dataset.overdue = overdue ? 'true' : 'false'
    chip.dataset.parseable = iso === null ? 'false' : 'true'
    chip.setAttribute('role', 'button')
    chip.tabIndex = -1
    chip.setAttribute('aria-label', `Deadline ${label}, activate to edit`)
    chip.textContent = label

    chip.addEventListener('mousedown', (event) => event.preventDefault())
    chip.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      view.dispatch({
        effects: openDeadline.of({ headingFrom: this.headingFrom, initial: this.value }),
        scrollIntoView: true
      })
    })

    return chip
  }
}

class DeadlineInputWidget extends WidgetType {
  constructor(
    private readonly headingFrom: number,
    private readonly initial: string,
    private readonly notice: Notice
  ) {
    super()
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof DeadlineInputWidget &&
      other.headingFrom === this.headingFrom &&
      other.initial === this.initial
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('span')
    wrapper.className = 'deadline-input'

    const label = document.createElement('span')
    label.className = 'deadline-input-label'
    label.textContent = 'deadline::'

    const input = document.createElement('input')
    input.className = 'deadline-input-field'
    input.type = 'text'
    input.value = this.initial
    input.placeholder = 'dec 1, tomorrow, next friday'
    input.setAttribute('aria-label', 'Deadline')
    input.spellcheck = false

    const state: DeadlineEditorState = { headingFrom: this.headingFrom, initial: this.initial }
    let settled = false

    const close = (): void => {
      if (settled) return
      settled = true
      view.dispatch({ effects: closeDeadline.of(null) })
      view.focus()
    }

    input.addEventListener('mousedown', (event) => event.stopPropagation())
    input.addEventListener('keydown', (event) => {
      event.stopPropagation()

      if (event.key === 'Enter') {
        event.preventDefault()
        if (settled) return
        if (commitDeadline(view, state, input.value, this.notice)) {
          settled = true
          view.focus()
        } else {
          input.setAttribute('aria-invalid', 'true')
          input.select()
        }
      } else if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    })
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'))
    input.addEventListener('blur', close)

    input.addEventListener('focus', () => input.select())

    wrapper.append(label, input)
    // The widget is inserted while CodeMirror is measuring; focus after it has
    // been placed in the document so the inline input is immediately live.
    window.requestAnimationFrame(() => input.focus())

    return wrapper
  }
}

function onCaretLine(heading: OutlineHeading, view: EditorView): boolean {
  const line = view.state.doc.lineAt(heading.from)
  const head = view.state.selection.main.head
  return head >= line.from && head <= line.to
}

class TaskHighlighter {
  decorations: DecorationSet

  constructor(
    view: EditorView,
    private readonly notice: Notice
  ) {
    this.decorations = this.build(view)
  }

  update(update: ViewUpdate): void {
    const editorChanged =
      update.startState.field(deadlineEditor) !== update.state.field(deadlineEditor)
    if (
      update.docChanged ||
      update.selectionSet ||
      update.viewportChanged ||
      editorChanged
    ) {
      this.decorations = this.build(update.view)
    }
  }

  private build(view: EditorView): DecorationSet {
    const notice = this.notice
    const source = view.state.doc.toString()
    const open = view.state.field(deadlineEditor)
    const decorations: Range<Decoration>[] = []

    for (const heading of outlineOf(view.state)) {
      const line = view.state.doc.lineAt(heading.from)
      const headingHasCaret = onCaretLine(heading, view)

      if (heading.stateFrom !== null && heading.stateTo !== null) {
        if (headingHasCaret) {
          // Raw and editable, but dressed with the same metrics as the badge so
          // the heading does not shift when the caret arrives.
          decorations.push(
            Decoration.mark({
              class: `cm-state-token cm-state-${heading.state === 'DONE' ? 'done' : 'todo'}`
            }).range(heading.stateFrom, heading.stateTo)
          )
        } else {
          decorations.push(
            Decoration.replace({
              widget: new StateBadgeWidget(heading.from, heading.state, notice)
            }).range(heading.stateFrom, heading.stateTo)
          )
        }
      } else if (!headingHasCaret) {
        decorations.push(
          Decoration.widget({
            widget: new StateBadgeWidget(heading.from, null, notice),
            side: -1
          }).range(heading.titleFrom)
        )
      }

      const deadline = readNodeDeadline(source, heading)
      const editing = open !== null && open.headingFrom === heading.from

      if (editing) {
        const widget = new DeadlineInputWidget(
          heading.from,
          open === null ? '' : open.initial,
          notice
        )
        if (deadline === null) {
          decorations.push(Decoration.widget({ widget, side: 1 }).range(line.to))
        } else {
          decorations.push(Decoration.replace({ widget }).range(deadline.from, deadline.textEnd))
        }
        continue
      }

      if (deadline === null) continue

      const head = view.state.selection.main.head
      const deadlineHasCaret = head >= deadline.from && head <= deadline.textEnd
      if (deadlineHasCaret) continue

      decorations.push(
        Decoration.replace({
          widget: new DeadlineChipWidget(heading.from, deadlineValue(source, deadline))
        }).range(deadline.from, deadline.textEnd)
      )
    }

    return Decoration.set(decorations, true)
  }
}

function deadlineValue(
  source: string,
  deadline: ReturnType<typeof readNodeDeadline>
): string {
  if (deadline === null) return ''
  return source.slice(deadline.valueFrom, deadline.textEnd).trim()
}

function taskHighlighter(notice: Notice): Extension {
  return ViewPlugin.fromClass(
    class extends TaskHighlighter {
      constructor(view: EditorView) {
        super(view, notice)
      }
    },
    { decorations: (plugin) => plugin.decorations }
  )
}

/** Ctrl/Cmd+Enter and Ctrl/Cmd+D, plus the clickable decorations. */
export function taskKeymap(notice: Notice): KeyBinding[] {
  return [
    {
      key: 'Mod-Enter',
      preventDefault: true,
      run: (view) => {
        const heading = currentHeading(view)
        if (heading === null) {
          notice?.('Put the caret under a heading first.')
          return true
        }
        cycleAt(view, heading.from, notice)
        return true
      }
    },
    {
      key: 'Mod-d',
      preventDefault: true,
      run: (view) => {
        openCurrent(view, notice)
        return true
      }
    }
  ]
}

export function taskExtensions(notice: Notice): Extension {
  return [deadlineEditor, taskHighlighter(notice)]
}
