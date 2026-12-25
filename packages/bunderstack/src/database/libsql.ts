import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { DatabaseAdapter } from './adapter'

import { isRemoteLibsqlUrl, retryingReadFetch } from './libsql-retry'
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  checkRequestTimeout,
  withRequestTimeout,
} from './libsql-timeout'

export type LibsqlOptions = {
  /**
   * How long one request to a remote database (Turso, sqld) may go
   * unanswered, in milliseconds, before it fails with a
   * `DatabaseTimeoutError`. A read that times out is sent once more; a write
   * is not, and may still have been applied. `false` waits as long as the
   * runtime does. Migrations are not limited. Default 20 000.
   */
  requestTimeoutMs?: number | false
}

/** Migrations running on each remote database; they are not limited. */
const migrating = new WeakMap<object, { count: number }>()

export function libsql(options: LibsqlOptions = {}): DatabaseAdapter {
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  if (timeoutMs !== false) checkRequestTimeout(timeoutMs)
  return {
    dialect: 'sqlite',
    driver: 'libsql',
    async connect(schema, connection) {
      if (
        connection.url.startsWith('postgres://') ||
        connection.url.startsWith('postgresql://')
      ) {
        throw new Error(
          '[bunderstack] libsql adapter cannot connect to a Postgres URL',
        )
      }
      const remote = isRemoteLibsqlUrl(connection.url)
      const migrations = { count: 0 }
      const send =
        (connection as { fetch?: typeof fetch }).fetch ??
        ((request: Request) => fetch(request))
      const db = drizzle({
        connection: remote
          ? {
              ...connection,
              // Each attempt of a read has its own limit.
              fetch: retryingReadFetch(
                timeoutMs === false
                  ? send
                  : withRequestTimeout(
                      send,
                      timeoutMs,
                      () => migrations.count > 0,
                    ),
              ),
            }
          : connection,
        schema,
      })
      if (remote) migrating.set(db, migrations)
      return { db: db as never, close: () => db.$client.close() }
    },
    async migrate(db, migrationsFolder) {
      // One statement of a migration can rebuild a large table, and the whole
      // migration goes out as one request: it is given the time it takes.
      const migrations = migrating.get(db as object)
      if (migrations) migrations.count++
      try {
        await migrate(db as never, { migrationsFolder })
      } finally {
        if (migrations) migrations.count--
      }
    },
    testing: {
      async createTarget({ mode }) {
        if (mode === 'memory') {
          return {
            connection: { url: ':memory:' },
            async [Symbol.asyncDispose]() {},
          }
        }
        const directory = await mkdtemp(join(tmpdir(), 'bunderstack-test-'))
        let closed = false
        return {
          connection: { url: `file:${join(directory, 'database.db')}` },
          async [Symbol.asyncDispose]() {
            if (closed) return
            closed = true
            await rm(directory, { recursive: true, force: true })
          },
        }
      },
    },
  }
}

/** For an app that creates its own `@libsql/client` and shares it with the
 *  adapter: pass `retryingReadFetch(withRequestTimeout(fetch))` as `fetch` to
 *  give its requests the same limit and its reads the same one retry. */
export { retryingReadFetch } from './libsql-retry'
export {
  DEFAULT_REQUEST_TIMEOUT_MS,
  DatabaseTimeoutError,
  withRequestTimeout,
} from './libsql-timeout'
