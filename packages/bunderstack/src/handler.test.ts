import { expect, test } from 'bun:test'
import * as v from 'valibot'

import { libsql } from './database/libsql'
import { BunderstackError } from './errors'
import { buildHandler } from './handler'
import { bunderstack } from './index'

test('dispatches rate limit, auth, API, then 404', async () => {
  const calls: string[] = []
  const handler = buildHandler({
    rateLimit: { max: 0 },
    authHandler: async () => {
      calls.push('auth')
      return new Response('auth')
    },
    apiHandler: async () => {
      calls.push('api')
      return new Response('api')
    },
  })
  expect(
    (await handler(new Request('http://test/api/auth/session'))).status,
  ).toBe(429)
  expect(calls).toEqual([])

  const normal = buildHandler({
    authHandler: async () => new Response('auth'),
    apiHandler: async (request) =>
      new URL(request.url).pathname === '/api/value'
        ? new Response('api')
        : null,
  })
  expect(
    await (await normal(new Request('http://test/api/auth/x'))).text(),
  ).toBe('auth')
  expect(
    await (await normal(new Request('http://test/api/value'))).text(),
  ).toBe('api')
  expect((await normal(new Request('http://test/missing'))).status).toBe(404)
})

test('webhook receives exact raw bytes and does not resolve auth', async () => {
  let authCalls = 0
  const raw = '{ "event" : "created", "escaped": "h\\u00e9" }'
  const app = await bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    authResolver: {
      api: {
        getSession: async () => {
          authCalls++
          return null
        },
      },
    },
    api: (o) => ({
      webhook: o.webhook
        .route({
          method: 'POST',
          path: '/webhooks/example',
          inputStructure: 'detailed',
        })
        .input(
          v.strictObject({
            params: v.optional(v.strictObject({}), {}),
            query: v.optional(v.record(v.string(), v.unknown()), {}),
            headers: v.record(v.string(), v.unknown()),
            body: v.record(v.string(), v.unknown()),
          }),
        )
        .handler(async ({ input, context }) => ({
          valid: input.headers['x-signature'] === (await context.getRawBody()),
        })),
    }),
  }).start()

  const response = await app.handler(
    new Request('http://test/webhooks/example', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': raw,
      },
      body: raw,
    }),
  )
  expect(await response.json()).toEqual({ valid: true })
  expect(authCalls).toBe(0)
  await app.close()
})

test('logs only server errors as 500, not expected client errors', async () => {
  const app = await bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    authResolver: { api: { getSession: async () => null } },
    api: (o) => ({
      conflict: o.public
        .route({ method: 'PUT', path: '/api/conflict' })
        .handler(({ errors }) => {
          throw errors.CONFLICT({ message: 'taken' })
        }),
      denied: o.public
        .route({ method: 'PUT', path: '/api/denied' })
        .handler(() => {
          throw new BunderstackError('UNAUTHORIZED', 'sign in')
        }),
      boom: o.public.route({ method: 'PUT', path: '/api/boom' }).handler(() => {
        throw new Error('boom')
      }),
    }),
  }).start()

  const logged: unknown[][] = []
  const original = console.error
  console.error = (...args: unknown[]) => logged.push(args)
  try {
    const conflict = await app.handler(
      new Request('http://test/api/conflict', { method: 'PUT' }),
    )
    expect(conflict.status).toBe(409)
    expect(await conflict.json()).toMatchObject({ code: 'CONFLICT' })
    const denied = await app.handler(
      new Request('http://test/api/denied', { method: 'PUT' }),
    )
    expect(denied.status).toBe(401)
    expect(logged.map((args) => String(args[0]))).toEqual([])

    const boom = await app.handler(
      new Request('http://test/api/boom', { method: 'PUT' }),
    )
    expect(boom.status).toBe(500)
    expect(
      logged.some((args) =>
        String(args[0]).includes('[bunderstack-api] 500 Internal Server Error'),
      ),
    ).toBe(true)
  } finally {
    console.error = original
    await app.close()
  }
})

test('API responses carry the security headers; the entry adds them to pages', async () => {
  const app = await bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
  }).start()
  const health = await app.handler(
    new Request('http://app.internal:3000/api/health', {
      headers: { 'x-forwarded-proto': 'https' },
    }),
  )
  expect(health.status).toBe(200)
  expect(health.headers.get('x-content-type-options')).toBe('nosniff')
  expect(health.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  expect(health.headers.get('strict-transport-security')).toBe(
    'max-age=31536000',
  )
  const missing = await app.handler(new Request('http://test/api/nothing'))
  expect(missing.status).toBe(404)
  expect(missing.headers.get('referrer-policy')).toBe(
    'strict-origin-when-cross-origin',
  )
  const page = app.secureResponse(
    new Request('https://app.test/'),
    new Response('<html></html>', {
      headers: { 'content-security-policy': "default-src 'self'" },
    }),
  )
  expect(page.headers.get('content-security-policy')).toBe("default-src 'self'")
  expect(page.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  await app.close()
})

test('securityHeaders changes who may frame the app, or turns them off', async () => {
  const embedded = await bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    securityHeaders: { frame: ['https://web.telegram.org'] },
  }).start()
  const off = await bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    securityHeaders: false,
  }).start()
  const framed = await embedded.handler(new Request('http://test/api/health'))
  expect(framed.headers.get('content-security-policy')).toBe(
    "frame-ancestors 'self' https://web.telegram.org",
  )
  expect(framed.headers.has('x-frame-options')).toBe(false)
  const bare = await off.handler(new Request('http://test/api/health'))
  expect(bare.headers.has('x-content-type-options')).toBe(false)
  await embedded.close()
  await off.close()
})
