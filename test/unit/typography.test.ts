import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const stylesheet = readFileSync(
  fileURLToPath(new URL('../../src/renderer/src/style.css', import.meta.url)),
  'utf8'
)

describe('editor typography', () => {
  it('is one config: 16 px, 1.5 line-height and a 55–80 character measure', () => {
    expect(stylesheet.match(/font-size:\s*16px/g)).toHaveLength(1)
    expect(stylesheet.match(/line-height:\s*1\.5/g)).toHaveLength(1)

    const measures = [...stylesheet.matchAll(/--measure:\s*(\d+)ch/g)]
    expect(measures).toHaveLength(1)
    const characters = Number(measures[0]?.[1])
    expect(characters).toBeGreaterThanOrEqual(55)
    expect(characters).toBeLessThanOrEqual(80)
  })

  it('uses no height animation, so a fold takes one frame', () => {
    expect(stylesheet).not.toMatch(/transition\s*:/)
    expect(stylesheet).not.toMatch(/@keyframes/)
  })
})
