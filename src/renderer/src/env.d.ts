import type { OrgxApi, OrgxCaptureApi } from '../../shared/api'

/** The unpackaged E2E seam for moving local midnight without waiting. */
export interface OrgxTestClock {
  now(): string
  set(iso: string): Promise<string>
  advance(milliseconds: number): Promise<string>
}

declare global {
  interface Window {
    /** Defined by the preload bridge; absent if that script failed to load. */
    orgx?: OrgxApi
    /** The floating capture window's narrower bridge. */
    orgxCapture?: OrgxCaptureApi
    /** Present only when `orgx.testHooks` is true. */
    __orgxTestClock?: OrgxTestClock
  }
}

export {}
