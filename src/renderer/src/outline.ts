import {
  codeFolding,
  foldEffect,
  foldService,
  foldedRanges,
  unfoldEffect
} from '@codemirror/language'
import {
  EditorState,
  StateField,
  type Extension,
  type Range,
  type Transaction
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  GutterMarker,
  ViewPlugin,
  gutter,
  type DecorationSet,
  type KeyBinding,
  type ViewUpdate
} from '@codemirror/view'
import {
  outlineHeadings,
  outlineLineDepths,
  type OutlineHeading
} from '../../shared/markdown'
import { nodeIndexAt } from './structure'

/**
 * Every structural heading in the buffer, recomputed whenever the text
 * changes. Decorations, folding and the fold markers all read this one field,
 * so the buffer is parsed once per edit however many features ask.
 */
const outlineField = StateField.define<readonly OutlineHeading[]>({
  create: (state) => outlineHeadings(state.doc.toString()),
  update: (headings, transaction) =>
    transaction.docChanged ? outlineHeadings(transaction.newDoc.toString()) : headings
})

/** Where a Node's subtree sits in the buffer. */
export interface FoldRange {
  from: number
  to: number
}

/** A selection that folding hid, so unfolding can put the caret back. */
interface HiddenSelection extends FoldRange {
  anchor: number
  head: number
}

function sameRange(left: FoldRange, right: FoldRange): boolean {
  return left.from === right.from && left.to === right.to
}

function within(position: number, range: FoldRange): boolean {
  return position >= range.from && position <= range.to
}

/**
 * Caret positions that were inside a subtree when it folded. Positions map
 * through later edits, so a caret inside a folded subtree still unfolds where
 * it was, even after text elsewhere moved.
 */
const hiddenSelections = StateField.define<readonly HiddenSelection[]>({
  create: () => [],
  update(value, transaction: Transaction) {
    let selections = value.map((selection) => ({
      from: transaction.changes.mapPos(selection.from, 1),
      to: transaction.changes.mapPos(selection.to, -1),
      anchor: transaction.changes.mapPos(selection.anchor, 1),
      head: transaction.changes.mapPos(selection.head, 1)
    }))

    for (const effect of transaction.effects) {
      if (effect.is(foldEffect)) {
        const range = effect.value
        const selection = transaction.startState.selection.main
        if (within(selection.anchor, range) || within(selection.head, range)) {
          selections = [
            ...selections.filter((saved) => !sameRange(saved, range)),
            { ...range, anchor: selection.anchor, head: selection.head }
          ]
        }
      } else if (effect.is(unfoldEffect)) {
        selections = selections.filter((saved) => !sameRange(saved, effect.value))
      }
    }

    return selections
  }
})

export function foldableRange(heading: OutlineHeading): FoldRange | null {
  if (heading.foldFrom === null || heading.foldTo <= heading.foldFrom) return null
  return { from: heading.foldFrom, to: heading.foldTo }
}

/** The outline the editor is showing right now, parsed once per edit. */
export function outlineOf(state: EditorState): readonly OutlineHeading[] {
  return state.field(outlineField)
}

/** The indices of the Nodes whose subtrees are folded right now. */
export function foldedSubtreeIndices(state: EditorState): number[] {
  const headings = outlineOf(state)
  const folded: number[] = []

  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    const index = headings.findIndex(
      (heading) => heading.foldFrom === from && heading.foldTo === to
    )
    if (index !== -1) folded.push(index)
  })

  return folded
}

/** The Node the caret is in: the last heading at or before it. */
function currentNode(state: EditorState, position: number): OutlineHeading | null {
  const headings = outlineOf(state)
  const index = nodeIndexAt(headings, position)
  return index === -1 ? null : headings[index] ?? null
}

function headingOnLine(state: EditorState, lineStart: number): OutlineHeading | null {
  return state.field(outlineField).find((heading) => heading.from === lineStart) ?? null
}

function foldedRange(state: EditorState, heading: OutlineHeading): FoldRange | null {
  const target = foldableRange(heading)
  if (target === null) return null

  let found: FoldRange | null = null
  foldedRanges(state).between(target.from, target.to, (from, to) => {
    if (from === target.from) found = { from, to }
  })
  return found
}

function fold(view: EditorView, heading: OutlineHeading): boolean {
  const range = foldableRange(heading)
  if (range === null || foldedRange(view.state, heading) !== null) return true

  const selection = view.state.selection.main
  const hidesCaret = within(selection.anchor, range) || within(selection.head, range)
  view.dispatch({
    effects: foldEffect.of(range),
    // The caret is on the heading from now on; unfolding puts it back.
    ...(hidesCaret ? { selection: { anchor: range.from } } : {})
  })
  return true
}

function unfold(view: EditorView, heading: OutlineHeading): boolean {
  const range = foldedRange(view.state, heading)
  if (range === null) return true

  const selection = view.state.selection.main
  const saved = view.state
    .field(hiddenSelections)
    .find((entry) => sameRange(entry, range))
  // Only put the caret back when folding is what moved it. If the person has
  // moved on since, unfolding must not yank it back into the subtree.
  const restore = saved !== undefined && selection.empty && selection.head === range.from

  view.dispatch({
    effects: unfoldEffect.of(range),
    ...(restore ? { selection: { anchor: saved.anchor, head: saved.head } } : {})
  })
  return true
}

function toggle(view: EditorView, heading: OutlineHeading): boolean {
  return foldedRange(view.state, heading) === null
    ? fold(view, heading)
    : unfold(view, heading)
}

/** Fold the Node the caret is in. Consumes the key even when there is nothing to hide. */
export function foldCurrentNode(view: EditorView): boolean {
  const heading = currentNode(view.state, view.state.selection.main.head)
  if (heading === null) return true
  return fold(view, heading)
}

/** Unfold the Node the caret is in, putting the caret back where it was inside. */
export function unfoldCurrentNode(view: EditorView): boolean {
  const heading = currentNode(view.state, view.state.selection.main.head)
  if (heading === null) return true
  return unfold(view, heading)
}

/**
 * The foldable ranges that make the document's overview: every Node with no
 * ancestor. Folding those hides every descendant in one transaction, so the
 * top-level outline is all that stays visible.
 */
function topLevelFoldRanges(
  state: EditorState
): { heading: OutlineHeading; range: FoldRange }[] {
  const headings = outlineOf(state)
  const open: number[] = []
  const foldable: { heading: OutlineHeading; range: FoldRange }[] = []

  headings.forEach((heading, index) => {
    while (open.length > 0 && headings[open[open.length - 1]!]!.level >= heading.level) {
      open.pop()
    }
    const top = open.length === 0
    open.push(index)
    if (!top) return

    const range = foldableRange(heading)
    if (range !== null) foldable.push({ heading, range })
  })

  return foldable
}

/**
 * Fold every top-level Node in one 0 ms transaction. A caret hidden inside a
 * subtree lands on the visible top-level heading, and unfolding all puts it
 * back where it was.
 */
export function foldAllNodes(view: EditorView): boolean {
  const state = view.state
  const ranges = topLevelFoldRanges(state)
    .filter(({ heading }) => foldedRange(state, heading) === null)
    .map(({ range }) => range)

  if (ranges.length === 0) return true

  const selection = state.selection.main
  const hiding = ranges.find(
    (range) => within(selection.anchor, range) || within(selection.head, range)
  )

  view.dispatch({
    effects: ranges.map((range) => foldEffect.of(range)),
    ...(hiding === undefined ? {} : { selection: { anchor: hiding.from } })
  })
  return true
}

/** Unfold every folded Node at once, restoring a caret that folding hid. */
export function unfoldAllNodes(view: EditorView): boolean {
  const state = view.state
  const ranges: FoldRange[] = []
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    ranges.push({ from, to })
  })
  if (ranges.length === 0) return true

  const selection = state.selection.main
  const restore = selection.empty
    ? state
        .field(hiddenSelections)
        .find(
          (saved) =>
            saved.from === selection.head && ranges.some((range) => sameRange(saved, range))
        )
    : undefined

  view.dispatch({
    effects: ranges.map((range) => unfoldEffect.of(range)),
    ...(restore === undefined ? {} : { selection: { anchor: restore.anchor, head: restore.head } })
  })
  return true
}

/**
 * Alt+Left / Alt+Right fold the Node under the caret. ⌘⌥← / ⌘⌥→ fold and
 * unfold the whole Document at once.
 */
export const foldKeymap: readonly KeyBinding[] = [
  { key: 'Alt-ArrowLeft', run: foldCurrentNode, preventDefault: true },
  { key: 'Alt-ArrowRight', run: unfoldCurrentNode, preventDefault: true },
  { key: 'Mod-Alt-ArrowLeft', run: foldAllNodes, preventDefault: true },
  { key: 'Mod-Alt-ArrowRight', run: unfoldAllNodes, preventDefault: true }
]

function foldMarker(open: boolean, level: number): HTMLElement {
  const marker = document.createElement('span')
  marker.className = `fold-marker fold-marker-level-${level}`
  marker.dataset.folded = open ? 'false' : 'true'
  marker.dataset.level = String(level)
  marker.title = open ? 'Fold' : 'Unfold'
  marker.setAttribute('aria-hidden', 'true')

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', open ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4')
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.5')
  svg.append(path)
  marker.append(svg)

  return marker
}

class FoldGutterMarker extends GutterMarker {
  constructor(
    readonly open: boolean,
    readonly level: number
  ) {
    super()
  }

  eq(other: FoldGutterMarker): boolean {
    return this.open === other.open && this.level === other.level
  }

  toDOM(): HTMLElement {
    return foldMarker(this.open, this.level)
  }
}

const folding: Extension = [
  outlineField,
  hiddenSelections,
  codeFolding(),
  foldService.of((state, lineStart) => {
    const heading = headingOnLine(state, lineStart)
    return heading === null ? null : foldableRange(heading)
  }),
  gutter({
    class: 'cm-foldGutter',
    lineMarker(view, line) {
      const heading = headingOnLine(view.state, line.from)
      if (heading === null) return null
      const range = foldableRange(heading)
      if (range === null) return null
      return new FoldGutterMarker(foldedRange(view.state, heading) === null, heading.level)
    },
    lineMarkerChange(update) {
      return (
        update.docChanged ||
        update.transactions.some((tr) =>
          tr.effects.some((effect) => effect.is(foldEffect) || effect.is(unfoldEffect))
        )
      )
    },
    domEventHandlers: {
      click(view, line, event) {
        const target = event.target
        if (!(target instanceof Element) || target.closest('.fold-marker') === null) return true
        const heading = headingOnLine(view.state, line.from)
        if (heading !== null) toggle(view, heading)
        return true
      }
    }
  })
]

function headingLineDecoration(heading: OutlineHeading): Decoration {
  const classes = [
    'cm-outline-heading',
    `cm-outline-level-${heading.level}`,
    `cm-outline-depth-${heading.level}`
  ]
  if (heading.state === 'DONE') classes.push('cm-outline-done')

  return Decoration.line({
    class: classes.join(' '),
    attributes: {
      'data-outline-level': String(heading.level),
      'data-outline-depth': String(heading.level)
    }
  })
}

function bodyLineDecoration(depth: number): Decoration {
  return Decoration.line({
    class: `cm-outline-body cm-outline-depth-${depth}`,
    attributes: { 'data-outline-depth': String(depth) }
  })
}

function headingMarks(heading: OutlineHeading): Range<Decoration>[] {
  const decorations: Range<Decoration>[] = [
    // Only the hashes themselves, never the up-to-three-space indent before
    // them, so the hash column stays a stable width.
    Decoration.mark({ class: 'cm-outline-hashes' }).range(
      heading.hashEnd - heading.level,
      heading.hashEnd
    )
  ]

  // Strike only the heading title text itself, never the rail, badge, keyword,
  // surrounding spaces or deadline chip.
  if (heading.state === 'DONE' && heading.titleFrom < heading.lineEnd) {
    decorations.push(
      Decoration.mark({ class: 'cm-outline-done-title' }).range(heading.titleFrom, heading.lineEnd)
    )
  }

  return decorations
}

class HeadingHighlighter {
  decorations: DecorationSet

  constructor(view: EditorView) {
    this.decorations = this.build(view)
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged) this.decorations = this.build(update.view)
  }

  private build(view: EditorView): DecorationSet {
    const headings = view.state.field(outlineField)
    const headingByFrom = new Map(headings.map((heading) => [heading.from, heading]))

    // Every line is indented by the Node that owns it: headings at their own
    // level, their body/Properties/code at that same level, preamble at 0.
    const decorations: Range<Decoration>[] = []
    for (const { from, depth } of outlineLineDepths(view.state.doc.toString(), headings)) {
      if (depth === 0) continue
      const heading = headingByFrom.get(from)
      decorations.push(
        (heading === undefined ? bodyLineDecoration(depth) : headingLineDecoration(heading)).range(
          from
        )
      )
    }

    for (const heading of headings) decorations.push(...headingMarks(heading))

    return Decoration.set(decorations, true)
  }
}

const headingHighlighter = ViewPlugin.fromClass(HeadingHighlighter, {
  decorations: (plugin) => plugin.decorations
})

/** Folding, fold markers and outline typography for the document in the editor. */
export const outlineExtensions: Extension = [folding, headingHighlighter]
