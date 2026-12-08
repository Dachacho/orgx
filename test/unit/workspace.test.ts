import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConfigStore, formatDay, resolveDailyDocument } from '../../src/main/workspace'

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orgx-workspace-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('formatDay', () => {
  it('runs in a zone where the local day and the UTC day differ', () => {
    // Guard for the suite itself: at UTC+14 a midday-agnostic implementation
    // cannot accidentally look correct.
    expect(new Date(2026, 11, 7, 0, 30, 0).getTimezoneOffset()).toBe(-840)
  })

  it('formats the local calendar day, zero-padded', () => {
    expect(formatDay(new Date(2026, 0, 5, 9, 0, 0))).toBe('2026-01-05')
    expect(formatDay(new Date(2026, 11, 7, 0, 0, 0))).toBe('2026-12-07')
  })

  it('uses the day the writer is living in, not the UTC day', () => {
    // 00:30 and 23:30 local on the same date must both report that date.
    expect(formatDay(new Date(2026, 11, 7, 0, 30, 0))).toBe('2026-12-07')
    expect(formatDay(new Date(2026, 11, 7, 23, 30, 0))).toBe('2026-12-07')
  })

  it('rolls over exactly at local midnight', () => {
    expect(formatDay(new Date(2026, 11, 7, 23, 59, 59))).toBe('2026-12-07')
    expect(formatDay(new Date(2026, 11, 8, 0, 0, 0))).toBe('2026-12-08')
  })
})

describe('resolveDailyDocument', () => {
  it('puts YYYY-MM-DD.md at the workspace root', () => {
    expect(resolveDailyDocument('/tmp/ws', new Date(2026, 11, 7, 12, 0, 0))).toBe(
      '/tmp/ws/2026-12-07.md'
    )
  })

  it('tolerates a trailing slash on the workspace root', () => {
    expect(resolveDailyDocument('/tmp/ws/', new Date(2026, 11, 7, 12, 0, 0))).toBe(
      '/tmp/ws/2026-12-07.md'
    )
  })
})

describe('createConfigStore', () => {
  const configFile = () => join(root, 'app-config', 'config.json')

  it('reads null when no workspace has been chosen yet', () => {
    expect(createConfigStore(configFile()).read()).toBeNull()
  })

  it('round-trips a workspace path', () => {
    const store = createConfigStore(configFile())
    store.write('/tmp/notes')
    expect(store.read()).toBe('/tmp/notes')
    expect(createConfigStore(configFile()).read()).toBe('/tmp/notes')
  })

  it('stores the path as JSON outside the workspace', () => {
    const workspace = join(root, 'workspace')
    mkdirSync(workspace)
    const store = createConfigStore(configFile())

    store.write(workspace)

    expect(JSON.parse(readFileSync(configFile(), 'utf8'))).toEqual({ workspacePath: workspace })
    expect(readdirSync(workspace)).toEqual([])
  })

  it('treats unreadable or malformed config as "no workspace" instead of crashing', () => {
    mkdirSync(join(root, 'app-config'))
    for (const bad of ['not json', '{}', '{"workspacePath": 42}', 'null']) {
      writeFileSync(configFile(), bad)
      expect(createConfigStore(configFile()).read()).toBeNull()
    }
  })

  it('clears the remembered workspace', () => {
    const store = createConfigStore(configFile())
    store.write('/tmp/notes')
    store.clear()
    expect(store.read()).toBeNull()
  })

  it('remembers which Workspaces have already been welcomed', () => {
    const store = createConfigStore(configFile())

    expect(store.isWelcomed('/tmp/notes')).toBe(false)
    store.markWelcomed('/tmp/notes')

    expect(store.isWelcomed('/tmp/notes')).toBe(true)
    expect(store.isWelcomed('/tmp/other')).toBe(false)
    expect(createConfigStore(configFile()).isWelcomed('/tmp/notes')).toBe(true)
  })

  it('keeps the remembered workspace and the welcomed list together', () => {
    const store = createConfigStore(configFile())
    store.markWelcomed('/tmp/old')
    store.write('/tmp/notes')

    expect(store.read()).toBe('/tmp/notes')
    expect(store.isWelcomed('/tmp/old')).toBe(true)
    const raw = JSON.parse(readFileSync(configFile(), 'utf8')) as Record<string, unknown>
    expect(raw).toEqual({
      workspacePath: '/tmp/notes',
      welcomedWorkspaces: ['/tmp/old']
    })
  })

  it('commits a write through a sibling temp file, leaving no temp behind', () => {
    const store = createConfigStore(configFile())

    store.write('/tmp/notes')

    // Exactly the config file, not `config.json.tmp` beside it.
    expect(readdirSync(join(root, 'app-config'))).toEqual(['config.json'])
    expect(JSON.parse(readFileSync(configFile(), 'utf8'))).toEqual({ workspacePath: '/tmp/notes' })
  })

  it('an overwrite swaps in the new value, still with no temp file', () => {
    const store = createConfigStore(configFile())
    store.write('/tmp/first')

    store.write('/tmp/second')

    expect(store.read()).toBe('/tmp/second')
    expect(readdirSync(join(root, 'app-config'))).toEqual(['config.json'])
  })

  it('removes its temp file when the rename fails', () => {
    const store = createConfigStore(configFile())
    // A directory in the config's place makes the final rename fail after the
    // temp file has been written.
    mkdirSync(configFile(), { recursive: true })

    expect(() => store.write('/tmp/notes')).toThrow()

    expect(readdirSync(join(root, 'app-config'))).toEqual(['config.json'])
  })

  // A read-only parent refuses the temp write; the old config must survive
  // intact rather than being truncated in place. Root ignores the mode bits.
  it.skipIf(process.getuid?.() === 0)(
    'a failed write throws and leaves the previous config valid',
    () => {
      const store = createConfigStore(configFile())
      store.write('/tmp/old')
      const directory = join(root, 'app-config')
      chmodSync(directory, 0o555)

      try {
        expect(() => store.write('/tmp/new')).toThrow()
        expect(store.read()).toBe('/tmp/old')
        expect(JSON.parse(readFileSync(configFile(), 'utf8'))).toEqual({
          workspacePath: '/tmp/old'
        })
        expect(readdirSync(directory)).toEqual(['config.json'])
      } finally {
        chmodSync(directory, 0o755)
      }
    }
  )
})
