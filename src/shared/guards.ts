/** A non-null, non-array object that can be read by key. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A number that can be compared or stored; `NaN` and infinities are not. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** A string or null, the shape every optional text field in the IPC uses. */
export function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

/** A finite number or null, the shape every optional timestamp uses. */
export function isNumberOrNull(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value)
}
