import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanEnv } from './env.mjs'

const WINDOW_VISIBLE_BUDGET_MS = 500
const EDITABLE_BUDGET_MS = 1000
const RUNS = 4
const APP = join('out', 'main', 'index.js')

if (!existsSync(APP)) {
  console.error(`missing ${APP}; run \`npm run build\` before the startup check`)
  process.exit(1)
}

const root = mkdtempSync(join(tmpdir(), 'orgx-startup-'))
const workspace = join(root, 'workspace')
mkdirSync(workspace)

const log = join(root, 'startup.log')
const env = cleanEnv({
  ...process.env,
  ORGX_USER_DATA: join(root, 'user-data'),
  ORGX_WORKSPACE_DIR: workspace,
  ORGX_STARTUP_LOG: log
})

function readRuns() {
  try {
    return readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  } catch {
    return []
  }
}

function launch(wantRun) {
  return new Promise((resolve, reject) => {
    const child = spawn(join('node_modules', '.bin', 'electron'), ['.'], { env, stdio: 'ignore' })
    const started = Date.now()
    const timer = setInterval(() => {
      if (readRuns().length >= wantRun) {
        clearInterval(timer)
        child.kill()
        resolve()
      } else if (Date.now() - started > 20_000) {
        clearInterval(timer)
        child.kill()
        reject(new Error(`launch ${wantRun} never signalled editable`))
      }
    }, 50)
  })
}

try {
  for (let run = 1; run <= RUNS; run += 1) await launch(run)

  const runs = readRuns()
  console.table(
    runs.map((run, index) => ({
      run: index + 1,
      'window visible (ms)': run.windowVisible,
      'editable (ms)': run.editable
    }))
  )

  const warm = runs.slice(1)
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }
  const visible = median(warm.map((run) => run.windowVisible))
  const editable = median(warm.map((run) => run.editable))

  const problems = []
  if (visible > WINDOW_VISIBLE_BUDGET_MS) {
    problems.push(`median window visible ${visible}ms > ${WINDOW_VISIBLE_BUDGET_MS}ms`)
  }
  if (editable > EDITABLE_BUDGET_MS) {
    problems.push(`median editable ${editable}ms > ${EDITABLE_BUDGET_MS}ms`)
  }

  if (problems.length > 0) {
    console.error(`startup budget missed: ${problems.join(', ')}`)
    process.exitCode = 1
  } else {
    console.log(
      `warm launch inside budget (median visible ${visible}ms < ${WINDOW_VISIBLE_BUDGET_MS}ms, median editable ${editable}ms < ${EDITABLE_BUDGET_MS}ms)`
    )
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
