import type { OrgxApi } from '../../shared/api'

declare global {
  interface Window {
    /** Defined by the preload bridge; absent if that script failed to load. */
    orgx?: OrgxApi
  }
}

export {}
