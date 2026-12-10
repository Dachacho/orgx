import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

// A shipped bundle never carries source maps: the packaged `.app` is what a
// person runs, and its code should not be shipped with a readable map beside
// it. Development builds get readable stacks from the dev server instead.
export default defineConfig({
  main: { build: { sourcemap: false } },
  preload: { build: { sourcemap: false } },
  renderer: {
    build: {
      sourcemap: false,
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          capture: resolve('src/renderer/capture.html')
        }
      }
    }
  }
})
