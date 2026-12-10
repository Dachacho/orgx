import type { OrgxApi, OrgxCaptureApi } from '../../shared/api'

declare global {
  interface Window {
    /** Defined by the preload bridge; absent if that script failed to load. */
    orgx?: OrgxApi
    /** The floating capture window's narrower bridge. */
    orgxCapture?: OrgxCaptureApi
  }
}

export {}
