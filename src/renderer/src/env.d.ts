import type { OrgxApi } from '../../shared/api'

declare global {
  interface Window {
    orgx: OrgxApi
  }
}

export {}
