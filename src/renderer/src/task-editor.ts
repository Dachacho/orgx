/**
 * The editing surface for Task State and deadlines: a badge, a deadline chip,
 * one inline date input, and the keys that open them.
 *
 * Everything writes to the Markdown buffer through a single transaction with an
 * isolated history event, so a click and a key both undo in one step.
 *
 * A parseable deadline is drawn as a chip at the end of its heading line, and
 * the raw `deadline:: YYYY-MM-DD` line beneath it is collapsed while the caret
 * is elsewhere. That collapse replaces a line break, so the decorations live in
 * a StateField: CodeMirror only accepts line-break-replacing decorations from
 * fields, never from plugins.
 */

import { isolateHistory } from '@codemirror/commands'
import { foldedRanges } from '@codemirror/language'
import {
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type Range
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
  type KeyBinding
} from '@codemirror/view'
import type { NodeState, OutlineHeading } from '../../shared/markdown'
import { formatCalendarDayLabel, formatDeadline, parseDeadlineDate, parseDeadlineInput } from './dates'
import { outlineOf } from './outline'
import { nodeIndexAt } from './structure'
import {
  backspacePastProperties,
  deletePastProperties,
  enterPastProperties,
  readNodeClosed,
  readNodeDeadline,
  setDeadline,
  toggleState
} from './tasks'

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
  result: ReturnType<typeof toggleState>,
  userEvent: string,
  notice: Notice
): boolean {
  notice?.(null)

  if (result === null) {
    notice?.('Put the caret in a Node first.')
    return false
  }

  if (result.kind === 'noop') {
    if (result.message !== '') notice?.(result.message)
    return true
  }

  const changes = result.changes.map(({ from, to, insert }) => ({ from, to, insert }))
  const head = view.state.selection.main.head
  // When inserting `TODO ` on an empty heading (`## |`), advance the caret past
  // the inserted keyword so typing immediately writes the heading title instead
  // of landing before `TODO`.
  const single = changes.length === 1 ? changes[0] : undefined
  const advanceCaret =
    single !== undefined &&
    single.from === single.to &&
    single.from === head &&
    single.insert.length > 0

  view.dispatch({
    changes,
    ...(advanceCaret ? { selection: { anchor: single.from + single.insert.length } } : {}),
    userEvent,
    annotations: isolateHistory.of('full')
  })
  return true
}

function toggleAt(view: EditorView, headingFrom: number, notice: Notice): void {
  applyResult(view, toggleState(view.state.doc.toString(), headingFrom), 'input.state', notice)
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
  const head = view.state.selection.main.head
  // The raw line disappears while the input is open, so a caret parked on it
  // has to move up to the heading line before its range is collapsed.
  const onDeadlineLine = deadline !== null && head >= deadline.from && head <= deadline.textEnd
  const headingLine = view.state.doc.lineAt(heading.from)

  view.dispatch({
    effects: openDeadline.of({ headingFrom: heading.from, initial }),
    ...(onDeadlineLine ? { selection: { anchor: headingLine.to } } : {}),
    scrollIntoView: true
  })
}

function openCurrent(view: EditorView, notice: Notice): void {
  notice?.(null)
  const heading = currentHeading(view)
  if (heading === null) {
    notice?.('Put the caret in a Node first.')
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
    private readonly state: NodeState,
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
    badge.className = 'state-badge'
    badge.dataset.state = this.state
    badge.title = this.state === 'TODO' ? 'Mark DONE' : 'Mark TODO'
    badge.textContent = this.state

    badge.addEventListener('mousedown', (event) => event.preventDefault())
    badge.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      toggleAt(view, this.headingFrom, this.notice)
    })

    return badge
  }

  ignoreEvent(): boolean {
    return true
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
    chip.title = `Deadline ${label} — click to edit`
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

  ignoreEvent(): boolean {
    return true
  }
}

/** A quiet `Closed Dec 8` chip; clicking it enters the raw property line. */
class ClosedChipWidget extends WidgetType {
  constructor(
    private readonly anchorFrom: number,
    private readonly value: string
  ) {
    super()
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof ClosedChipWidget &&
      other.anchorFrom === this.anchorFrom &&
      other.value === this.value
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const iso = parseDeadlineDate(this.value)
    const label = iso === null ? null : formatCalendarDayLabel(iso)

    const chip = document.createElement('span')
    chip.className = 'closed-chip'
    chip.dataset.iso = iso ?? ''
    chip.title = label === null ? this.value : `Closed ${label} — click to edit`
    chip.textContent = label === null ? this.value : `Closed ${label}`

    chip.addEventListener('mousedown', (event) => event.preventDefault())
    chip.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      // Entering the line makes the caret sit inside the hidden span, which
      // reveals the raw `closed:: YYYY-MM-DD` in the next decoration pass.
      view.dispatch({ selection: { anchor: this.anchorFrom }, scrollIntoView: true })
      view.focus()
    })

    return chip
  }

  ignoreEvent(): boolean {
    return true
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

    const close = (refocus: boolean): void => {
      if (settled) return
      settled = true
      view.dispatch({ effects: closeDeadline.of(null) })
      if (refocus) view.focus()
    }

    wrapper.addEventListener('mousedown', (event) => {
      event.stopPropagation()
      if (event.target !== input) {
        event.preventDefault()
        input.focus()
      }
    })
    wrapper.addEventListener('click', (event) => event.stopPropagation())
    input.addEventListener('keydown', (event) => {
      event.stopPropagation()

      // An IME confirmation is not a commit: `Enter`/`Escape` still belong to
      // the composition, so the partial candidate must not settle the date.
      if (event.isComposing || event.keyCode === 229) return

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
        close(true)
      }
    })
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'))
    input.addEventListener('blur', (event) => {
      const next = event.relatedTarget
      const staysInEditor = next instanceof Node && view.dom.contains(next)
      close(staysInEditor)
    })

    wrapper.append(label, input)
    // The widget is inserted while CodeMirror is measuring; focus and select
    // once after mount (never on subsequent clicks inside the input).
    window.requestAnimationFrame(() => {
      input.focus()
      input.select()
    })

    return wrapper
  }

  ignoreEvent(): boolean {
    return true
  }
}

function onCaretLine(heading: OutlineHeading, state: EditorState): boolean {
  const line = state.doc.lineAt(heading.from)
  const head = state.selection.main.head
  return head >= line.from && head <= line.to
}

function deadlineValue(source: string, deadline: ReturnType<typeof readNodeDeadline>): string {
  if (deadline === null) return ''
  return source.slice(deadline.valueFrom, deadline.textEnd).trim()
}

/** True when any fold already hides the given span, so we must not hide it again. */
function insideFold(state: EditorState, from: number, to: number): boolean {
  let folded = false
  foldedRanges(state).between(from, to, () => {
    folded = true
  })
  return folded
}

/**
 * The raw deadline line is hidden by replacing the break *before* it and the
 * line's text, leaving its own terminator to close the heading line. Deleting
 * the leading break instead of the trailing one keeps a following property line
 * on its own line.
 */
function hiddenLine(
  state: EditorState,
  deadline: { from: number; textEnd: number }
): Range<Decoration> | null {
  const previousLineEnd = state.doc.lineAt(deadline.from - 1).to
  if (insideFold(state, previousLineEnd, deadline.textEnd)) return null
  return Decoration.replace({}).range(previousLineEnd, deadline.textEnd)
}

function buildTaskDecorations(state: EditorState, notice: Notice): DecorationSet {
  const source = state.doc.toString()
  const open = state.field(deadlineEditor)
  const head = state.selection.main.head
  const decorations: Range<Decoration>[] = []

  for (const heading of outlineOf(state)) {
    const headingLine = state.doc.lineAt(heading.from)

    if (heading.state !== null && heading.stateFrom !== null && heading.stateTo !== null) {
      if (onCaretLine(heading, state)) {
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
    }

    const deadline = readNodeDeadline(source, heading)

    if (open !== null && open.headingFrom === heading.from) {
      decorations.push(
        Decoration.widget({
          widget: new DeadlineInputWidget(heading.from, open.initial, notice),
          side: 1
        }).range(headingLine.to)
      )
      if (deadline !== null) {
        const hidden = hiddenLine(state, deadline)
        if (hidden !== null) decorations.push(hidden)
      }
    } else if (deadline !== null) {
      const value = deadlineValue(source, deadline)

      if (parseDeadlineDate(value) === null) {
        // Never dress an unreadable value as an accepted date: keep the raw line
        // in place and mark it as needing a fix.
        decorations.push(
          Decoration.mark({
            class: 'cm-deadline-invalid',
            attributes: { 'data-parseable': 'false' }
          }).range(deadline.from, deadline.textEnd)
        )
      } else {
        const caretOnDeadline = head >= deadline.from && head <= deadline.textEnd
        if (!caretOnDeadline) {
          decorations.push(
            Decoration.widget({
              widget: new DeadlineChipWidget(heading.from, value),
              side: 1
            }).range(headingLine.to)
          )

          const hidden = hiddenLine(state, deadline)
          if (hidden !== null) decorations.push(hidden)
        }
      }
    }

    // `closed::` only settles DONE Tasks: off-caret it collapses into a quiet
    // chip after the deadline, and entering the raw line reveals it again.
    // A stray `closed::` on a TODO or plain heading stays raw and visible.
    if (heading.state !== 'DONE') continue
    const closed = readNodeClosed(source, heading)
    if (closed === null) continue

    const closedValue = source.slice(closed.valueFrom, closed.textEnd).trim()
    if (parseDeadlineDate(closedValue) === null) continue

    const caretOnClosed = head >= closed.from && head <= closed.textEnd
    if (caretOnClosed) continue

    decorations.push(
      Decoration.widget({
        widget: new ClosedChipWidget(closed.textEnd, closedValue),
        side: 2
      }).range(headingLine.to)
    )

    const hiddenClosed = hiddenLine(state, closed)
    if (hiddenClosed !== null) decorations.push(hiddenClosed)
  }

  return Decoration.set(decorations, true)
}

function buildHiddenPropertyRanges(state: EditorState): DecorationSet {
  const source = state.doc.toString()
  const open = state.field(deadlineEditor)
  const head = state.selection.main.head
  const ranges: Range<Decoration>[] = []

  for (const heading of outlineOf(state)) {
    const deadline = readNodeDeadline(source, heading)
    if (deadline !== null) {
      const editing = open !== null && open.headingFrom === heading.from
      const hideDeadline =
        editing ||
        (parseDeadlineDate(deadlineValue(source, deadline)) !== null &&
          (head < deadline.from || head > deadline.textEnd))
      if (hideDeadline) {
        const hidden = hiddenLine(state, deadline)
        if (hidden !== null) ranges.push(hidden)
      }
    }

    if (heading.state !== 'DONE') continue
    const closed = readNodeClosed(source, heading)
    if (closed === null) continue

    const value = source.slice(closed.valueFrom, closed.textEnd).trim()
    if (parseDeadlineDate(value) === null) continue
    if (head >= closed.from && head <= closed.textEnd) continue

    const hidden = hiddenLine(state, closed)
    if (hidden !== null) ranges.push(hidden)
  }

  return Decoration.set(ranges, true)
}

/**
 * The decoration set lives in a field because collapsing the deadline line
 * replaces a line break, which CodeMirror refuses to take from a plugin.
 * Exposing hidden deadline spans as atomic ranges keeps arrow navigation from
 * landing inside a collapsed `deadline::` line.
 */
function taskDecorations(notice: Notice): Extension {
  const hiddenField = StateField.define<DecorationSet>({
    create: (state) => buildHiddenPropertyRanges(state),
    update: (value, transaction) => {
      const changed =
        transaction.docChanged ||
        transaction.selection !== undefined ||
        transaction.effects.length > 0
      return changed ? buildHiddenPropertyRanges(transaction.state) : value
    }
  })

  const decorationsField = StateField.define<DecorationSet>({
    create: (state) => buildTaskDecorations(state, notice),
    update: (value, transaction) => {
      const changed =
        transaction.docChanged ||
        transaction.selection !== undefined ||
        transaction.effects.length > 0
      return changed ? buildTaskDecorations(transaction.state, notice) : value
    },
    provide: (field) => EditorView.decorations.from(field)
  })

  return [
    hiddenField,
    decorationsField,
    EditorView.atomicRanges.of((view) => view.state.field(hiddenField))
  ]
}

/**
 * Backspace at the start of the line below a hidden `deadline::` removes an
 * empty line (or jumps above the hidden run) without revealing or corrupting
 * the property line.
 */
function runBackspacePastProperties(view: EditorView): boolean {
  const selection = view.state.selection.main
  if (!selection.empty) return false

  const result = backspacePastProperties(view.state.doc.toString(), selection.head)
  if (result === null) return false

  view.dispatch({
    ...(result.changes.length > 0
      ? {
          changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
          userEvent: 'delete.backward',
          annotations: isolateHistory.of('full')
        }
      : {}),
    selection: { anchor: result.selection },
    scrollIntoView: true
  })
  return true
}

/**
 * Delete at the end of the heading or a visible property steps over a
 * collapsed `deadline::`/`closed::` line instead of expanding the atomic range
 * and silently deleting it.
 */
function runDeletePastProperties(view: EditorView): boolean {
  const selection = view.state.selection.main
  if (!selection.empty) return false

  const result = deletePastProperties(view.state.doc.toString(), selection.head)
  if (result === null) return false

  view.dispatch({
    selection: { anchor: result.selection },
    scrollIntoView: true
  })
  return true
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
          notice?.('Put the caret in a Node first.')
          return true
        }
        toggleAt(view, heading.from, notice)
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
    },
    {
      // A heading with properties keeps them attached: the new body line starts
      // below the whole block, not between the heading and its `deadline::`.
      key: 'Enter',
      run: (view) => {
        const selection = view.state.selection.main
        if (!selection.empty) return false

        const result = enterPastProperties(view.state.doc.toString(), selection.head)
        if (result === null) return false

        view.dispatch({
          changes: result.changes.map(({ from, to, insert }) => ({ from, to, insert })),
          selection: { anchor: result.selection },
          scrollIntoView: true,
          userEvent: 'input.enter-past-properties',
          annotations: isolateHistory.of('full')
        })
        return true
      }
    },
    {
      // Cover Shift-Backspace too, which CodeMirror's default keymap would
      // otherwise route around the hidden-property guard.
      key: 'Backspace',
      run: runBackspacePastProperties,
      shift: runBackspacePastProperties
    },
    // macOS `Ctrl-h` is the default keymap's backward-delete; keep it on the
    // same guard.
    { mac: 'Ctrl-h', run: runBackspacePastProperties },
    {
      key: 'Delete',
      run: runDeletePastProperties
    },
    // macOS `Ctrl-d` is the default keymap's forward-delete; keep it on the
    // same guard.
    { mac: 'Ctrl-d', run: runDeletePastProperties }
  ]
}

export function taskExtensions(notice: Notice): Extension {
  return [deadlineEditor, taskDecorations(notice)]
}
