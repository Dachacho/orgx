import { expect, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import {
  test,
  FAST_POLL,
  open,
  readTextOrEmpty,
  todayFile,
  type Harness
} from './support'

/**
 * A rendered line with the left edge of its first visible character. Measuring
 * the first character (not the line box) is what proves the *text* steps
 * inward: padding lives inside the line box, so the box alone would not move.
 */
interface MeasuredLine {
  text: string
  left: number
  depth: string | null
  classes: string
}

function measure(window: Page): Promise<MeasuredLine[]> {
  return window.evaluate(() => {
    const firstTextLeft = (line: Element): number => {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode()
      while (node !== null && (node.textContent ?? '').trim() === '') node = walker.nextNode()
      if (node === null) return Number.NaN

      const text = node.textContent ?? ''
      const start = Math.max(0, text.search(/\S/))
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, start + 1)
      return range.getBoundingClientRect().left
    }

    return [...document.querySelectorAll('#editor .cm-line')].map((line) => ({
      text: line.textContent ?? '',
      left: firstTextLeft(line),
      depth: line.getAttribute('data-outline-depth'),
      classes: line.className
    }))
  })
}

function row(lines: MeasuredLine[], prefix: string): MeasuredLine {
  const match = lines.find((line) => line.text.startsWith(prefix))
  if (match === undefined) throw new Error(`no line starts with ${prefix}`)
  return match
}

async function start(box: Harness, source: string): Promise<{ app: Awaited<ReturnType<typeof open>>['app']; window: Page }> {
  writeFileSync(todayFile(box.workspace), source, 'utf8')
  return open(box)
}

const NESTED = [
  'preamble note',
  '# One',
  'one body',
  '## Two',
  'two body',
  '### Three',
  'three body',
  'id:: abc',
  '#### Four',
  'four body',
  '##### Five',
  'five body',
  '###### Six',
  'six body',
  ''
].join('\n')

test('nested Nodes step inward and body/Property lines sit under their Node', async ({ box }) => {
  const { app, window } = await start(box, NESTED)

  const lines = await measure(window)
  const base = row(lines, 'preamble note').left
  const h1 = row(lines, '# One')
  const h2 = row(lines, '## Two')
  const h3 = row(lines, '### Three')
  const h4 = row(lines, '#### Four')
  const h5 = row(lines, '##### Five')
  const h6 = row(lines, '###### Six')

  // Preamble keeps the base left margin; level 1 sits at that same edge and
  // every deeper heading steps strictly rightward.
  expect(row(lines, 'preamble note').depth).toBeNull()
  expect(h1.left).toBeCloseTo(base, 0)
  expect(h2.left).toBeGreaterThan(h1.left + 8)
  expect(h3.left).toBeGreaterThan(h2.left + 8)
  expect(h4.left).toBeGreaterThan(h3.left + 8)
  expect(h5.left).toBeGreaterThan(h4.left + 8)
  expect(h6.left).toBeGreaterThan(h5.left + 8)

  // Depth rides on the line, not in the buffer.
  expect(
    [h1, h2, h3, h4, h5, h6].map((line) => line.depth)
  ).toEqual(['1', '2', '3', '4', '5', '6'])
  expect(h1.classes).toContain('cm-outline-heading cm-outline-level-1')
  expect(h1.classes).toContain('cm-outline-depth-1')

  // Body and a visible Property line align inside their owning Node: right of
  // the parent heading, left of the child heading.
  const body1 = row(lines, 'one body')
  const body2 = row(lines, 'two body')
  const body3 = row(lines, 'three body')
  const property = row(lines, 'id:: abc')
  const body4 = row(lines, 'four body')

  expect(body1.left).toBeGreaterThan(h1.left)
  expect(body1.left).toBeLessThan(h2.left)
  expect(body2.left).toBeGreaterThan(h2.left)
  expect(body2.left).toBeLessThan(h3.left)
  expect(body3.left).toBeGreaterThan(h3.left)
  expect(body3.left).toBeLessThan(h4.left)
  expect(property.left).toBeCloseTo(body3.left, 0)
  expect(body4.left).toBeGreaterThan(h4.left)
  expect(body4.left).toBeLessThan(h5.left)

  expect(body1.depth).toBe('1')
  expect(body2.depth).toBe('2')
  expect(property.depth).toBe('3')
  expect(property.classes).toContain('cm-outline-body cm-outline-depth-3')

  // Deep levels still fit inside the measure.
  const contentRight = await window
    .locator('#editor .cm-content')
    .evaluate((element) => element.getBoundingClientRect().right)
  expect(h6.left).toBeLessThan(contentRight)

  // Indentation is presentation only: no transition, no buffer rewrite.
  const transition = await window
    .locator('#editor .cm-line', { hasText: '# One' })
    .evaluate((element) => getComputedStyle(element).transitionDuration)
  expect(transition).toBe('0s')
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(NESTED)

  await app.close()
})

test('Tab and Shift+Tab move a Node and its body inward and back in 0 ms', async ({ box }) => {
  const source = '# One\none body\n## A\na body\n## B\nb body\n'
  const { app, window } = await start(box, source)

  const before = await measure(window)
  const bBefore = row(before, '## B')
  const bodyBefore = row(before, 'b body')

  await window.locator('#editor .cm-line').filter({ hasText: /^## B/ }).click()
  await window.keyboard.press('End')
  await window.keyboard.press('Tab')

  await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toContain('### B')
  const demoted = await measure(window)
  const bDemoted = row(demoted, '### B')
  const bodyDemoted = row(demoted, 'b body')
  expect(bDemoted.left).toBeGreaterThan(bBefore.left + 8)
  expect(bodyDemoted.left).toBeGreaterThan(bodyBefore.left + 8)
  expect(bDemoted.depth).toBe('3')
  expect(bodyDemoted.depth).toBe('3')

  await window.keyboard.press('Shift+Tab')
  await expect.poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL).toBe(source)

  const restored = await measure(window)
  expect(row(restored, '## B').left).toBeCloseTo(bBefore.left, 0)
  expect(row(restored, 'b body').left).toBeCloseTo(bodyBefore.left, 0)

  // Byte for byte: the indentation never became leading spaces on disk.
  expect(readTextOrEmpty(todayFile(box.workspace))).not.toMatch(/^\s+#/m)

  await app.close()
})

test('fold markers, folded placeholders, DONE badges and deadline chips stay clean at depth', async ({ box }) => {
  const source = '# DONE Ship it\ndeadline:: 2026-12-01\nshipping body\n## Child\nchild body\n'
  const { app, window } = await start(box, source)

  const heading = row(await measure(window), '# DONE Ship it')
  const badge = window.locator('#editor .state-badge[data-state="DONE"]')
  const chip = window.locator('#editor .deadline-chip')
  await expect(badge).toBeVisible()
  await expect(chip).toBeVisible()

  // The badge and chip sit inside the indented heading, not out in the rail.
  for (const part of [badge, chip]) {
    const box = await part.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThan(heading.left)
  }

  // Fold chevrons keep a 24×24 hit target at every depth.
  const markers = window.locator('#editor .cm-foldGutter .fold-marker:visible')
  await expect(markers).toHaveCount(2)
  for (let index = 0; index < 2; index += 1) {
    const box = await markers.nth(index).boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThanOrEqual(24)
    expect(box!.height).toBeGreaterThanOrEqual(24)
  }

  await markers.nth(0).click()
  const placeholder = window.locator('#editor .cm-foldPlaceholder')
  await expect(placeholder).toBeVisible()
  const placeholderBox = await placeholder.boundingBox()
  expect(placeholderBox).not.toBeNull()
  expect(placeholderBox!.x).toBeGreaterThan(heading.left)

  await markers.nth(0).click()
  await expect(placeholder).toHaveCount(0)
  await expect.poll(async () => (await measure(window)).length).toBe(5)

  // Every fold chevron sits vertically centered on its heading's `#` hashes,
  // not floating up in the asymmetric padding-top above the heading.
  const alignment = await window.evaluate(() => {
    const marker = document.querySelector('#editor .cm-foldGutter .fold-marker')
    const hash = document.querySelector('#editor .cm-outline-level-1 .cm-outline-hashes')
    if (marker === null || hash === null) return null
    const markerRect = marker.getBoundingClientRect()
    const hashRect = hash.getBoundingClientRect()
    return Math.abs(
      markerRect.top + markerRect.height / 2 - (hashRect.top + hashRect.height / 2)
    )
  })
  expect(alignment).not.toBeNull()
  expect(alignment!).toBeLessThanOrEqual(3)

  // Moving the caret onto the Task heading reveals the raw `.cm-state-token`
  // inside its own pill box (never shifted left by negative text-indent).
  await window.locator('#editor .cm-outline-done-title').click()
  const token = window.locator('#editor .cm-state-token')
  await expect(token).toBeVisible()
  const tokenBounds = await window.evaluate(() => {
    const el = document.querySelector('#editor .cm-state-token')
    if (el === null || el.firstChild === null) return null
    const box = el.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(el.firstChild)
    const text = range.getBoundingClientRect()
    return { boxLeft: box.left, textLeft: text.left, boxRight: box.right, textRight: text.right }
  })
  expect(tokenBounds).not.toBeNull()
  expect(tokenBounds!.textLeft).toBeGreaterThanOrEqual(tokenBounds!.boxLeft)
  expect(tokenBounds!.textRight).toBeLessThanOrEqual(tokenBounds!.boxRight)

  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(source)

  await app.close()
})
