import { build, createServer, preview } from 'electron-vite'

// Some shells (and the T3 harness) export ELECTRON_RUN_AS_NODE, which turns
// Electron into plain Node and makes it reject the flags electron-vite passes.
delete process.env.ELECTRON_RUN_AS_NODE

const mode = process.argv[2] ?? 'dev'

if (mode === 'dev') {
  await createServer(undefined, {})
} else if (mode === 'build') {
  await build()
} else if (mode === 'preview') {
  await preview(undefined, {})
} else {
  console.error(`unknown mode: ${mode} (expected dev, build or preview)`)
  process.exit(1)
}
