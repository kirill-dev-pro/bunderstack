import type { AnyMiddleware, AnyRouter } from '@orpc/server'

// src/config.ts
import { betterAuth } from 'better-auth'
import * as v from 'valibot'

import type {
  AuthSessionResolver,
  SessionUserConfig,
  SessionUserExtraOf,
  TableAccessInput,
} from './access'
import type { BunderstackApiBuilder } from './api/builder'
import type { DatabaseAdapter } from './database/adapter'
import type { DbFor } from './db'
import type { AnyDb } from './dialect'
import type { IdempotencyConfig } from './idempotency'
import type { MessagingConfig } from './messaging'
import type { RateLimitConfig } from './rate-limit'
import type { SecurityHeadersConfig } from './security-headers'

import {
  validateEnv,
  type BaseEnv,
  type EnvConfigInput,
  type ValidatedEnv,
} from './env'
import {
  resolveBuckets,
  type ResolvedStorageBuckets,
  type StorageConfigInput,
} from './storage/buckets'

/**
 * The `database.seed` slot. Typed as a module nobody has looked into yet: the
 * seed module imports the backend to type its rows, and a slot that named the
 * module's export would make the backend's type depend on itself. What the
 * module exports is checked when it is loaded.
 */
export type SeedLoader = () => Promise<unknown>

export type BetterAuthConfig = Omit<
  NonNullable<Parameters<typeof betterAuth>[0]>,
  'database'
> & { managedIdentity?: 'auto' | false }

/**
 * What an `auth` builder is handed. `db` is the app's own connection, typed
 * from `schema` alone — that is what keeps the builder cycle-free: better-auth
 * hooks living in another file get a db without importing the app whose type
 * they help produce.
 */
export type AuthConfigContext<
  TSchema extends Record<string, unknown>,
  TEnv extends EnvConfigInput | undefined = undefined,
> = {
  db: DbFor<TSchema>
  env: ValidatedEnv<TEnv>
}

export type AuthConfigInput<
  TSchema extends Record<string, unknown>,
  TEnv extends EnvConfigInput | undefined = undefined,
  TConfig extends BetterAuthConfig = BetterAuthConfig,
> = TConfig | ((ctx: AuthConfigContext<TSchema, TEnv>) => TConfig)

/**
 * Identity helper for defining an auth config in a separate file with full
 * type inference — no explicit generic annotations required.
 *
 * Follows the `defineConfig` / `defineComponent` ecosystem convention:
 * the function does nothing at runtime but gives TypeScript an inference
 * anchor through the `schema` parameter.
 *
 * @example
 * ```ts
 * // Static config (no db/env access needed)
 * export const authConfig = defineAuth({ ... })
 *
 * // Builder with schema-typed db
 * export const authConfig = defineAuth(schema, ({ db }) => ({
 *   databaseHooks: {
 *     user: { create: { after: async (user) => { await db.insert(...) } } }
 *   }
 * }))
 * ```
 */
export function defineAuth<const TConfig extends BetterAuthConfig>(
  config: TConfig,
): TConfig
export function defineAuth<
  TSchema extends Record<string, unknown>,
  TEnv extends EnvConfigInput | undefined,
  const TConfig extends BetterAuthConfig,
>(
  context: { schema: TSchema; env: TEnv },
  builder: (ctx: AuthConfigContext<TSchema, TEnv>) => TConfig,
): (ctx: AuthConfigContext<TSchema, TEnv>) => TConfig
export function defineAuth<
  TSchema extends Record<string, unknown>,
  const TConfig extends BetterAuthConfig,
  TEnv extends EnvConfigInput | undefined = undefined,
>(
  schema: TSchema,
  builder: (ctx: AuthConfigContext<TSchema, TEnv>) => TConfig,
): (ctx: AuthConfigContext<TSchema, TEnv>) => TConfig
export function defineAuth(
  schemaOrConfig: Record<string, unknown>,
  builder?: (ctx: any) => BetterAuthConfig,
) {
  return builder ?? schemaOrConfig
}

/**
 * The builder as {@link ResolvedConfig} carries it: schema-agnostic, because
 * ResolvedConfig is not generic. {@link resolveAuthConfig} is the only caller.
 */
export type AuthConfigFactory = (ctx: {
  db: AnyDb
  env: BaseEnv
}) => BetterAuthConfig

// Only the union-shaped options need runtime validation: they are the ones a
// JavaScript caller can plausibly get wrong in a way that fails confusingly
// downstream. Everything else is either typed-only or read raw from `options`.
const RuntimeOptionsSchema = v.object({
  rateLimit: v.optional(
    v.union([
      v.boolean(),
      v.object({
        windowMs: v.optional(v.number()),
        max: v.optional(v.number()),
      }),
    ]),
  ),
  idempotency: v.optional(
    v.union([v.boolean(), v.object({ ttlMs: v.optional(v.number()) })]),
  ),
  realtime: v.optional(
    v.union([
      v.boolean(),
      v.object({
        bufferSize: v.optional(v.number()),
        resumeSeconds: v.optional(v.number()),
        redis: v.optional(
          v.union([
            v.string(),
            v.object({ url: v.string(), token: v.optional(v.string()) }),
          ]),
        ),
      }),
    ]),
  ),
  openapi: v.optional(v.boolean()),
})

/** Realtime declaration. Independent of schema, storage, and env. */
export type RealtimeConfigInput =
  | boolean
  | {
      bufferSize?: number
      resumeSeconds?: number
      redis?: string | { url: string; token?: string }
    }

export type BunderstackConfig<
  TSchema extends Record<string, unknown>,
  TAccess extends Record<string, TableAccessInput> | undefined =
    | Record<string, TableAccessInput>
    | undefined,
  TStorage extends StorageConfigInput | undefined =
    | StorageConfigInput
    | undefined,
  TEnv extends EnvConfigInput | undefined = EnvConfigInput | undefined,
  TCustomApiRouter extends AnyRouter | undefined = AnyRouter | undefined,
  TAuthConfig extends BetterAuthConfig = BetterAuthConfig,
  TSession extends SessionUserConfig<Record<string, unknown>> | undefined =
    undefined,
> = {
  schema: TSchema
  access?: TAccess
  database: {
    adapter: DatabaseAdapter
    url?: string
    authToken?: string
    migrations?: string
    /**
     * The data an empty database starts with, as `() => import('./seed')`
     * whose default export is `defineSeed(...)` from `bunderstack/seed`. A
     * lazy import, so a process that is never asked to seed never loads the
     * module. It runs once per database and only when `BUNDERSTACK_SEED=1`,
     * at start when the committed migrations are already applied and inside
     * `provision(app)` otherwise: never by itself, and a host never asks a
     * production environment to.
     */
    seed?: SeedLoader
  }
  /**
   * better-auth options, or a builder receiving `{ db, env }`. Use the builder
   * form when database hooks need to write: it hands out the app's own
   * connection, so the application never opens a second one just to satisfy a
   * config that is built before the app exists.
   */
  auth?: AuthConfigInput<NoInfer<TSchema>, NoInfer<TEnv>, TAuthConfig>
  /**
   * Reuse an application-owned session reader for the unified API while
   * keeping Bunderstack's auth handler available.
   */
  authResolver?: AuthSessionResolver<SessionUserExtraOf<TSession>>
  /** Explicitly project application fields from Better Auth into API users. */
  session?: TSession
  storage?: TStorage
  background?: {
    autoStart?: boolean
    /**
     * The longest the auto-started worker waits between looks at the
     * database, in ms. It sleeps until its next delayed job or cron slot and
     * wakes at once for an enqueue in its own process, so this bounds only how
     * late it sees rows another process wrote. Defaults to 30 000 with
     * `BUNDERSTACK_ROLE=all` and 1 000 with `BUNDERSTACK_ROLE=worker`.
     */
    pollIntervalMs?: number
  }
  messaging?: MessagingConfig
  /**
   * The application's oRPC router. Pass the finished router object, or a
   * callback when the router needs the framework builder at configuration
   * time. Declare the router at module scope with `defineApi` and the object
   * form keeps router modules free of factory wrappers.
   */
  api?:
    | TCustomApiRouter
    | ((
        builder: BunderstackApiBuilder<
          TSchema,
          ValidatedEnv<TEnv>,
          MessagingConfig,
          SessionUserExtraOf<TSession>
        >,
      ) => TCustomApiRouter)
  /**
   * Middleware applied to every procedure in the graph: generated CRUD,
   * storage, realtime, health, and the application's own procedures. Declare
   * each one with `o.middleware(...)` from `defineApi`.
   *
   * It runs before authentication, so `context.user` is not available inside
   * it. Read an already-resolved caller with `context.peekSession()`.
   */
  middleware?: AnyMiddleware[]
  rateLimit?: boolean | RateLimitConfig
  /**
   * Response headers every app sends unless it says otherwise: no MIME
   * sniffing, framing by the app itself only, `Referrer-Policy`, and HSTS
   * over HTTPS. `app.handler` adds them to the API's responses; wrap the
   * server entry in `withSecurityHeaders(app, …)` from `bunderstack/start`
   * for pages and static files. `false` sends none; an object changes who may
   * frame the app, HSTS, or any single header.
   */
  securityHeaders?: boolean | SecurityHeadersConfig
  /**
   * People to write to who need not be users: \`app.contacts\` and
   * \`ctx.contacts\` are always there; \`capture\` also accepts sign-ups from
   * the application's own forms. Every message to a contact can carry a
   * one-click unsubscribe link, served at \`/api/_bunderstack/unsubscribe\`.
   */
  contacts?: import('./contacts').ContactsConfig
  idempotency?: boolean | IdempotencyConfig
  /** Generate and serve `/api/openapi.json`. Disabled by default. */
  openapi?: boolean
  realtime?: RealtimeConfigInput
}

export type ResolvedConfig = {
  database: {
    adapter: DatabaseAdapter
    url: string
    authToken?: string
    migrations: string
    seed?: SeedLoader
  }
  auth: BetterAuthConfig | AuthConfigFactory
  storage: ResolvedStorageBuckets
  realtime?: RealtimeConfigInput
}

export function resolveConfig<
  TSchema extends Record<string, unknown>,
  TAccess extends Record<string, TableAccessInput> | undefined = undefined,
  TStorage extends StorageConfigInput | undefined = undefined,
  TEnv extends EnvConfigInput | undefined = undefined,
  TCustomApiRouter extends AnyRouter | undefined = undefined,
  TAuthConfig extends BetterAuthConfig = BetterAuthConfig,
  TSession extends SessionUserConfig<Record<string, unknown>> | undefined =
    undefined,
>(
  options: BunderstackConfig<
    TSchema,
    TAccess,
    TStorage,
    TEnv,
    TCustomApiRouter,
    TAuthConfig,
    TSession
  >,
  env?: BaseEnv,
  // Platform-injected overrides (Bunderhost & co.) beat code-level config so
  // apps with hardcoded local urls deploy unchanged.
  platformSource: Record<string, string | undefined> = process.env as Record<
    string,
    string | undefined
  >,
): ResolvedConfig {
  const parsed = v.parse(RuntimeOptionsSchema, options)
  // Self-validate when the caller didn't pass a pre-validated env, so
  // resolveConfig stays usable standalone.
  const resolvedEnv = env ?? validateEnv(undefined)

  const adapter = options.database?.adapter
  if (!adapter) {
    throw new Error('[bunderstack] database.adapter is required')
  }

  const defaultUrl =
    adapter.dialect === 'sqlite' ? 'file:./data.db' : 'file:./data.pglite'

  return {
    database: {
      adapter,
      url:
        platformSource['BUNDERSTACK_DATABASE_URL'] ??
        options.database?.url ??
        resolvedEnv.DATABASE_URL ??
        defaultUrl,
      authToken:
        platformSource['BUNDERSTACK_DATABASE_AUTH_TOKEN'] ??
        options.database?.authToken ??
        resolvedEnv.DATABASE_AUTH_TOKEN,
      migrations: options.database?.migrations ?? './migrations',
      ...(options.database?.seed ? { seed: options.database.seed } : {}),
    },
    auth: (() => {
      // The secret default has to survive the builder form too, and the builder
      // can only run once the db exists — so wrap it and default afterwards.
      const withSecret = (cfg: BetterAuthConfig): BetterAuthConfig => ({
        ...cfg,
        secret: cfg.secret ?? resolvedEnv.AUTH_SECRET,
      })
      const authInput = options.auth
      return typeof authInput === 'function'
        ? (((ctx) =>
            withSecret(authInput(ctx as never))) satisfies AuthConfigFactory)
        : withSecret(authInput ?? {})
    })(),
    storage: resolveBuckets(options.storage, platformSource),
    realtime: parsed.realtime,
  }
}

/** Collapse the object/builder union once the db is up. */
export function resolveAuthConfig(
  auth: ResolvedConfig['auth'],
  ctx: { db: AnyDb; env: BaseEnv },
): BetterAuthConfig {
  return typeof auth === 'function' ? auth(ctx) : auth
}

export function resolveRealtimeRedisUrl(
  realtime: ResolvedConfig['realtime'],
  env?: BaseEnv,
  platformSource: Record<string, string | undefined> = process.env as Record<
    string,
    string | undefined
  >,
): string | undefined {
  const platformRedis = platformSource['REDIS_URL']
  if (platformRedis) return platformRedis

  const envRedis = env?.REDIS_URL
  if (envRedis) return envRedis

  const fromConfig =
    typeof realtime === 'object' && realtime.redis
      ? typeof realtime.redis === 'string'
        ? realtime.redis
        : realtime.redis.url
      : undefined

  return fromConfig ?? undefined
}
