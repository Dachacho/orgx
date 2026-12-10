import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const stylesheet = readFileSync(
  fileURLToPath(new URL('../../src/renderer/src/style.css', import.meta.url)),
  'utf8'
)

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(stylesheet)?.[1] ?? ''
}

/** `html, body {}` and `body {}` are separate rules; take the typographic one. */
function bodyRule(): string {
  const rules = [...stylesheet.matchAll(/(?:^|\n)\s*body\s*\{([\s\S]*?)\n\}/g)].map(
    (match) => match[1] ?? ''
  )
  return rules.find((text) => text.includes('font-family')) ?? ''
}

describe('Cozy Mono typography', () => {
  it('is one native monospace config: 14–15 px, 1.6 line-height and a 55–80 character measure', () => {
    const body = bodyRule()
    expect(body).toMatch(
      /font-family:\s*ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, monospace/
    )

    const sizes = [...body.matchAll(/font-size:\s*(\d+)px/g)]
    expect(sizes).toHaveLength(1)
    const size = Number(sizes[0]?.[1])
    expect(size).toBeGreaterThanOrEqual(14)
    expect(size).toBeLessThanOrEqual(15)

    expect(body).toMatch(/line-height:\s*1\.6/)
    expect(body).toMatch(/font-variant-numeric:\s*tabular-nums/)

    const measures = [...stylesheet.matchAll(/--measure:\s*(\d+)ch/g)]
    expect(measures).toHaveLength(1)
    const characters = Number(measures[0]?.[1])
    expect(characters).toBeGreaterThanOrEqual(55)
    expect(characters).toBeLessThanOrEqual(80)
  })

  it('loads zero web fonts', () => {
    expect(stylesheet).not.toMatch(/@font-face/)
    expect(stylesheet).not.toMatch(/fonts\.googleapis|fonts\.gstatic/)
    expect(stylesheet).not.toMatch(/https?:\/\/[^)]*\.(?:woff2?|ttf|otf)/)
  })
})

describe('motion invariants', () => {
  it('never animates typing or folding paths with transitions', () => {
    expect(stylesheet).not.toMatch(/transition\s*:/)

    const overlayFrames = stylesheet.match(/@keyframes overlay-in \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(overlayFrames).toContain('opacity')
    expect(overlayFrames).toContain('transform')
    expect(overlayFrames).not.toMatch(/(?:height|width|margin|padding):/)
  })

  it('gives the check-off confirmation one quiet 180–420 ms beat', () => {
    const pulse = rule('.focus-task-just-done')
    const tick = rule('.focus-task-just-done .focus-check svg path')

    const pulseMs = Number(/animation:\s*focus-pulse\s*(\d+)ms/.exec(pulse)?.[1])
    const tickMs = Number(/animation:\s*focus-tick\s*(\d+)ms/.exec(tick)?.[1])
    expect(pulseMs).toBeGreaterThanOrEqual(180)
    expect(pulseMs).toBeLessThanOrEqual(420)
    expect(tickMs).toBeGreaterThanOrEqual(180)
    expect(tickMs).toBeLessThanOrEqual(420)
  })

  it('drops the confirmation beat to 0 ms under prefers-reduced-motion', () => {
    const reduced = stylesheet.match(
      /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/
    )?.[1]
    expect(reduced).toBeDefined()
    expect(reduced).toMatch(/\.focus-task-just-done/)
    expect(reduced).toMatch(/animation:\s*none/)
    expect(reduced).toMatch(/animation-duration:\s*0ms/)
  })
})
