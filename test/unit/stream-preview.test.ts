import { describe, expect, it } from 'vitest'
import { streamPreview } from '../../src/renderer/src/stream-preview'

// The suite runs on Pacific/Kiritimati (UTC+14), so a UTC day would already be
// yesterday here. Every expectation below is written in local terms.
const thursday = new Date(2026, 11, 10, 9, 0)

const source = [
  'before the first heading',
  '# Today in review',
  'preamble body',
  '## TODO Renew the domain',
  'deadline:: 2026-12-09',
  'id:: 7f3c1e2a',
  '### DONE Ship the cut',
  'closed:: 2026-12-08',
  'shipped body',
  '## Broken deadline',
  'deadline:: someday',
  ''
].join('\n')

function lines() {
  return streamPreview(source, thursday)
}

function heading(title: string) {
  const found = lines().find((line) => line.kind === 'heading' && line.text === title)
  if (found === undefined) throw new Error(`missing heading ${title}`)
  return found
}

describe('streamPreview', () => {
  it('derives headings with their dimmed hashes, level and depth', () => {
    const headings = lines().filter((line) => line.kind === 'heading')

    expect(headings.map((line) => [line.hashes, line.level, line.text])).toEqual([
      ['#', 1, 'Today in review'],
      ['##', 2, 'Renew the domain'],
      ['###', 3, 'Ship the cut'],
      ['##', 2, 'Broken deadline']
    ])
  })

  it('keeps preamble and body lines at their owning Node depth', () => {
    const preamble = lines().find((line) => line.text === 'before the first heading')
    expect(preamble).toMatchObject({ kind: 'body', level: 0 })

    const body = lines().find((line) => line.text === 'preamble body')
    expect(body).toMatchObject({ kind: 'body', level: 1 })

    const shipped = lines().find((line) => line.text === 'shipped body')
    expect(shipped).toMatchObject({ kind: 'body', level: 3 })

    const property = lines().find((line) => line.text === 'id:: 7f3c1e2a')
    expect(property).toMatchObject({ kind: 'body', level: 2 })
  })

  it('carries Task state so the Stream can draw badges and a DONE strike', () => {
    expect(heading('Renew the domain').state).toBe('TODO')
    expect(heading('Ship the cut').state).toBe('DONE')
    expect(heading('Broken deadline').state).toBeNull()
  })

  it('collapses a parseable deadline and closed day into chips, never raw lines', () => {
    expect(heading('Renew the domain').deadline).toEqual({
      kind: 'deadline',
      label: 'Overdue · Dec 9',
      overdue: true
    })
    expect(heading('Ship the cut').closed).toEqual({
      kind: 'closed',
      label: 'Closed Dec 8',
      overdue: false
    })

    expect(lines().some((line) => line.text.startsWith('deadline:: 2026'))).toBe(false)
    expect(lines().some((line) => line.text.startsWith('closed:: 2026'))).toBe(false)
  })

  it('keeps an unparseable deadline as a raw invalid line', () => {
    const raw = lines().find((line) => line.text === 'deadline:: someday')
    expect(raw).toMatchObject({ kind: 'body', level: 2, invalid: true })
    expect(heading('Broken deadline').deadline).toBeNull()
  })

  it('leaves a blank Daily Document without lines', () => {
    expect(streamPreview('', thursday)).toEqual([])
    expect(streamPreview('\n\n', thursday)).toEqual([])
  })
})
