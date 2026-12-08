import { expect, test } from 'bun:test'

import { createSecurityHeaders, securityHeaders } from './security-headers'

const names = (list: [string, string][]) => list.map(([name]) => name)

test('the defaults: no sniffing, framing by the app only, HSTS over HTTPS', () => {
  expect(
    Object.fromEntries(securityHeaders(undefined, { https: true })),
  ).toEqual({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "frame-ancestors 'self'",
    'X-Frame-Options': 'SAMEORIGIN',
    'Strict-Transport-Security': 'max-age=31536000',
  })
  expect(names(securityHeaders(true, { https: false }))).not.toContain(
    'Strict-Transport-Security',
  )
  expect(securityHeaders(false, { https: true })).toEqual([])
})

test('frame: nobody, a list of origins, or no rule at all', () => {
  const none = Object.fromEntries(
    securityHeaders({ frame: 'none' }, { https: false }),
  )
  expect(none['Content-Security-Policy']).toBe("frame-ancestors 'none'")
  expect(none['X-Frame-Options']).toBe('DENY')

  const listed = Object.fromEntries(
    securityHeaders({ frame: ['https://web.telegram.org'] }, { https: false }),
  )
  expect(listed['Content-Security-Policy']).toBe(
    "frame-ancestors 'self' https://web.telegram.org",
  )
  // X-Frame-Options has no list of origins and would refuse the embed.
  expect(listed['X-Frame-Options']).toBeUndefined()

  const any = names(securityHeaders({ frame: 'any' }, { https: false }))
  expect(any).toEqual(['X-Content-Type-Options', 'Referrer-Policy'])
})

test('hsts and single headers are the app’s to change', () => {
  const headers = Object.fromEntries(
    securityHeaders(
      {
        hsts: { includeSubDomains: true, preload: true },
        headers: {
          'Permissions-Policy': 'camera=()',
          'content-security-policy': "default-src 'self'",
          'Referrer-Policy': false,
        },
      },
      { https: true },
    ),
  )
  expect(headers['Strict-Transport-Security']).toBe(
    'max-age=31536000; includeSubDomains; preload',
  )
  expect(headers['Permissions-Policy']).toBe('camera=()')
  // Case does not make it a second header: it replaces the default.
  expect(headers['content-security-policy']).toBe("default-src 'self'")
  expect(headers['Content-Security-Policy']).toBeUndefined()
  expect(headers['Referrer-Policy']).toBeUndefined()
  expect(
    names(securityHeaders({ hsts: false }, { https: true })),
  ).not.toContain('Strict-Transport-Security')
})

test('a response keeps what the app set and gains the rest', () => {
  const secure = createSecurityHeaders(undefined)
  const response = secure(
    new Request('https://app.test/'),
    new Response('page', {
      headers: { 'content-security-policy': "default-src 'self'" },
    }),
  )
  expect(response.headers.get('content-security-policy')).toBe(
    "default-src 'self'",
  )
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('strict-transport-security')).toBe(
    'max-age=31536000',
  )
  const plain = secure(new Request('http://localhost:5173/'), new Response('x'))
  expect(plain.headers.has('strict-transport-security')).toBe(false)
})

test('a response with immutable headers is copied, body and status intact', async () => {
  const secure = createSecurityHeaders(undefined)
  const immutable = new Response('<html>spa</html>', {
    status: 203,
    headers: { 'content-type': 'text/html' },
  })
  Object.defineProperty(immutable, 'headers', {
    value: new Proxy(immutable.headers, {
      get(target, key) {
        if (key === 'set')
          return () => {
            throw new TypeError("Can't modify immutable headers.")
          }
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    }),
  })
  const response = secure(new Request('https://app.test/'), immutable)
  expect(response).not.toBe(immutable)
  expect(response.status).toBe(203)
  expect(response.headers.get('content-type')).toBe('text/html')
  expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  expect(await response.text()).toBe('<html>spa</html>')
})

test('a WebSocket upgrade and securityHeaders: false pass through', () => {
  const upgrade = Object.assign(new Response(null), { webSocket: {} })
  expect(
    createSecurityHeaders(undefined)(
      new Request('https://app.test/api/realtime'),
      upgrade,
    ),
  ).toBe(upgrade)
  const response = new Response('x')
  expect(
    createSecurityHeaders(false)(new Request('https://app.test/'), response),
  ).toBe(response)
  expect(response.headers.has('x-content-type-options')).toBe(false)
})

test('behind a proxy that ends TLS, X-Forwarded-Proto decides HSTS', () => {
  const secure = createSecurityHeaders(undefined)
  const proxied = secure(
    new Request('http://app.internal:3000/', {
      headers: { 'x-forwarded-proto': 'https' },
    }),
    new Response('page'),
  )
  expect(proxied.headers.get('strict-transport-security')).toBe(
    'max-age=31536000',
  )
  const plain = secure(
    new Request('http://app.internal:3000/'),
    new Response('page'),
  )
  expect(plain.headers.has('strict-transport-security')).toBe(false)
})
