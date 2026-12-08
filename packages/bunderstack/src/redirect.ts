// src/redirect.ts — where a person may be sent after a form or a sign-in.
const SAME_ORIGIN = 'https://same-origin.invalid'

/**
 * A path on the app's own origin, or undefined. Checking for a leading `/`
 * and no `//` is not enough: browsers read `/\evil.example` as
 * `//evil.example` and drop tabs and newlines, so `/\t/evil.example` leaves
 * too. The value is resolved the way a browser resolves it and kept only if
 * it stays on the origin; what comes back is that resolved path.
 */
export function safeRedirectPath(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/')) return undefined
  let url: URL
  try {
    url = new URL(value, SAME_ORIGIN)
  } catch {
    return undefined
  }
  if (url.origin !== SAME_ORIGIN) return undefined
  return `${url.pathname}${url.search}${url.hash}`
}
