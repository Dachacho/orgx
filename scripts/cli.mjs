import { build, createServer, preview } from 'electron-vite'
import { stripElectronRunAsNode } from './env.mjs'

stripElectronRunAsNode()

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
