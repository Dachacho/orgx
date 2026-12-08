import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ensureWelcomeDocument, WELCOME_FILENAME, welcomeText } from '../../src/main/welcome'
import { createConfigStore } from '../../src/main/workspace'

const roots: string[] = []

function sandbox(): { workspace: string; configFile: string } {
  const root = mkdtempSync(join(tmpdir(), 'orgx-welcome-'))
  roots.push(root)
  const workspace = join(root, 'workspace')
  mkdirSync(workspace)
  return {
    workspace,
    configFile: join(root, 'user-data', 'config.json')
  }
}

function ensure(workspace: string, configFile: string, firstLaunch = true): boolean {
  return ensureWelcomeDocument(createConfigStore(configFile), workspace, { firstLaunch })
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('welcomeText', () => {
  it('is a real outline: a heading with two child Nodes, a dated TODO and a Link', () => {
    const text = welcomeText(new Date(2026, 11, 8, 9, 0, 0))

    expect(text).toMatch(/^# Welcome to orgx$/m)
    expect(text.match(/^## /gm)).toHaveLength(2)
    expect(text).toContain('## TODO Try a Task')
    expect(text).toMatch(/^deadline:: 2026-12-15$/m)
    expect(text).toContain('[[welcome#Try a Task]]')
  })

  it('names Quick Capture and the Switcher on one body line', () => {
    const text = welcomeText(new Date(2026, 11, 8))
    const hint = text.split('\n').find((line) => line.includes('⌘N'))

    expect(hint).toBeDefined()
    expect(hint).toContain('⌘K')
  })
})

describe('ensureWelcomeDocument', () => {
  it('creates welcome.md on the first launch of an empty Workspace', () => {
    const { workspace, configFile } = sandbox()

    expect(ensure(workspace, configFile)).toBe(true)

    const file = join(workspace, WELCOME_FILENAME)
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf8')).toBe(welcomeText(new Date()))
    expect(createConfigStore(configFile).isWelcomed(workspace)).toBe(true)
  })

  it('never recreates welcome.md after the user deletes it', () => {
    const { workspace, configFile } = sandbox()
    ensure(workspace, configFile)

    rmSync(join(workspace, WELCOME_FILENAME))

    expect(ensure(workspace, configFile)).toBe(false)
    expect(existsSync(join(workspace, WELCOME_FILENAME))).toBe(false)
  })

  it('leaves a Workspace that already has Documents alone', () => {
    const { workspace, configFile } = sandbox()
    writeFileSync(join(workspace, 'Notes.md'), '# Notes\n', 'utf8')

    expect(ensure(workspace, configFile)).toBe(false)
    expect(existsSync(join(workspace, WELCOME_FILENAME))).toBe(false)
    expect(createConfigStore(configFile).isWelcomed(workspace)).toBe(true)
  })

  it('is a no-op for a returning user on a later launch', () => {
    const { workspace, configFile } = sandbox()

    expect(ensure(workspace, configFile, false)).toBe(false)
    expect(existsSync(join(workspace, WELCOME_FILENAME))).toBe(false)
  })

  it('keeps the welcomed state outside the Workspace', () => {
    const { workspace, configFile } = sandbox()
    ensure(workspace, configFile)

    const raw = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>
    expect(raw.welcomedWorkspaces).toEqual([workspace])
    expect(readFileSync(join(workspace, WELCOME_FILENAME), 'utf8')).not.toContain('welcomed')
  })
})

describe('ensureWelcomeDocument symlink safety', () => {
  it('never writes through a welcome.md symlink to a file outside the Workspace', () => {
    const { workspace, configFile } = sandbox()
    const outside = join(workspace, '..', 'outside.md')
    writeFileSync(outside, '# Keep me\n', 'utf8')
    symlinkSync(outside, join(workspace, WELCOME_FILENAME))

    expect(ensure(workspace, configFile)).toBe(false)

    expect(readFileSync(outside, 'utf8')).toBe('# Keep me\n')
    expect(createConfigStore(configFile).isWelcomed(workspace)).toBe(true)
  })

  it('does not treat a symlink to another .md as an existing Document', () => {
    const { workspace, configFile } = sandbox()
    const outside = join(workspace, '..', 'target.md')
    writeFileSync(outside, '# Target\n', 'utf8')
    symlinkSync(outside, join(workspace, 'alias.md'))

    // The symlink is not a writable Document of this Workspace, so a cold
    // Workspace still earns its welcome — without touching the target.
    expect(ensure(workspace, configFile)).toBe(true)
    expect(readFileSync(join(workspace, WELCOME_FILENAME), 'utf8')).toBe(welcomeText(new Date()))
    expect(readFileSync(outside, 'utf8')).toBe('# Target\n')
  })

  it('still creates welcome.md in a normal cold Workspace', () => {
    const { workspace, configFile } = sandbox()

    expect(ensure(workspace, configFile)).toBe(true)

    expect(existsSync(join(workspace, WELCOME_FILENAME))).toBe(true)
  })
})
