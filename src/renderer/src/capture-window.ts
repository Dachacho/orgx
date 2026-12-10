/**
 * The floating Quick Capture window (issue #28).
 *
 * It is deliberately tiny: the same `OverlayHost` and `createCaptureConfig`
 * the in-app `⌘N` uses, mounted into a transparent panel. Parsing, badges and
 * Markdown shape all come from the shared capture module; writing is one IPC
 * call back to the main process.
 */

import type { OrgxCaptureApi } from '../../shared/api'
import { createCaptureConfig } from './capture'
import { OverlayHost } from './overlay'
import './style.css'

function bridge(): OrgxCaptureApi {
  const api = window.orgxCapture
  if (api === undefined) throw new Error('the capture preload bridge did not load')
  return api
}

const api = bridge()
const overlay = new OverlayHost()

/** A reset closes the shell first; its `onClose` must not hide the panel. */
let resetting = false

function openCapture(): void {
  overlay.open({
    ...createCaptureConfig({
      submit: async (line) => {
        // An empty or whitespace-only Enter writes nothing and dismisses.
        if (line.trim() === '') {
          api.dismiss()
          return true
        }
        return api.submit(line)
      }
    }),
    onClose: () => {
      if (!resetting) api.dismiss()
    }
  })
}

document.body.classList.add('capture-window')
openCapture()

api.onReset(() => {
  resetting = true
  overlay.close()
  resetting = false
  openCapture()
})
