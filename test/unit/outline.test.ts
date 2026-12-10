// @vitest-environment happy-dom
/// <reference lib="dom" />

import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'
import { outlineHeadings, outlineLineDepths } from '../../src/shared/markdown'
import {
  foldAllNodes,
  foldCurrentNode,
  foldedSubtreeIndices,
  outlineExtensions,
  unfoldAllNodes
} from '../../src/renderer/src/outline'

const source = 'Intro\n# One\nbody\n## Child\nchild body\n# Two\ntail\n'

describe('outlineHeadings', () => {
  it('reports each structural heading with the offsets of its line and subtree', () => {
    expect(
      outlineHeadings(source).map(({ level, title, from, lineEnd, hashEnd, foldFrom, foldTo }) => ({
        level,
        title,
        from,
        lineEnd,
        hashEnd,
        foldFrom,
        foldTo
      }))
    ).toEqual([
      { level: 1, title: 'One', from: 6, lineEnd: 11, hashEnd: 7, foldFrom: 11, foldTo: 36 },
      {
        level: 2,
        title: 'Child',
        from: 17,
        lineEnd: 25,
        hashEnd: 19,
        foldFrom: 25,
        foldTo: 36
      },
      { level: 1, title: 'Two', from: 37, lineEnd: 42, hashEnd: 38, foldFrom: 42, foldTo: 47 }
    ])
  })

  it('closes a subtree at the next same-or-higher heading, not at any heading', () => {
    const [parent, child] = outlineHeadings(source)
    expect(parent?.foldTo).toBe(child?.foldTo)
  })

  it('folds a body that is only a blank line', () => {
    const [heading] = outlineHeadings('# A\n\n# B\n')
    expect(heading).toMatchObject({ foldFrom: 3, foldTo: 4 })
  })

  it('gives a heading with nothing beneath it no fold', () => {
    const [first, second] = outlineHeadings('# A\n# B\ntail\n')
    expect(first?.foldFrom).toBeNull()
    expect(second?.foldFrom).not.toBeNull()
  })

  it('does not fold when the only thing beneath a heading is its own newline', () => {
    const [only] = outlineHeadings('# A\n')
    expect(only?.foldFrom).toBeNull()
  })

  it('ignores fenced code, front matter and lines that only look like headings', () => {
    const document = [
      '---',
      'title: not a heading',
      '---',
      '# Real',
      '```md',
      '# Fenced',
      '```',
      '####### Seven hashes',
      'Setext',
      '======',
      '# Body text, not a heading',
      ''
    ].join('\n')

    expect(outlineHeadings(document).map((heading) => heading.title)).toEqual([
      'Real',
      'Body text, not a heading'
    ])
  })

  it('keeps offsets right across CRLF line endings', () => {
    const [heading] = outlineHeadings('# One\r\nbody\r\n')
    expect(heading).toMatchObject({ from: 0, lineEnd: 5, hashEnd: 1, foldFrom: 5, foldTo: 11 })
  })

  it('keeps an indented heading offset at the start of its line', () => {
    const [heading] = outlineHeadings('   ## Indented\nbody\n')
    expect(heading).toMatchObject({ from: 0, lineEnd: 14, hashEnd: 5, foldFrom: 14 })
  })

  it('ends the last subtree at the end of a file with no trailing newline', () => {
    const [heading] = outlineHeadings('# A\nbody')
    expect(heading?.foldTo).toBe(8)
  })
})

let view: EditorView | null = null

function mount(doc: string, caret = 0): EditorView {
  const parent = document.createElement('div')
  document.body.append(parent)

  const state = EditorState.create({
    doc,
    selection: { anchor: caret },
    extensions: [outlineExtensions]
  })
  view = new EditorView({ parent, state })
  return view
}

afterEach(() => {
  view?.destroy()
  view = null
  document.body.replaceChildren()
})

const outline = 'Intro\n# One\nbody\n## Child\nchild body\n# Two\ntail\n'

describe('foldAllNodes', () => {
  it('folds every top-level Node in one transaction', () => {
    const editor = mount(outline, outline.indexOf('# One') + 2)

    expect(foldAllNodes(editor)).toBe(true)

    // # One and # Two are top-level; the nested Child folds with its parent.
    expect(foldedSubtreeIndices(editor.state)).toEqual([0, 2])
    expect(editor.state.doc.toString()).toBe(outline)
  })

  it('lands a caret hidden in a nested subtree on the top-level heading', () => {
    const caret = outline.indexOf('child body') + 3
    const editor = mount(outline, caret)

    foldAllNodes(editor)

    expect(editor.state.selection.main.head).toBe(outline.indexOf('# One') + '# One'.length)
  })

  it('leaves a caret in preamble text alone', () => {
    const editor = mount(outline, 2)

    foldAllNodes(editor)

    expect(editor.state.selection.main.head).toBe(2)
    expect(foldedSubtreeIndices(editor.state)).toEqual([0, 2])
  })

  it('is a quiet no-op on an empty Document', () => {
    const editor = mount('')

    expect(foldAllNodes(editor)).toBe(true)
    expect(foldedSubtreeIndices(editor.state)).toEqual([])
    expect(editor.state.doc.toString()).toBe('')
  })

  it('does not add a second fold for an already folded Node', () => {
    const editor = mount(outline, outline.indexOf('# One') + 2)
    foldCurrentNode(editor)
    expect(foldedSubtreeIndices(editor.state)).toEqual([0])

    foldAllNodes(editor)

    expect(foldedSubtreeIndices(editor.state)).toEqual([0, 2])
  })

  it('folds a level-2 outline whose top level is a deeper heading', () => {
    const source = '## One\none body\n### One child\nchild body\n## Two\ntwo body\n'
    const editor = mount(source, source.indexOf('child body'))

    foldAllNodes(editor)

    expect(foldedSubtreeIndices(editor.state)).toEqual([0, 2])
  })
})

describe('unfoldAllNodes', () => {
  it('unfolds every folded Node and restores the hidden caret', () => {
    const caret = outline.indexOf('child body') + 3
    const editor = mount(outline, caret)
    foldAllNodes(editor)

    expect(unfoldAllNodes(editor)).toBe(true)

    expect(foldedSubtreeIndices(editor.state)).toEqual([])
    expect(editor.state.selection.main.head).toBe(caret)
  })

  it('reopens a Node folded one at a time', () => {
    const editor = mount(outline, outline.indexOf('# Two') + 3)
    foldCurrentNode(editor)
    expect(foldedSubtreeIndices(editor.state)).toEqual([2])

    unfoldAllNodes(editor)

    expect(foldedSubtreeIndices(editor.state)).toEqual([])
  })

  it('is a quiet no-op when nothing is folded or the Document is empty', () => {
    const editor = mount(outline, 0)

    expect(unfoldAllNodes(editor)).toBe(true)
    expect(foldedSubtreeIndices(editor.state)).toEqual([])
    expect(editor.state.doc.toString()).toBe(outline)

    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: '' } })
    expect(unfoldAllNodes(editor)).toBe(true)
    expect(foldedSubtreeIndices(editor.state)).toEqual([])
  })
})

describe('outlineLineDepths', () => {
  const nested = [
    'preamble note',
    '# One',
    'one body',
    '## Two',
    'two body',
    '### Three',
    'id:: abc',
    '```md',
    '# not a heading',
    '```',
    '#### Four',
    'four body',
    '##### Five',
    'five body',
    '###### Six',
    'six body',
    ''
  ].join('\n')

  it('gives every line the depth of the Node that owns it', () => {
    expect(outlineLineDepths(nested).map((line) => line.depth)).toEqual([
      0, // preamble
      1, // # One
      1,
      2, // ## Two
      2,
      3, // ### Three
      3, // id:: is a Property of Three
      3, // fenced code stays inside Three
      3, // "# not a heading" inside the fence is still Three's body
      3,
      4, // #### Four
      4,
      5, // ##### Five
      5,
      6, // ###### Six
      6
    ])
  })

  it('does not let fenced code or front matter change ownership', () => {
    const source = '---\ntitle: x\n---\n# A\n```\n# fake\n```\ntail\n'
    expect(outlineLineDepths(source).map((line) => line.depth)).toEqual([0, 0, 0, 1, 1, 1, 1, 1])
  })

  it('reports line offsets so decorations can land on the real buffer lines', () => {
    const depthLines = outlineLineDepths('# A\nbody\r\n## B\r\n')
    expect(depthLines.map((line) => line.from)).toEqual([0, 4, 10])
    expect(depthLines.map((line) => line.depth)).toEqual([1, 1, 2])
  })

  it('never rewrites the source it reads', () => {
    const before = nested
    outlineLineDepths(nested)
    expect(nested).toBe(before)
    expect(nested).not.toMatch(/^\s+#/m)
  })
})
