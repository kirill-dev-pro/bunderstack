// Runs an application's seed: once per database, in one transaction with the
// mark that says it ran. Nothing here decides to seed by itself. `provision`
// asks only when the process was started with `BUNDERSTACK_SEED=1`, and the
// CLI asks because a person typed the command.
import { getTableName, isTable, max, sql } from 'drizzle-orm'
import { bigint, pgSchema } from 'drizzle-orm/pg-core'
import { numeric, sqliteTable } from 'drizzle-orm/sqlite-core'
import { join } from 'node:path'

import type { AnyDb } from './dialect'
import type { ProvisionInternals } from './provision-internals'

import {
  INTERNAL_TABLE_NAMES,
  bunderstackSeed,
  seedTableFor,
} from './internal-tables'
import { getProvisionInternals } from './provision-runtime'
import { seedFromModule } from './seed'
import { BUNDERSTACK_VERSION } from './version'

/** The one row of `_bunderstack_seed`. */
const MARK_ID = 'seed'

export type SeedOutcome =
  /** The seed ran and its rows are in the database. */
  | 'seeded'
  /** The database carries the mark of an earlier seed; nothing ran. */
  | 'already-seeded'
  /** The application declares no seed. */
  | 'not-declared'
  /** Nobody asked: the process was not started with `BUNDERSTACK_SEED=1`. */
  | 'not-asked'
  /**
   * Asked at start, but the committed migrations are not all in the database
   * yet (or there are none to go by): `provision(app)` seeds after it has
   * brought the schema up.
   */
  | 'schema-pending'

const REMOTE_URL = /^(postgres(ql)?|libsql|wss?|https?):\/\//

/** Whether a database URL names a file or memory of this machine. */
export function isLocalDatabaseUrl(url: string): boolean {
  return !REMOTE_URL.test(url)
}

type Loose = {
  run(query: unknown): unknown
  execute(query: unknown): Promise<unknown>
  transaction<T>(run: (tx: AnyDb) => Promise<T>): Promise<T>
}

/**
 * One transaction around `run`. A local SQLite database is the odd one:
 * `bun:sqlite` has a single connection and drizzle's transaction for it takes
 * no asynchronous work, and the libSQL client before 0.18 hands its connection
 * to the transaction and opens another afterwards, which for `:memory:` is
 * another, empty database. So there the transaction is opened by hand on the
 * application's own connection, and `run` is given the database itself. Every
 * other database gets the driver's own transaction, a local one included when
 * its client does not hold a transaction opened by hand.
 */
async function inTransaction<T>(
  target: { db: AnyDb; dialect: string; databaseUrl: string },
  run: (tx: AnyDb) => Promise<T>,
): Promise<T> {
  const connection = target.db as unknown as Loose
  if (
    target.dialect !== 'sqlite' ||
    !isLocalDatabaseUrl(target.databaseUrl) ||
    !(await beginByHand(connection))
  ) {
    return connection.transaction(run)
  }
  try {
    const result = await run(insideTransaction(target.db))
    await connection.run(sql`COMMIT`)
    return result
  } catch (error) {
    await connection.run(sql`ROLLBACK`)
    throw error
  }
}

/**
 * Opens a transaction on the application's connection and says whether it is
 * still open. The libSQL client from 0.18 on keeps a pool: each statement
 * borrows a connection, and one given back in a transaction is rolled back.
 * SQLite refuses a `BEGIN` inside a transaction, so a second one that is
 * accepted means the first is gone, and it is rolled back the same way. It is
 * a plain `BEGIN`, which takes no lock and so fails for no other reason.
 */
async function beginByHand(connection: Loose): Promise<boolean> {
  await connection.run(sql`BEGIN IMMEDIATE`)
  try {
    await connection.run(sql`BEGIN`)
    return false
  } catch {
    return true
  }
}

/**
 * The application's database while a transaction opened by hand is running
 * on it, behaving as a driver's transaction handle does: a transaction
 * inside it is a savepoint, not a second `BEGIN` the connection would refuse.
 */
function insideTransaction(db: AnyDb): AnyDb {
  const connection = db as unknown as Loose
  let depth = 0
  const handle: AnyDb = new Proxy(db as object, {
    get(target, property) {
      if (property === 'transaction') {
        return async (run: (tx: AnyDb) => Promise<unknown>) => {
          const name = `bunderstack_seed_${++depth}`
          await connection.run(sql.raw(`SAVEPOINT ${name}`))
          try {
            const result = await run(handle)
            await connection.run(sql.raw(`RELEASE ${name}`))
            return result
          } catch (error) {
            await connection.run(sql.raw(`ROLLBACK TO ${name}`))
            await connection.run(sql.raw(`RELEASE ${name}`))
            throw error
          } finally {
            depth--
          }
        }
      }
      if (property === 'rollback') {
        return () => {
          throw new Error('[bunderstack] the seed rolled its transaction back')
        }
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as AnyDb
  return handle
}

function describe(error: unknown): string {
  // Drizzle wraps a driver's error; the driver's own message is the cause.
  const parts: string[] = []
  let current: unknown = error
  while (current instanceof Error && parts.length < 3) {
    // A driver's error is often wrapped with its own message repeated.
    if (!parts.some((part) => part.includes((current as Error).message))) {
      parts.push(current.message)
    }
    current = current.cause
  }
  return parts.join(': ') || String(error)
}

function markTableMissing(error: unknown): boolean {
  const text = describe(error)
  return (
    text.includes(getTableName(bunderstackSeed)) &&
    /no such table|does not exist/i.test(text)
  )
}

const MARK_TABLE_MISSING =
  '[bunderstack] the table _bunderstack_seed is missing. It comes with ' +
  'bunderstack/schema: run your `db:generate` command, commit the migration ' +
  'and start again.'

/**
 * A remote libSQL database (Turso, sqld) does not hold a transaction open
 * for ever: measured on sqld 0.24, it ends one that has run five seconds once
 * another write is waiting, and one that has sent nothing for ten.
 */
const TRANSACTION_CUT_SHORT = /TRANSACTION_TIMEOUT|STREAM_EXPIRED/
const KEEP_IT_SHORT =
  ' The database ended the seed’s transaction: it allows about five ' +
  'seconds once the application writes anything else, and ten without a ' +
  'statement. Insert rows in batches (`.values([...])`) and keep slow work ' +
  'out of the seed.'

/** Thrown when the seed's own code failed; nothing it wrote is kept. */
export class SeedFailedError extends Error {
  constructor(cause: unknown) {
    const reason = describe(cause)
    super(
      `[bunderstack] the seed failed, and nothing it wrote was kept: ${reason}` +
        (TRANSACTION_CUT_SHORT.test(reason) ? `.${KEEP_IT_SHORT}` : ''),
      { cause },
    )
    this.name = 'SeedFailedError'
  }
}

/**
 * Seeds the application's database unless it already carries the mark. For
 * the caller that has decided a seed is wanted: the CLI, and
 * {@link seedIfAsked}.
 */
export async function runSeed(
  app: object,
): Promise<'seeded' | 'already-seeded' | 'not-declared'> {
  return seedDatabase(getProvisionInternals(app))
}

async function seedDatabase(
  internals: ProvisionInternals,
): Promise<'seeded' | 'already-seeded' | 'not-declared'> {
  if (!internals.seed) return 'not-declared'
  const definition = seedFromModule(await internals.seed())
  const table = seedTableFor(internals.db)
  let failed: unknown
  try {
    return await inTransaction(internals, async (tx) => {
      // The mark goes in first, so a second process starting on the same
      // database waits for this one and then finds the database seeded.
      const claimed = (await (tx as any)
        .insert(table)
        .values({
          id: MARK_ID,
          seededAt: Date.now(),
          version: BUNDERSTACK_VERSION,
          revision: internals.env.BUNDERSTACK_REVISION ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: table.id })) as unknown[]
      if (claimed.length === 0) return 'already-seeded'
      try {
        await definition.run({
          db: tx,
          schema: internals.userSchema,
          env: internals.env,
        })
      } catch (error) {
        failed = error
        throw error
      }
      return 'seeded'
    })
  } catch (error) {
    if (failed !== undefined) throw new SeedFailedError(failed)
    if (markTableMissing(error))
      throw new Error(MARK_TABLE_MISSING, { cause: error })
    throw error
  }
}

/**
 * What `provision(app)` calls after the schema is in place: seeds only when
 * this process was started with `BUNDERSTACK_SEED=1`.
 */
export async function seedIfAsked(app: object): Promise<SeedOutcome> {
  const internals = getProvisionInternals(app)
  if (!internals.seedRequested) return 'not-asked'
  return announced(await seedDatabase(internals))
}

function announced<T extends SeedOutcome>(outcome: T): T {
  if (outcome === 'seeded') console.log('[bunderstack] seeded the database')
  return outcome
}

// Where drizzle's migrators, and a host that applies migrations the same
// way, record what they applied: one row per migration, `created_at` being
// the `when` of its journal entry.
const appliedSqlite = sqliteTable('__drizzle_migrations', {
  createdAt: numeric('created_at', { mode: 'number' }),
})
const appliedPg = pgSchema('drizzle').table('__drizzle_migrations', {
  createdAt: bigint('created_at', { mode: 'number' }),
})

/**
 * Whether every committed migration is recorded as applied. False when there
 * is no migrations journal to go by: without one nothing says the schema in
 * the database is the one this code expects.
 */
export async function committedMigrationsApplied(
  internals: Pick<ProvisionInternals, 'db' | 'dialect' | 'migrationsFolder'>,
): Promise<boolean> {
  const journal = Bun.file(
    join(internals.migrationsFolder, 'meta', '_journal.json'),
  )
  if (!(await journal.exists())) return false
  let newest: number
  try {
    const { entries } = (await journal.json()) as {
      entries?: { when?: unknown }[]
    }
    const times = (entries ?? []).map((entry) => Number(entry.when))
    if (times.length === 0 || times.some((time) => !Number.isFinite(time)))
      return false
    newest = Math.max(...times)
  } catch {
    return false
  }
  const table = internals.dialect === 'pg' ? appliedPg : appliedSqlite
  try {
    const [row] = (await (internals.db as any)
      .select({ at: max(table.createdAt) })
      .from(table)) as { at: number | string | null }[]
    return row?.at != null && Number(row.at) >= newest
  } catch {
    // No record of migrations at all: none has been applied.
    return false
  }
}

/**
 * What `backend.start()` calls in a process that was asked to seed. A host
 * applies the migrations before it starts the application, and many
 * applications never call `provision(app)`, so the seed cannot wait for that
 * call. It runs here when the database has every committed migration, and is
 * left to `provision(app)` otherwise.
 */
export async function seedAtStart(
  internals: ProvisionInternals,
): Promise<SeedOutcome> {
  if (!internals.seedRequested) return 'not-asked'
  if (!internals.seed) return 'not-declared'
  if (!(await committedMigrationsApplied(internals))) return 'schema-pending'
  return announced(await seedDatabase(internals))
}

function quote(name: string): string {
  return `"${name.replaceAll('"', '""')}"`
}

/**
 * Empties the application's own tables and removes the mark, so the next
 * seed starts from nothing. System tables other than the mark are left.
 * Refused for anything but a database on this machine.
 */
export async function resetSeededDatabase(app: object): Promise<string[]> {
  const internals = getProvisionInternals(app)
  if (!isLocalDatabaseUrl(internals.databaseUrl)) {
    throw new Error(
      '[bunderstack] --reset empties the application’s tables, so it runs only against a local database; this one is remote.',
    )
  }
  const names = Object.values(internals.userSchema)
    .filter(isTable)
    .map((table) => getTableName(table))
    .filter((name) => !INTERNAL_TABLE_NAMES.has(name))
    .sort()
  const mark = getTableName(bunderstackSeed)
  await inTransaction(internals, async (tx) => {
    const run = async (statement: string) => {
      const query = sql.raw(statement)
      const loose = tx as unknown as Loose
      // SQLite drivers run a statement; Postgres ones execute it.
      if (internals.dialect === 'pg') await loose.execute(query)
      else await loose.run(query)
    }
    if (internals.dialect === 'pg') {
      await run(
        `TRUNCATE TABLE ${[...names, mark].map(quote).join(', ')} RESTART IDENTITY CASCADE`,
      )
      return
    }
    // Rows reference each other in an order nobody wants to work out; the
    // checks wait for the commit, by when every table is empty.
    await run('PRAGMA defer_foreign_keys = ON')
    for (const name of [...names, mark]) await run(`DELETE FROM ${quote(name)}`)
  })
  return names
}
