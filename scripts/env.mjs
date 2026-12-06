/**
 * Some shells (and the T3 harness) export ELECTRON_RUN_AS_NODE, which turns
 * Electron into plain Node and makes it reject the flags electron-vite and the
 * startup check pass. One module knows that, so three scripts cannot drift.
 *
 * @param {NodeJS.ProcessEnv} [env]
 */
export function stripElectronRunAsNode(env = process.env) {
  delete env.ELECTRON_RUN_AS_NODE
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {Record<string, string>}
 */
export function cleanEnv(env = process.env) {
  /** @type {Record<string, string>} */
  const clean = {}
  for (const [key, value] of Object.entries(env)) {
    if (key === 'ELECTRON_RUN_AS_NODE' || value === undefined) continue
    clean[key] = value
  }
  return clean
}
