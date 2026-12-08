import { describe, expect, it } from 'vitest'
import { applyEdits } from '../../src/renderer/src/structure'
import {
  backspacePastProperties,
  deletePastProperties,
  enterPastProperties,
  readNodeDeadline,
  setDeadline,
  toggleState,
  type TaskResult
} from '../../src/renderer/src/tasks'
import { outlineHeadings } from '../../src/shared/markdown'

function applied(source: string, result: TaskResult): string {
  if (result === null || result.kind !== 'edit') {
    throw new Error(`expected an edit, got ${JSON.stringify(result)}`)
  }
  return applyEdits(source, result.changes)
}

/** Put the caret just after `needle`; the needle must be unique. */
function after(source: string, needle: string): number {
  const index = source.indexOf(needle)
  if (index === -1) throw new Error(`missing ${needle}`)
  return index + needle.length
}

/** Press Enter through the pure helper, then type on the line it opened. */
function typedAfterEnter(source: string, position: number, text: string): string {
  const entry = enterPastProperties(source, position)
  if (entry === null) throw new Error('expected the heading to open a body line')
  const edited = applyEdits(source, entry.changes)
  return edited.slice(0, entry.selection) + text + edited.slice(entry.selection)
}

function toggle(source: string): string {
  const firstLine = source.split(/\r?\n/)[0]!
  return applied(source, toggleState(source, firstLine.length))
}

describe('toggleState', () => {
  it('toggles none → TODO → DONE → TODO and never drops DONE to none', () => {
    const none = '## Renew the domain\nbody\n'

    const todo = toggle(none)
    expect(todo).toBe('## TODO Renew the domain\nbody\n')

    const done = toggle(todo)
    expect(done).toBe('## DONE Renew the domain\nbody\n')

    expect(toggle(done)).toBe(todo)
  })

  it('keeps the deadline and every other property through TODO ↔ DONE', () => {
    const source = '## TODO Renew\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody\n'

    const done = toggle(source)
    expect(done).toBe('## DONE Renew\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody\n')
    expect(toggle(done)).toBe(source)
  })

  it('preserves an unparseable deadline line verbatim', () => {
    const source = '## TODO Renew\ndeadline:: someday\nbody\n'
    const done = toggle(source)
    expect(done).toBe('## DONE Renew\ndeadline:: someday\nbody\n')
    expect(toggle(done)).toBe(source)
  })

  it('keeps indentation, closing hashes and CRLF endings', () => {
    expect(toggle('   ## Task\r\nbody\r\n')).toBe('   ## TODO Task\r\nbody\r\n')
    expect(toggle('## TODO Task ##\r\n')).toBe('## DONE Task ##\r\n')
    expect(toggle('## DONE Task ##\r\n')).toBe('## TODO Task ##\r\n')
  })

  it('uses the title position, not a naive space split', () => {
    expect(toggle('## TODO   Spaced title\n')).toBe('## DONE   Spaced title\n')
    expect(toggle('## DONE   Spaced title\n')).toBe('## TODO   Spaced title\n')
  })

  it('does nothing before the first heading', () => {
    const source = 'preamble\n## TODO Task\n'
    expect(toggleState(source, 2)).toBeNull()
  })

  it('keeps a hashes-only heading valid through TODO ↔ DONE', () => {
    const todo = toggle('##\nbody\n')
    expect(todo).toBe('## TODO\nbody\n')
    expect(outlineHeadings(todo)).toHaveLength(1)

    const done = toggle(todo)
    expect(done).toBe('## DONE\nbody\n')
    expect(outlineHeadings(done)).toHaveLength(1)

    expect(toggle(done)).toBe(todo)
    expect(outlineHeadings(toggle(done))).toHaveLength(1)
  })

  it('inserts a trailing space after TODO on a fresh empty heading like "## "', () => {
    const todo = toggle('## ')
    expect(todo).toBe('## TODO ')
    expect(toggle(todo)).toBe('## DONE ')
  })

  it('removes closed:: in the same edit when reopening a DONE Task', () => {
    const source = '## DONE Renew\nid:: 7f3c1e2a\nclosed:: 2026-12-08\nbody\n'
    expect(toggle(source)).toBe('## TODO Renew\nid:: 7f3c1e2a\nbody\n')
  })

  it('removes a stale closed:: when marking a TODO Task DONE again', () => {
    const source = '## TODO Renew\nclosed:: 2026-12-08\nbody\n'
    expect(toggle(source)).toBe('## DONE Renew\nbody\n')
  })
})

describe('setDeadline', () => {
  it('writes the property directly under the heading and promotes a stateless heading to TODO', () => {
    const source = '## Task\nbody\n'
    expect(applied(source, setDeadline(source, after(source, '## Task'), '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('promotes a stateless heading when updating an existing deadline', () => {
    const source = '## Task\ndeadline:: 2026-01-01\nbody\n'
    expect(applied(source, setDeadline(source, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('promotes a stateless heading even when the existing deadline value is unchanged', () => {
    const source = '## Task\ndeadline:: 2026-12-01\nbody\n'
    expect(applied(source, setDeadline(source, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('keeps an existing DONE State when adding a deadline', () => {
    const source = '## DONE Task\nbody\n'
    expect(applied(source, setDeadline(source, 0, '2026-12-01'))).toBe(
      '## DONE Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('keeps an existing TODO or DONE State when updating a deadline', () => {
    const todo = '## TODO Task\ndeadline:: 2026-01-01\nbody\n'
    expect(applied(todo, setDeadline(todo, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    )

    const done = '## DONE Task\ndeadline:: 2026-01-01\nbody\n'
    expect(applied(done, setDeadline(done, 0, '2026-12-01'))).toBe(
      '## DONE Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('reports an unchanged deadline on a Task as a no-op', () => {
    const todo = '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    expect(setDeadline(todo, 0, '2026-12-01')).toMatchObject({ kind: 'noop' })

    const done = '## DONE Task\ndeadline:: 2026-12-01\nbody\n'
    expect(setDeadline(done, 0, '2026-12-01')).toMatchObject({ kind: 'noop' })
  })

  it('joins the end of an existing property block', () => {
    const source = '## Task\nid:: 7f3c1e2a\nbody\n'
    expect(applied(source, setDeadline(source, after(source, '## Task'), '2026-12-01'))).toBe(
      '## TODO Task\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('updates an existing deadline in place, keeping its separator and State', () => {
    const source = '## Task\ndeadline::someday\nbody\n'
    expect(applied(source, setDeadline(source, after(source, '## Task'), '2026-12-01'))).toBe(
      '## TODO Task\ndeadline::2026-12-01\nbody\n'
    )

    const simple = '## Task\ndeadline:: 2026-01-01\nbody\n'
    expect(applied(simple, setDeadline(simple, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    )
  })

  it('clears the deadline line and leaves the rest alone', () => {
    const source = '## Task\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\nbody\n'
    expect(applied(source, setDeadline(source, 0, null))).toBe('## Task\nid:: 7f3c1e2a\nbody\n')
  })

  it('never adds or strips a State when clearing a deadline', () => {
    const todo = '## TODO Task\ndeadline:: 2026-12-01\nbody\n'
    expect(applied(todo, setDeadline(todo, 0, null))).toBe('## TODO Task\nbody\n')

    const done = '## DONE Task\ndeadline:: 2026-12-01\nbody\n'
    expect(applied(done, setDeadline(done, 0, null))).toBe('## DONE Task\nbody\n')
  })

  it('reports a clear with no deadline as a no-op without touching the file', () => {
    const source = '## Task\nbody\n'
    expect(setDeadline(source, 0, null)).toMatchObject({ kind: 'noop' })
  })

  it('writes a deadline at end of file with and without a trailing newline', () => {
    const bare = '## Task'
    expect(applied(bare, setDeadline(bare, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01'
    )

    const newline = '## Task\n'
    expect(applied(newline, setDeadline(newline, 0, '2026-12-01'))).toBe(
      '## TODO Task\ndeadline:: 2026-12-01\n'
    )
  })

  it('appends after a property block that ends the file', () => {
    const source = '## Task\nid:: 7f3c1e2a\n'
    expect(applied(source, setDeadline(source, 0, '2026-12-01'))).toBe(
      '## TODO Task\nid:: 7f3c1e2a\ndeadline:: 2026-12-01\n'
    )

    const noNewline = '## Task\nid:: 7f3c1e2a'
    expect(applied(noNewline, setDeadline(noNewline, 0, '2026-12-01'))).toBe(
      '## TODO Task\nid:: 7f3c1e2a\ndeadline:: 2026-12-01'
    )
  })

  it('uses CRLF for a new line and removes the whole CRLF line when clearing', () => {
    const source = '## Task\r\nbody\r\n'
    expect(applied(source, setDeadline(source, 0, '2026-12-01'))).toBe(
      '## TODO Task\r\ndeadline:: 2026-12-01\r\nbody\r\n'
    )

    const withDeadline = '## Task\r\ndeadline:: 2026-12-01\r\nbody\r\n'
    expect(applied(withDeadline, setDeadline(withDeadline, 0, null))).toBe('## Task\r\nbody\r\n')
  })

  it('edits the Node under the caret, not the first heading', () => {
    const source = '# A\n# B\nbody\n'
    expect(applied(source, setDeadline(source, after(source, 'body'), '2026-12-01'))).toBe(
      '# A\n# TODO B\ndeadline:: 2026-12-01\nbody\n'
    )
  })
})

describe('enterPastProperties', () => {
  it('starts the body on a new line below the deadline property', () => {
    const source = '## Buy milk\ndeadline:: 2026-12-08\n'
    const position = after(source, '## Buy milk')

    expect(enterPastProperties(source, position)).not.toBeNull()
    expect(typedAfterEnter(source, position, '1 litre')).toBe(
      '## Buy milk\ndeadline:: 2026-12-08\n1 litre\n'
    )
  })

  it('keeps an existing body below the new line', () => {
    const source = '## Buy milk\ndeadline:: 2026-12-08\nmilk\n'
    const position = after(source, '## Buy milk')

    expect(typedAfterEnter(source, position, '1 litre')).toBe(
      '## Buy milk\ndeadline:: 2026-12-08\n1 litre\nmilk\n'
    )
  })

  it('lands after the whole property block, not between its lines', () => {
    const source = '## Task\nid:: 7f3c1e2a\ndeadline:: someday\nbody\n'
    const position = after(source, '## Task')

    expect(typedAfterEnter(source, position, 'note')).toBe(
      '## Task\nid:: 7f3c1e2a\ndeadline:: someday\nnote\nbody\n'
    )
  })

  it('uses the document line ending', () => {
    const source = '## Task\r\ndeadline:: 2026-12-01\r\nbody\r\n'
    expect(typedAfterEnter(source, after(source, '## Task'), 'note')).toBe(
      '## Task\r\ndeadline:: 2026-12-01\r\nnote\r\nbody\r\n'
    )
  })

  it('adds the missing newline when the property block ends the file', () => {
    const source = '## Task\ndeadline:: 2026-12-01'
    expect(typedAfterEnter(source, after(source, '## Task'), 'note')).toBe(
      '## Task\ndeadline:: 2026-12-01\nnote'
    )
  })

  it('opens the new line at the end of the file', () => {
    const source = '## Task\ndeadline:: 2026-12-01\n'
    expect(typedAfterEnter(source, after(source, '## Task'), 'note')).toBe(
      '## Task\ndeadline:: 2026-12-01\nnote\n'
    )
  })

  it('falls through for a heading without properties', () => {
    const source = '## Task\nbody\n'
    expect(enterPastProperties(source, after(source, '## Task'))).toBeNull()
  })

  it('falls through when the caret is not at the end of the heading line', () => {
    const source = '## Task\ndeadline:: 2026-12-01\nbody\n'
    expect(enterPastProperties(source, after(source, '## Ta'))).toBeNull()
    expect(enterPastProperties(source, after(source, 'body'))).toBeNull()
    expect(enterPastProperties(source, 0)).toBeNull()
  })

  it('falls through on a heading whose properties are not directly beneath it', () => {
    const source = '## Task\nbody\ndeadline:: 2026-12-01\n'
    expect(enterPastProperties(source, after(source, '## Task'))).toBeNull()
  })
})

describe('backspacePastProperties', () => {
  it('removes an empty trailing line after a hidden deadline and lands at the heading end', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\n'
    const result = backspacePastProperties(source, source.length)
    expect(result).not.toBeNull()
    expect(applyEdits(source, result!.changes)).toBe('## TODO buy milk\ndeadline:: 2026-12-08')
    expect(result!.selection).toBe('## TODO buy milk'.length)
  })

  it('removes an empty line between a hidden deadline and the body without touching the deadline', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\n\nbody\n'
    const pos = '## TODO buy milk\ndeadline:: 2026-12-08\n'.length
    const result = backspacePastProperties(source, pos)
    expect(result).not.toBeNull()
    expect(applyEdits(source, result!.changes)).toBe('## TODO buy milk\ndeadline:: 2026-12-08\nbody\n')
    expect(result!.selection).toBe('## TODO buy milk'.length)
  })

  it('jumps to the heading end instead of merging body text onto a hidden deadline', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\nbody\n'
    const pos = '## TODO buy milk\ndeadline:: 2026-12-08\n'.length
    const result = backspacePastProperties(source, pos)
    expect(result).toEqual({ changes: [], selection: '## TODO buy milk'.length })
  })

  it('falls through for an unparseable deadline so raw text stays normally editable', () => {
    const source = '## TODO buy milk\ndeadline:: someday\n'
    expect(backspacePastProperties(source, source.length)).toBeNull()
  })

  it('treats a hidden closed:: line like a hidden deadline:: line', () => {
    const source = '## DONE buy milk\nclosed:: 2026-12-08\n'
    const result = backspacePastProperties(source, source.length)
    expect(result).not.toBeNull()
    expect(applyEdits(source, result!.changes)).toBe('## DONE buy milk\nclosed:: 2026-12-08')
    expect(result!.selection).toBe('## DONE buy milk'.length)
  })

  it('refuses to merge a visible property into the hidden deadline above it', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\nid:: abc\nbody\n'
    const position = source.indexOf('id:: abc')

    const result = backspacePastProperties(source, position)
    expect(result).toEqual({ changes: [], selection: '## TODO buy milk'.length })
    expect(applyEdits(source, result!.changes)).toBe(source)
  })

  it('refuses to merge a visible property into a hidden closed:: line above it', () => {
    const source = '## DONE buy milk\nclosed:: 2026-12-08\nid:: abc\n'
    const position = source.indexOf('id:: abc')

    const result = backspacePastProperties(source, position)
    expect(result).toEqual({ changes: [], selection: '## DONE buy milk'.length })
    expect(applyEdits(source, result!.changes)).toBe(source)
  })

  it('still falls through at column 0 of a line below a visible property', () => {
    const source = '## TODO buy milk\nid:: abc\nbody\n'
    const position = source.indexOf('body')
    expect(backspacePastProperties(source, position)).toBeNull()
  })

  it('steps back to the visible property above a hidden deadline run', () => {
    const source = '## TODO buy milk\nid:: abc\ndeadline:: 2026-12-08\ntag:: foo\n'
    const position = source.indexOf('tag:: foo')

    expect(backspacePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'id:: abc')
    })
  })

  it('steps back past a run of collapsed lines to the visible property above it', () => {
    const source =
      '## DONE buy milk\nid:: abc\ndeadline:: 2026-12-08\nclosed:: 2026-12-09\ntag:: foo\n'
    const position = source.indexOf('tag:: foo')

    expect(backspacePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'id:: abc')
    })
  })
})

describe('deletePastProperties', () => {
  it('steps over a collapsed deadline instead of deleting the hidden line', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\nbody\n'
    const position = after(source, '## TODO buy milk')

    expect(deletePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'deadline:: 2026-12-08\n')
    })
  })

  it('steps over a collapsed deadline from the end of the visible property above it', () => {
    const source = '## TODO buy milk\nid:: abc\ndeadline:: 2026-12-08\nbody\n'
    const position = after(source, 'id:: abc')

    expect(deletePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'deadline:: 2026-12-08\n')
    })
  })

  it('steps over a collapsed closed:: line on a DONE task', () => {
    const source = '## DONE buy milk\nclosed:: 2026-12-08\nbody\n'
    const position = after(source, '## DONE buy milk')

    expect(deletePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'closed:: 2026-12-08\n')
    })
  })

  it('steps over adjacent collapsed deadline and closed lines together', () => {
    const source = '## DONE buy milk\ndeadline:: 2026-12-08\nclosed:: 2026-12-09\nbody\n'
    const position = after(source, '## DONE buy milk')

    expect(deletePastProperties(source, position)).toEqual({
      changes: [],
      selection: after(source, 'closed:: 2026-12-09\n')
    })
  })

  it('falls through when the next line is a visible property', () => {
    const source = '## TODO buy milk\nid:: abc\ndeadline:: 2026-12-08\nbody\n'
    const position = after(source, '## TODO buy milk')
    expect(deletePastProperties(source, position)).toBeNull()
  })

  it('falls through for an unparseable deadline so raw text stays normally editable', () => {
    const source = '## TODO buy milk\ndeadline:: someday\nbody\n'
    const position = after(source, '## TODO buy milk')
    expect(deletePastProperties(source, position)).toBeNull()
  })

  it('falls through for closed:: on a task that is not DONE', () => {
    const source = '## TODO buy milk\nclosed:: 2026-12-08\nbody\n'
    const position = after(source, '## TODO buy milk')
    expect(deletePastProperties(source, position)).toBeNull()
  })

  it('falls through away from the line above a collapsed property', () => {
    const source = '## TODO buy milk\ndeadline:: 2026-12-08\nbody\n'
    expect(deletePastProperties(source, after(source, '## TODO bu'))).toBeNull()
    expect(deletePastProperties(source, after(source, 'body'))).toBeNull()
  })

  it('keeps the caret at the heading end for a collapsed deadline at EOF without a newline', () => {
    const source = '## TODO Renew\ndeadline:: 2026-12-08'
    const position = after(source, '## TODO Renew')

    expect(deletePastProperties(source, position)).toEqual({ changes: [], selection: position })
  })

  it('keeps the caret at the heading end for a collapsed closed:: at EOF without a newline', () => {
    const source = '## DONE Renew\nclosed:: 2026-12-08'
    const position = after(source, '## DONE Renew')

    expect(deletePastProperties(source, position)).toEqual({ changes: [], selection: position })
  })

  it('keeps the caret at the heading end for adjacent collapsed lines at EOF without a newline', () => {
    const source = '## DONE Renew\ndeadline:: 2026-12-08\nclosed:: 2026-12-09'
    const position = after(source, '## DONE Renew')

    expect(deletePastProperties(source, position)).toEqual({ changes: [], selection: position })
  })

  it('keeps the caret on the visible property above a collapsed deadline at EOF', () => {
    const source = '## TODO Renew\nid:: abc\ndeadline:: 2026-12-08'
    const position = after(source, 'id:: abc')

    expect(deletePastProperties(source, position)).toEqual({ changes: [], selection: position })
  })
})

describe('readNodeDeadline', () => {
  it('finds the deadline in the property block and not body text', () => {
    const source = '## Task\ndeadline:: 2026-12-01\n\nbody deadline:: 1999-01-01\n'
    const [heading] = outlineHeadings(source)
    if (heading === undefined) throw new Error('missing heading')

    const deadline = readNodeDeadline(source, heading)
    expect(deadline).not.toBeNull()
    expect(source.slice(deadline!.valueFrom, deadline!.textEnd)).toBe('2026-12-01')

    const bodyOnly = '## Task\n\nbody deadline:: 1999-01-01\n'
    const [bodyHeading] = outlineHeadings(bodyOnly)
    if (bodyHeading === undefined) throw new Error('missing heading')
    expect(readNodeDeadline(bodyOnly, bodyHeading)).toBeNull()
  })
})
