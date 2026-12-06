import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const stylesheet = readFileSync(
  fileURLToPath(new URL('../../src/renderer/src/style.css', import.meta.url)),
  'utf8'
)

describe('editor typography', () => {
  it('is one config: 16 px, 1.5 line-height and a 55–80 character measure', () => {
    expect(stylesheet).toMatch(/font-size:\s*16px/)
    expect(stylesheet).toMatch(/line-height:\s*1\.5/)

    const measure = /--measure:\s*(\d+)ch/.exec(stylesheet)
    expect(measure).not.toBeNull()
    const characters = Number(measure?.[1])
    expect(characters).toBeGreaterThanOrEqual(55)
    expect(characters).toBeLessThanOrEqual(80)
  })

  it('uses no height animation, so a fold takes one frame', () => {
    expect(stylesheet).not.toMatch(/transition\s*:/)
    expect(stylesheet).not.toMatch(/@keyframes/)
  })
})
