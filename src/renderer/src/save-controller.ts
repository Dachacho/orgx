import type {
  DocumentSaved,
  DocumentSnapshot,
  DocumentStamp,
  DocumentWriteResult,
  OrgxApi
} from '../../shared/api'
import { externalChange } from './external-edit'
import { createSaveScheduler, type SaveScheduler } from './save-scheduler'

/** What the Reveal line says about saving. */
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saved' }
  | { kind: 'error'; reason: string }

export interface SaveConflict {
  disk: DocumentSnapshot
}

export interface SaveControllerOptions {
  api: Pick<OrgxApi, 'write' | 'readDocument' | 'saveCopy' | 'flushWrite'>
  documentPath: string
  /** The stamp of the bytes the editor was opened with. */
  initialStamp: DocumentStamp
  /** The buffer right now. */
  getText: () => string
  onState: (state: SaveState) => void
  /** A conflict appeared (non-null) or was resolved (null). */
  onConflict: (conflict: SaveConflict | null) => void
  /** Replace the buffer after the disk was reloaded. */
  onReload: (text: string) => void
  /** Called after `Save as copy` retargets the live session to the new path. */
  onSavedCopy?: (documentPath: string) => void
  debounceMs?: number
  maxWaitMs?: number
}

export interface SaveController {
  /** A buffer edit; marks the Document dirty and schedules a write. */
  touch(): void
  /**
   * The explicit flush seam: blur, window close, and the future Document
   * switch all call this before the path or the buffer changes.
   */
  flush(): void
  /**
   * Wait until the buffer is safely on disk before changing Document. Returns
   * false with a reason when a conflict or write failure makes that unsafe.
   */
  flushNow(): Promise<{ ok: true } | { ok: false; reason: string }>
  /** The synchronous close path. Never clobbers an external edit. */
  flushSync(): void
  /** Compare the buffer's stamp with the disk; reload or raise the banner. */
  checkExternal(): Promise<void>
  reloadFromDisk(): Promise<void>
  saveAsCopy(): Promise<void>
  documentPath(): string
  isDirty(): boolean
  isConflicted(): boolean
  /** Cancel timers without writing, for a Document switch that reads first. */
  cancel(): void
  /**
   * Adopt bytes another view just wrote (the Agenda's State toggle). The stamp
   * moves with the disk so returning to the editor cannot manufacture a false
   * external-edit conflict.
   */
  adoptDisk(stamp: DocumentStamp): void
}

const IPC_WRAPPER = /^Error invoking remote method '[^']+': (?:Error: )?/

/** The one explanation for a buffer that cannot be written over moved disk. */
export const CONFLICT_REASON = 'This Document changed on disk. Reload or save a copy first.'

/**
 * The Reveal line's explanation when Reload would erase the only copy: the
 * Document is gone from disk, so the buffer is the only place its words live.
 */
export const REMOVED_REASON = 'the file was removed on disk; save a copy'

const SHA256_INITIAL = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
])

const SHA256_ROUND = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
])

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits))
}

/**
 * The renderer's copy of main's `contentHash` (`src/main/atomic-save.ts`): the
 * SHA-256 of the exact bytes, hex. The save controller needs it to name the
 * stamp its own in-flight write will leave on disk before the reply arrives.
 */
export function contentHash(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const length = bytes.length
  const paddedLength = Math.ceil((length + 9) / 64) * 64
  const padded = new Uint8Array(paddedLength)
  padded.set(bytes)
  padded[length] = 0x80

  const view = new DataView(padded.buffer)
  const bitLength = length * 8
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x1_0000_0000))
  view.setUint32(paddedLength - 4, bitLength % 0x1_0000_0000)

  const state = new Uint32Array(SHA256_INITIAL)
  const schedule = new Uint32Array(64)

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      schedule[index] = view.getUint32(offset + index * 4)
    }
    for (let index = 16; index < 64; index += 1) {
      const low = schedule[index - 15]!
      const high = schedule[index - 2]!
      const s0 = rotateRight(low, 7) ^ rotateRight(low, 18) ^ (low >>> 3)
      const s1 = rotateRight(high, 17) ^ rotateRight(high, 19) ^ (high >>> 10)
      schedule[index] = (schedule[index - 16]! + s0 + schedule[index - 7]! + s1) >>> 0
    }

    let a = state[0]!
    let b = state[1]!
    let c = state[2]!
    let d = state[3]!
    let e = state[4]!
    let f = state[5]!
    let g = state[6]!
    let h = state[7]!

    for (let index = 0; index < 64; index += 1) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const choice = (e & f) ^ (~e & g)
      const temp1 = (h + s1 + choice + SHA256_ROUND[index]! + schedule[index]!) >>> 0
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (s0 + majority) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    state[0] = (state[0]! + a) >>> 0
    state[1] = (state[1]! + b) >>> 0
    state[2] = (state[2]! + c) >>> 0
    state[3] = (state[3]! + d) >>> 0
    state[4] = (state[4]! + e) >>> 0
    state[5] = (state[5]! + f) >>> 0
    state[6] = (state[6]! + g) >>> 0
    state[7] = (state[7]! + h) >>> 0
  }

  let hex = ''
  for (const word of state) hex += word.toString(16).padStart(8, '0')
  return hex
}

export function reasonOf(error: unknown): string {
  if (error instanceof Error) {
    const cleaned = error.message.replace(IPC_WRAPPER, '').trim()
    if (cleaned !== '') return cleaned
  }
  return 'the write failed'
}

function stampOf(document: DocumentStamp): DocumentStamp {
  return { exists: document.exists, mtimeMs: document.mtimeMs, hash: document.hash }
}

/**
 * The stamp a file holding `text` will carry once main has written it. The
 * mtime is unknown until the write lands; `stampsMatch` decides on the hash.
 */
function stampOfText(text: string): DocumentStamp {
  return { exists: true, mtimeMs: null, hash: contentHash(text) }
}

function isSaved(result: DocumentWriteResult): result is DocumentSaved {
  return result.kind === 'saved'
}

/**
 * Owns the save loop: dirty tracking, the debounce clock, conflict state and
 * the two recovery actions. It talks to the editor through `getText` and
 * `onReload`, so the whole loop can be exercised without CodeMirror.
 */
export function createSaveController(options: SaveControllerOptions): SaveController {
  let path = options.documentPath
  let stamp = stampOf(options.initialStamp)
  let dirty = false
  let conflict: SaveConflict | null = null
  let saving = false
  let queued = false
  /**
   * Bumped whenever a newer write wins the buffer. A reply that started
   * before that (a flush at quit, a reload, another view's adopt) must not
   * adopt its now-stale stamp.
   */
  let epoch = 0
  /** The text handed to the in-flight write, so a close need not repeat it. */
  let inFlightText: string | null = null
  let inFlight: Promise<void> | null = null
  let lastError: string | null = null

  const scheduler: SaveScheduler = createSaveScheduler({
    save: () => {
      void saveNow()
    },
    ...(options.debounceMs === undefined ? {} : { debounceMs: options.debounceMs }),
    ...(options.maxWaitMs === undefined ? {} : { maxWaitMs: options.maxWaitMs })
  })

  function adopt(result: DocumentSaved): void {
    path = result.documentPath
    stamp = stampOf(result)
    lastError = null
  }

  function saveNow(): Promise<void> {
    if (conflict !== null) return Promise.resolve()
    if (saving) {
      queued = true
      return inFlight ?? Promise.resolve()
    }

    const text = options.getText()
    saving = true
    inFlightText = text
    const started = epoch

    const run = (async () => {
      try {
        const result = await options.api.write(path, text, stamp)
        // A newer write took the buffer while this one was out; its bytes and
        // stamp are the truth, so adopting this reply would rewind them.
        if (started !== epoch) return
        if (!isSaved(result)) {
          dirty = true
          conflict = { disk: result.disk }
          options.onConflict(conflict)
          return
        }

        adopt(result)
        if (options.getText() === text) {
          dirty = false
          options.onState({ kind: 'saved' })
        }
      } catch (error) {
        if (started !== epoch) return
        dirty = true
        lastError = reasonOf(error)
        options.onState({ kind: 'error', reason: lastError })
      } finally {
        saving = false
        inFlightText = null
        inFlight = null
        if (queued) {
          queued = false
          void saveNow()
        }
      }
    })()

    inFlight = run
    return run
  }

  /** Wait for every in-flight and queued write of the current buffer to settle. */
  async function settle(): Promise<void> {
    while (saving || inFlight !== null) {
      const current = inFlight
      if (current !== null) await current
      else break
    }
  }

  return {
    touch() {
      dirty = true
      scheduler.edit()
    },

    flush() {
      if (conflict !== null) return
      if (scheduler.hasPending()) {
        scheduler.flush()
        return
      }
      if (dirty && !saving) void saveNow()
    },

    async flushNow() {
      scheduler.cancel()
      await settle()

      if (conflict !== null) {
        return {
          ok: false,
          reason: CONFLICT_REASON
        }
      }

      if (dirty || lastError !== null) {
        await saveNow()
        await settle()
      }

      if (conflict !== null) {
        return {
          ok: false,
          reason: CONFLICT_REASON
        }
      }
      if (lastError !== null) return { ok: false, reason: lastError }

      return { ok: true }
    },

    flushSync() {
      // Flush both dirty edits and unresolved conflicts: `flushDocument` writes
      // a conflict copy when disk moved, so quitting never drops the buffer.
      if (!dirty && conflict === null) return

      // The asynchronous write already carries these exact bytes and will
      // finish before the window is gone; repeating it would compare the new
      // disk against the old stamp and manufacture a conflict copy.
      const text = options.getText()
      if (saving && inFlightText === text) return

      try {
        // Main handles the earlier write synchronously, so the disk already
        // holds `inFlightText` and its stamp is that text's hash. Using the
        // pre-flight stamp here would read our own write as an external edit
        // and write a bogus conflict copy; a genuine external edit still fails
        // this comparison and keeps its copy.
        const expected = saving && inFlightText !== null ? stampOfText(inFlightText) : stamp
        const flushed = options.api.flushWrite(path, text, expected)
        if (isSaved(flushed)) {
          epoch += 1
          adopt(flushed)
          dirty = false
          // The conflict copy (or a clean write) is now on disk. Clearing the
          // conflict makes the second close hook (`pagehide` after
          // `beforeunload`) a no-op instead of a redundant sync IPC.
          conflict = null
        }
      } catch {
        // The window is going away; a failed synchronous write cannot be
        // retried, and the next launch reads the file that is actually there.
      }
    },

    async checkExternal() {
      if (saving) return

      let disk: DocumentSnapshot
      try {
        disk = await options.api.readDocument(path)
      } catch {
        return
      }

      const verdict = externalChange(stamp, disk, dirty)
      if (verdict === 'unchanged') {
        // A touch is not an edit; keep the fresh mtime so the comparison stays
        // cheap without treating the file as changed.
        stamp = stampOf(disk)
        return
      }

      if (verdict === 'reload') {
        options.onReload(disk.text)
        stamp = stampOf(disk)
        dirty = false
        conflict = null
        lastError = null
        options.onConflict(null)
        options.onState({ kind: 'saved' })
        return
      }

      conflict = { disk }
      options.onConflict(conflict)
    },

    async reloadFromDisk() {
      let disk: DocumentSnapshot
      try {
        disk = await options.api.readDocument(path)
      } catch (error) {
        options.onState({ kind: 'error', reason: reasonOf(error) })
        return
      }

      if (!disk.exists) {
        // The file is gone. Adopting the empty read would replace the only
        // remaining copy of these words with nothing, so keep the buffer, keep
        // the banner up, and say what to do instead. If a "changed on disk"
        // banner was already showing, switch it to the removal wording now.
        dirty = true
        conflict = { disk }
        options.onConflict(conflict)
        options.onState({ kind: 'error', reason: REMOVED_REASON })
        return
      }

      epoch += 1
      options.onReload(disk.text)
      stamp = stampOf(disk)
      dirty = false
      conflict = null
      lastError = null
      options.onConflict(null)
      options.onState({ kind: 'saved' })
    },

    async saveAsCopy() {
      try {
        const saved = await options.api.saveCopy(path, options.getText())
        epoch += 1
        adopt(saved)
        dirty = false
        conflict = null
        options.onConflict(null)
        options.onState({ kind: 'saved' })
        options.onSavedCopy?.(saved.documentPath)
      } catch (error) {
        options.onState({ kind: 'error', reason: reasonOf(error) })
      }
    },

    documentPath() {
      return path
    },

    isDirty() {
      return dirty
    },

    isConflicted() {
      return conflict !== null
    },

    cancel() {
      scheduler.cancel()
    },

    adoptDisk(next) {
      // The bytes on disk already are the buffer; a queued write would only
      // race the next view with a stale stamp.
      scheduler.cancel()
      epoch += 1
      stamp = stampOf(next)
      dirty = false
      conflict = null
      lastError = null
      options.onConflict(null)
    }
  }
}
