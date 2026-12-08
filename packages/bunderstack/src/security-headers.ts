// src/security-headers.ts — the response headers an app sends without asking:
// no MIME sniffing, no framing by other sites, HTTPS on the next visit.
// `app.handler` adds them to the API's responses; `withSecurityHeaders` from
// `bunderstack/start` adds them to what the server entry serves (pages, files).

export type SecurityHeadersConfig = {
  /**
   * Who may show the app in a frame. `'self'` (the default): only the app.
   * `'none'`: nobody. A list: the app and these origins, for an app embedded
   * elsewhere (`['https://web.telegram.org']`). `'any'` sends no frame rule.
   */
  frame?: 'self' | 'none' | 'any' | string[]
  /**
   * `Strict-Transport-Security` on HTTPS responses. One year for this host by
   * default; `includeSubDomains` and `preload` commit every subdomain, so the
   * app has to ask for them.
   */
  hsts?:
    | boolean
    | { maxAge?: number; includeSubDomains?: boolean; preload?: boolean }
  /**
   * Any other header for every response (`Permissions-Policy`, a full
   * `Content-Security-Policy`), or a replacement for a default. `false`
   * leaves a default out.
   */
  headers?: Record<string, string | false>
}

export type SecurityHeadersInput = boolean | SecurityHeadersConfig | undefined

const YEAR_SECONDS = 31_536_000

function hstsValue(hsts: SecurityHeadersConfig['hsts']): string | undefined {
  if (hsts === false) return undefined
  const options = typeof hsts === 'object' ? hsts : {}
  return [
    `max-age=${options.maxAge ?? YEAR_SECONDS}`,
    ...(options.includeSubDomains ? ['includeSubDomains'] : []),
    ...(options.preload ? ['preload'] : []),
  ].join('; ')
}

/**
 * The headers as `[name, value]` pairs, in the order they are written. `https`
 * decides whether HSTS is among them: a browser ignores it over plain HTTP,
 * and local development should not carry it.
 */
export function securityHeaders(
  input: SecurityHeadersInput,
  options: { https: boolean },
): [name: string, value: string][] {
  if (input === false) return []
  const config = typeof input === 'object' ? input : {}
  const headers = new Map<string, [name: string, value: string]>()
  const set = (name: string, value: string | false | undefined) => {
    if (value === false || value === undefined)
      headers.delete(name.toLowerCase())
    else headers.set(name.toLowerCase(), [name, value])
  }
  set('X-Content-Type-Options', 'nosniff')
  set('Referrer-Policy', 'strict-origin-when-cross-origin')
  const frame = config.frame ?? 'self'
  if (frame !== 'any') {
    const ancestors =
      frame === 'none'
        ? "'none'"
        : frame === 'self'
          ? "'self'"
          : ["'self'", ...frame].join(' ')
    set('Content-Security-Policy', `frame-ancestors ${ancestors}`)
    // The older header knows no list of origins; with one, browsers that
    // read `frame-ancestors` (all current ones) are the ones protected.
    if (frame === 'none') set('X-Frame-Options', 'DENY')
    if (frame === 'self') set('X-Frame-Options', 'SAMEORIGIN')
  }
  if (options.https) set('Strict-Transport-Security', hstsValue(config.hsts))
  for (const [name, value] of Object.entries(config.headers ?? {})) {
    set(name, value)
  }
  return [...headers.values()]
}

/**
 * Over HTTPS, as the browser sees it. Behind a proxy that ends TLS (Caddy in
 * front of the Bun server) the URL says `http:` and the proxy
 * says `X-Forwarded-Proto: https`. A forged header only sends HSTS over plain
 * HTTP, which browsers ignore.
 */
function isHttps(request: Request): boolean {
  if (request.url.startsWith('https:')) return true
  const proto = request.headers.get('x-forwarded-proto')
  return proto?.split(',')[0]?.trim().toLowerCase() === 'https'
}

/**
 * Adds the headers to a response. A header the app already set on the
 * response stays as the app set it. A WebSocket upgrade passes untouched:
 * rebuilding it would drop the socket.
 */
export function createSecurityHeaders(
  input: SecurityHeadersInput,
): (request: Request, response: Response) => Response {
  if (input === false) return (_request, response) => response
  const lists = {
    https: securityHeaders(input, { https: true }),
    http: securityHeaders(input, { https: false }),
  }
  return (request, response) => {
    if (
      response.status === 101 ||
      (response as { webSocket?: unknown }).webSocket
    )
      return response
    const list = isHttps(request) ? lists.https : lists.http
    const missing = list.filter(([name]) => !response.headers.has(name))
    if (missing.length === 0) return response
    try {
      for (const [name, value] of missing) response.headers.set(name, value)
      return response
    } catch {
      // A response from fetch() or the assets binding has immutable headers.
      const copy = new Response(response.body, response)
      for (const [name, value] of missing) copy.headers.set(name, value)
      return copy
    }
  }
}
