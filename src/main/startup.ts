import { appendFileSync } from 'node:fs'

/** One line per launch, so the startup budget can be read off a log. */
export function writeStartupLog(entry: {
  processStart: number
  windowVisible: number
  editable: number
}): void {
  const file = process.env.ORGX_STARTUP_LOG
  if (!file) return
  appendFileSync(file, `${JSON.stringify(entry)}\n`)
}
