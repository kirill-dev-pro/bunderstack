import { afterAll, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { DatabaseConnection } from './adapter'

import { libsql } from './libsql'
import { DatabaseTimeoutError, withRequestTimeout } from './libsql-timeout'
import { isLostConnectionError } from './lost-connection'

// `/hang` never answers; `/half` sends its headers and the start of a body
// that never ends; anything else answers at once.
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/hang') return new Promise<Response>(() => {})
    if (pathname === '/half') {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"results":'))
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      )
    }
    return Response.json({ ok: true })
  },
})
afterAll(() => server.stop(true))

const post = (path: string) =>
  new Request(new URL(path, server.url), { method: 'POST', body: '{}' })

test('a request the database never answers fails once the limit passes', async () => {
  const send = withRequestTimeout((request) => fetch(request), 50)
  const started = performance.now()
  const error = await send(post('/hang')).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(DatabaseTimeoutError)
  expect((error as Error).message).toBe(
    '[bunderstack] the database did not answer within 50 ms',
  )
  expect(isLostConnectionError(error)).toBe(true)
  expect(performance.now() - started).toBeLessThan(2_000)
})

test('so does a body that stops arriving', async () => {
  const send = withRequestTimeout((request) => fetch(request), 50)
  const response = await send(post('/half'))
  expect(response.status).toBe(200)
  const error = await response.json().catch((error: unknown) => error)
  expect(error).toBeInstanceOf(DatabaseTimeoutError)
})

test('an answer in time is passed on untouched', async () => {
  const send = withRequestTimeout((request) => fetch(request), 50)
  const response = await send(post('/ok'))
  expect(await response.json()).toEqual({ ok: true })
  // The limit passing after the answer was read changes nothing.
  await Bun.sleep(80)
})

test('while the limit is lifted a request waits for its answer', async () => {
  const late = (request: Request) =>
    new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(new Response('{}')), 100)
      request.signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(request.signal.reason)
      })
    })
  let lifted = true
  const send = withRequestTimeout(late, 20, () => lifted)
  expect((await send(post('/ok'))).status).toBe(200)
  lifted = false
  const error = await send(post('/ok')).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(DatabaseTimeoutError)
})

test('the limit is a positive number of milliseconds, or false', () => {
  for (const requestTimeoutMs of [0, -1, Number.NaN, Infinity]) {
    expect(() => libsql({ requestTimeoutMs })).toThrow(
      'requestTimeoutMs must be a positive number of milliseconds or false',
    )
  }
  expect(() => libsql({ requestTimeoutMs: false })).not.toThrow()
  expect(() => libsql()).not.toThrow()
})

function causes(error: unknown): unknown[] {
  const chain: unknown[] = []
  for (let current = error; current;) {
    chain.push(current)
    current = (current as { cause?: unknown }).cause
  }
  return chain
}

test('the adapter limits every request to a remote database but its migrations', async () => {
  // A database that takes 150 ms to fail every request, and gives up a
  // request whose sender aborts it, as a real one does.
  const slow = (request: Request) =>
    new Promise<Response>((_, reject) => {
      const timer = setTimeout(() => reject(new Error('no database here')), 150)
      request.signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(request.signal.reason)
      })
    })
  const schema = { note: sqliteTable('note', { id: text('id').primaryKey() }) }
  const adapter = libsql({ requestTimeoutMs: 30 })
  const { db, close } = await adapter.connect(schema, {
    url: 'http://db.example.test',
    fetch: slow,
  } as DatabaseConnection)

  const query = () =>
    (db as { run: (query: unknown) => Promise<unknown> })
      .run(sql`select 1`)
      .catch((error: unknown) => error)
  expect(
    causes(await query()).some((e) => e instanceof DatabaseTimeoutError),
  ).toBe(true)

  const folder = await mkdtemp(join(tmpdir(), 'bunderstack-timeout-'))
  try {
    await mkdir(join(folder, 'meta'))
    await writeFile(
      join(folder, 'meta', '_journal.json'),
      JSON.stringify({
        version: '7',
        dialect: 'sqlite',
        entries: [
          {
            idx: 0,
            version: '6',
            when: 1,
            tag: '0000_note',
            breakpoints: true,
          },
        ],
      }),
    )
    await writeFile(
      join(folder, '0000_note.sql'),
      'CREATE TABLE `note` (`id` text PRIMARY KEY NOT NULL);',
    )
    const migration = await adapter
      .migrate(db as never, folder)
      .catch((error: unknown) => error)
    const chain = causes(migration)
    expect(chain.some((e) => (e as Error).message === 'no database here')).toBe(
      true,
    )
    expect(chain.some((e) => e instanceof DatabaseTimeoutError)).toBe(false)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }

  // The limit is back once the migrations are done.
  expect(
    causes(await query()).some((e) => e instanceof DatabaseTimeoutError),
  ).toBe(true)
  await close?.()
})

test('a local database has no limit to apply', async () => {
  const schema = { note: sqliteTable('note', { id: text('id').primaryKey() }) }
  const { db, close } = await libsql({ requestTimeoutMs: 1 }).connect(schema, {
    url: ':memory:',
  })
  await (db as { run: (query: unknown) => Promise<unknown> }).run(sql`select 1`)
  await close?.()
})
