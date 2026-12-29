import type { AnyRouter as AnyORPCRouter } from '@orpc/server'
// src/runtime.ts
import type { Auth } from 'better-auth'

import { SmartCoercionHandlerPlugin } from '@orpc/json-schema'
import { OpenAPIGenerator, OpenAPIGeneratorError } from '@orpc/openapi'
import { OpenAPIHandler } from '@orpc/openapi/fetch'
import { RPCHandler } from '@orpc/server/fetch'
import { ValibotToJsonSchemaConverter } from '@orpc/valibot'

import type { AuthSessionResolver, SessionUserConfig } from './access'
import type { TableAccessInput } from './access'
import type { RealtimeApiRouter } from './api/realtime-router'
import type {
  CrudApiRouterFor,
  MergeApiRouterTypes,
  UnifiedApiRouter,
} from './api/types'
import type { RuntimeTestingHandle } from './backend-internals'
import type { DatabaseConnection } from './database/adapter'
import type { DbFor } from './db'
import type { EmailFacade } from './email'
import type {
  BunderstackJobsBuilder,
  EnqueueOptions,
  JobsDefs,
  JobsFacade,
  StartWorkerOptions,
  WorkerHandle,
} from './jobs/index'
import type { MessagingConfig, MessagingFacadesFor } from './messaging'
import type { MessagingAdapter } from './messaging/runtime'
import type { ResolvedStorageBuckets, StorageOption } from './storage/buckets'
import type { StorageAdapter } from './storage/index'

import { validateAndResolveAccess } from './access'
import { createApiContext } from './api/context'
import { buildCrudApiRouter } from './api/crud-router'
import { mergeOpenAPISpecs } from './api/openapi'
import { buildRealtimeApiRouter } from './api/realtime-router'
import { buildApiRegistry, normalizeForeignOpenAPISpec } from './api/registry'
import { buildApiRouter } from './api/router'
import { buildStorageApiRouter } from './api/storage-router'
import { withManagedIdentity } from './auth'
import {
  createAuth,
  type BunderstackAuth,
  lazyAuth,
  missingAuthModels,
  toAuthSessionResolver,
  withEmailAuthDefaults,
} from './auth'
import { BROADCAST_JOB_NAME, broadcastJob } from './broadcasts'
import {
  resolveConfig,
  type BetterAuthConfig,
  type BunderstackConfig,
} from './config'
import { resolveAuthConfig, resolveRealtimeRedisUrl } from './config'
import { createContacts, type ContactsFacade } from './contacts'
import { createContactsHandler } from './contacts/http'
import { createDb } from './db'
import { detectDialect } from './dialect'
import { type EnvConfigInput, type ValidatedEnv } from './env'
import { httpStatusOf } from './errors'
import { buildHandler } from './handler'
import { withInternalTables } from './internal-tables'
import {
  createJobRunner,
  DEDICATED_POLL_INTERVAL_MS,
  EMBEDDED_POLL_INTERVAL_MS,
  enqueueJob,
  enqueueRunAt,
  enqueueTarget,
  startJobWorker,
} from './jobs/index'
import { Lifecycle, type LifecycleStatus } from './lifecycle'
import { consoleLogger, type BunderstackLogger } from './logging'
import { createInboundReceiver, type InboundRoute } from './messaging/inbound'
import {
  createMessaging,
  managedConfig,
  receivingFor,
} from './messaging/runtime'
import { isMessagingDescriptor } from './messaging/types'
import {
  PROVISION_INTERNALS,
  type ProvisionInternals,
  type WithProvisionInternals,
} from './provision-internals'
import { buildReadinessReport } from './readiness'
import { createReadinessProbes } from './readiness-probes'
import {
  createRealtimeFacade,
  type RealtimeFacade,
  type RealtimeTransport,
} from './realtime/facade'
import {
  createMemoryRealtimePublisher,
  createRedisRealtimePublisher,
} from './realtime/publisher'
import { createSecurityHeaders } from './security-headers'
import { seedRequested } from './seed-request'
import {
  STORAGE_SWEEP_JOB_NAME,
  STORAGE_SWEEP_SCHEDULE,
} from './storage/background'
import { deleteFileWithDerivatives } from './storage/delete'
import { deleteFileMetaRow, insertReadyFile } from './storage/file-meta'
import { createStorageOperations } from './storage/operations'
import { createBucketStorages } from './storage/registry'
import { sweepOrphans } from './storage/sweep'
import { telemetryMiddleware } from './telemetry/middleware'
import { installProcessTelemetry } from './telemetry/process'
import {
  createTelemetry,
  noopTelemetry,
  type Telemetry,
  telemetryFromEnv,
} from './telemetry/telemetry'
import { BUNDERSTACK_VERSION } from './version'

/** Base Better Auth contract used by framework internals and API context. */
export type AuthInstance = Auth

export type RuntimeOverrides = {
  database?: DatabaseConnection
  resolvedStorage?: ResolvedStorageBuckets
  messagingAdapters?: Record<string, MessagingAdapter>
  forceMemoryRealtime?: boolean
  backgroundAutoStart?: false
  authResolver?: AuthSessionResolver
  logger?: BunderstackLogger
  /** Private callback used by backend.test(); never exposed on the app. */
  captureTestingHandle?: (handle: RuntimeTestingHandle) => void
}

function waitForWorkerShutdown(
  signal: AbortSignal,
  installProcessListeners: boolean,
): Promise<void> {
  if (signal.aborted) return Promise.resolve()

  return new Promise((resolve) => {
    const done = () => {
      signal.removeEventListener('abort', done)
      if (installProcessListeners) {
        process.removeListener('SIGINT', done)
        process.removeListener('SIGTERM', done)
      }
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
    if (installProcessListeners) {
      process.once('SIGINT', done)
      process.once('SIGTERM', done)
    }
  })
}

/** Default age before an unconfirmed `pending` file is treated as an orphan. */
const DEFAULT_PENDING_TTL_MS = 30 * 60_000
/**
 * Public storage facade exposed as `app.storage`. Object-level operations live
 * on the per-bucket adapters; this surface offers the app-wide deletes that
 * must also clean the file-meta row.
 */
export interface StorageFacade {
  /** Delete a file row and purge all underlying storage derivatives. */
  delete(fileId: string): Promise<void>
  /** Low-level access to the underlying storage adapter for a bucket. */
  bucket(name: string): StorageAdapter | undefined
  /**
   * Reap stale `pending` uploads older than `olderThanMs` (default 30m). Runs
   * only when explicitly invoked by the host or local scheduler. Returns
   * the count reaped.
   */
  sweep(olderThanMs?: number): Promise<number>
  /**
   * Get a public or presigned download URL for a file key.
   * A public bucket with a public base URL (a per-bucket platform's public
   * bucket, or a bucket's own `s3.publicUrl`) gives its public URL. Otherwise a
   * presigned S3 URL when S3 is configured, or the local proxy route
   * `/api/files/...` in development.
   */
  getUrl(
    key: string,
    opts?: { bucket?: string; expiresIn?: number },
  ): Promise<string>
  /**
   * The permanent public URL of a file in a public bucket, for pages, emails and
   * link previews. Undefined when the bucket is private or has no public base
   * URL (then use `getUrl` or `/api/files/<key>`). The bucket is the key's first
   * path segment unless `opts.bucket` names it.
   */
  publicUrl(key: string, opts?: { bucket?: string }): string | undefined
  /**
   * Upload bytes as a ready file and register it in file_meta so it is
   * accessible via `GET /api/files/<key>`. Use this for server-generated
   * files (e.g. generated PDFs) that are not uploaded by end-users.
   */
  upload(
    key: string,
    body: ArrayBuffer | Uint8Array,
    contentType: string,
    opts?: { ownerId?: string; filename?: string },
  ): Promise<void>
}

export type AppStartWorkerOptions = Omit<StartWorkerOptions, 'tick' | 'drain'>
export type AppRunWorkerOptions = AppStartWorkerOptions & {
  /**
   * Permit process-local realtime in a standalone worker.
   *
   * Use only when job handlers never call ctx.realtime.publish(). Publications
   * made through the memory broker cannot reach SSE clients in another process.
   */
  allowProcessLocalRealtime?: boolean
}
/** Bucket names declared in a storage config; `string` when unknowable. */
export type BucketNamesOf<TStorage> = [TStorage] extends [false]
  ? never
  : TStorage extends {
        buckets: infer B extends Record<string, unknown>
      }
    ? keyof B & string
    : string

export type BunderstackApp<
  TSchema extends Record<string, unknown>,
  TAccess extends Record<string, TableAccessInput> | undefined = undefined,
  TBuckets extends string = string,
  TEnv extends EnvConfigInput | undefined = undefined,
  TJobsDefs extends JobsDefs | undefined = undefined,
  TCustomApiRouter extends AnyORPCRouter | undefined = undefined,
  TRealtime = undefined,
  TMessaging extends MessagingConfig | undefined = undefined,
  TAuthConfig extends BetterAuthConfig = BetterAuthConfig,
> = {
  handler: (req: Request) => Promise<Response>
  db: DbFor<TSchema>
  auth: BunderstackAuth<TAuthConfig>
  storage: StorageFacade
  /** Validated env: bunderstack's base vars plus the config's `env` extension. */
  env: ValidatedEnv<TEnv>
  /** Named, provider-specific outbound messaging channels. */
  messaging: MessagingFacadesFor<TMessaging>
  /** People the application writes to, users or not. */
  contacts: ContactsFacade
  /** Job queue facade; always present — enqueue throws when jobs aren't configured. */
  jobs: JobsFacade<
    TJobsDefs extends JobsDefs ? TJobsDefs : Record<never, never>,
    TSchema
  >
  /** Typed custom row publication; enabled=false/no-op when realtime is off. */
  realtime: RealtimeFacade<TSchema>
  /**
   * Error and performance reporting to Bunderhost. A no-op without the
   * platform's variables; `captureException` lets application code report
   * what it caught and handled itself.
   */
  telemetry: Telemetry
  /**
   * Adds the app's security headers (the `securityHeaders` option) to a
   * response the server entry made itself: a page, a static file.
   * `app.handler`'s responses carry them already. Use `withSecurityHeaders`
   * from `bunderstack/start` rather than calling it per response.
   */
  secureResponse: (request: Request, response: Response) => Response
  startWorker(options?: AppStartWorkerOptions): Promise<WorkerHandle>
  /** Run a queue worker until aborted, then close the application. */
  runWorker(options?: AppRunWorkerOptions): Promise<void>
  close(): Promise<void>
  /** True when this process is running the background tick loop. */
  readonly backgroundRunning: boolean
  readonly status: LifecycleStatus
  readonly signal: AbortSignal
  /**
   * Type-only carrier for client inference (`createClient<typeof app>()`).
   * Never assigned at runtime.
   */
  readonly $inferClient?: {
    schema: TSchema
    access: TAccess
    buckets: TBuckets
    api: MergeApiRouterTypes<
      UnifiedApiRouter<
        CrudApiRouterFor<
          TSchema,
          TAccess,
          [TRealtime] extends [false | undefined] ? false : true
        >,
        TCustomApiRouter
      >,
      [TRealtime] extends [false | undefined] ? {} : RealtimeApiRouter
    >
  }
}

export function materializeBunderstack<
  TSchema extends Record<string, unknown>,
  const TAccess extends Record<string, TableAccessInput> | undefined =
    undefined,
  const TStorage extends StorageOption | undefined = undefined,
  const TEnv extends EnvConfigInput | undefined = undefined,
  const TJobsDefs extends JobsDefs | undefined = undefined,
  TCustomApiRouter extends AnyORPCRouter | undefined = undefined,
  const TRealtime extends BunderstackConfig<
    TSchema,
    TAccess,
    TStorage,
    TEnv,
    TCustomApiRouter
  >['realtime'] = undefined,
  const TMessaging extends MessagingConfig | undefined = undefined,
  const TAuthConfig extends BetterAuthConfig = BetterAuthConfig,
  const TSession extends
    | SessionUserConfig<Record<string, unknown>>
    | undefined = undefined,
>(
  options: BunderstackConfig<
    TSchema,
    TAccess,
    TStorage,
    TEnv,
    TCustomApiRouter,
    TAuthConfig,
    TSession
  > & {
    realtime?: TRealtime
    messaging?: TMessaging
    jobs?:
      | TJobsDefs
      | ((
          j: BunderstackJobsBuilder<TSchema, ValidatedEnv<TEnv>, TMessaging>,
        ) => TJobsDefs)
  },
  source: Record<string, string | undefined>,
  overrides?: RuntimeOverrides,
  env?: ValidatedEnv<TEnv>,
): Promise<
  BunderstackApp<
    TSchema,
    TAccess,
    BucketNamesOf<TStorage>,
    TEnv,
    TJobsDefs,
    TCustomApiRouter,
    TRealtime,
    TMessaging,
    TAuthConfig
  >
>
export async function materializeBunderstack<
  TSchema extends Record<string, unknown>,
  const TAccess extends Record<string, TableAccessInput> | undefined =
    undefined,
  const TStorage extends StorageOption | undefined = undefined,
  const TEnv extends EnvConfigInput | undefined = undefined,
  TCustomApiRouter extends AnyORPCRouter | undefined = undefined,
  const TRealtime extends BunderstackConfig<
    TSchema,
    TAccess,
    TStorage,
    TEnv,
    TCustomApiRouter
  >['realtime'] = undefined,
  const TMessaging extends MessagingConfig | undefined = undefined,
  const TAuthConfig extends BetterAuthConfig = BetterAuthConfig,
  const TSession extends
    | SessionUserConfig<Record<string, unknown>>
    | undefined = undefined,
>(
  options: BunderstackConfig<
    TSchema,
    TAccess,
    TStorage,
    TEnv,
    TCustomApiRouter,
    TAuthConfig,
    TSession
  > & {
    realtime?: TRealtime
    messaging?: TMessaging
    jobs?:
      | JobsDefs
      | ((
          j: BunderstackJobsBuilder<TSchema, ValidatedEnv<TEnv>, TMessaging>,
        ) => JobsDefs)
  },
  source: Record<string, string | undefined>,
  overrides: RuntimeOverrides = {},
  inspectedEnv?: ValidatedEnv<TEnv>,
): Promise<
  BunderstackApp<
    TSchema,
    TAccess,
    BucketNamesOf<TStorage>,
    TEnv,
    JobsDefs | undefined,
    TCustomApiRouter,
    TRealtime,
    TMessaging,
    TAuthConfig
  >
> {
  const logger = overrides.logger ?? consoleLogger
  const dialect = detectDialect(options.schema)
  const jobsDefs = options.jobs as JobsDefs | undefined
  if (!inspectedEnv) {
    throw new Error('[bunderstack] runtime requires an inspected environment')
  }
  const env = inspectedEnv
  const resolvedConfig = resolveConfig(options, env, source)
  const config = {
    ...resolvedConfig,
    database: overrides.database
      ? { ...resolvedConfig.database, ...overrides.database }
      : resolvedConfig.database,
    storage: overrides.resolvedStorage ?? resolvedConfig.storage,
  }
  // Merge bunderstack's internal tables (file-meta, idempotency) into the
  // schema used for the db client + provisioning. CRUD/access stay on the USER
  // schema so internal tables never get a CRUD route.
  const mergedSchema = withInternalTables(options.schema)
  const lifecycle = new Lifecycle()
  // Reports to Bunderhost only when the platform supplied the two variables;
  // a local process never sends anything.
  const telemetryConfig = telemetryFromEnv(env, {
    runtime: 'bunderstack',
    version: BUNDERSTACK_VERSION,
  })
  const telemetry: Telemetry = telemetryConfig
    ? createTelemetry(telemetryConfig, { logger })
    : noopTelemetry
  if (telemetryConfig) {
    telemetry.start()
    lifecycle.add(() => telemetry.stop())
    if (typeof process !== 'undefined' && typeof process.on === 'function')
      lifecycle.add(installProcessTelemetry(telemetry))
  }
  const {
    db,
    driver,
    close: closeDatabase,
  } = await createDb(mergedSchema, {
    ...config.database,
    dialect,
  })
  const messaging = createMessaging(
    (options.messaging ?? {}) as MessagingConfig,
    {
      env,
      db,
      adapterOverrides: overrides.messagingAdapters,
    },
  ) as MessagingFacadesFor<TMessaging>
  const contacts = createContacts({
    db,
    secret: env.AUTH_SECRET,
    appUrl: env.APP_URL,
    config: options.contacts,
  })
  if (closeDatabase) lifecycle.add(closeDatabase)
  try {
    // `db` is typed with the merged schema (user tables + internal tables) so the
    // storage/idempotency code can query the internal tables. The public surface
    // and CRUD only expose the USER schema. TS can widen the merged-schema db type
    // on its own (storage/auth pass `db` directly), but it can't *narrow* a
    // generic schema view, so this single intentional cast produces the
    // user-facing, per-dialect db type. See `app.db` / crud below.
    const userDb = db as unknown as DbFor<TSchema>
    // An `auth` builder gets the user-facing db, so better-auth hooks in another
    // file can write through the app's own connection without importing the app.
    const authConfig = withManagedIdentity(
      resolveAuthConfig(config.auth, { db: userDb, env }),
      env,
      options.schema as Record<string, unknown>,
    )
    const authEmail =
      options.messaging?.email?.kind === 'email'
        ? ((messaging as Record<string, unknown>).email as EmailFacade)
        : undefined
    const buildAuth = () =>
      createAuth<TAuthConfig>(
        db,
        withEmailAuthDefaults(
          authConfig,
          authEmail ?? ({ send: async () => ({}) } satisfies EmailFacade),
          Boolean(authEmail),
        ),
        dialect,
        options.schema as Record<string, unknown>,
      )
    // Internal routers consume the narrow AuthSessionResolver contract, not the
    // raw better-auth instance. app.auth still exposes `auth` unchanged. An app
    // whose schema declares no better-auth models runs no better-auth at all: no
    // resolver (every session is null), no `/api/auth` routes, no auth OpenAPI,
    // and the instance behind `app.auth` is only built if something touches it.
    const missingModels = missingAuthModels(
      options.schema as Record<string, unknown>,
      authConfig,
    )
    const authEnabled = missingModels.length === 0
    if (!authEnabled && options.auth !== undefined) {
      logger.warn(
        `[bunderstack] auth is configured, but the schema is ` +
          `missing better-auth tables: ${missingModels
            .map((model) => `\`${model}\``)
            .join(', ')}. Every session resolves to null and /api/auth is ` +
          `not served until they are part of the schema.`,
      )
    }
    const auth = authEnabled ? buildAuth() : lazyAuth(buildAuth)
    const declaredAuthResolver =
      options.authResolver ??
      (authEnabled
        ? toAuthSessionResolver(auth as unknown as Auth, options.session)
        : undefined)
    const authResolver = overrides.authResolver
      ? {
          api: {
            async getSession({ headers }: { headers: Headers }) {
              return (
                (await overrides.authResolver!.api.getSession({ headers })) ??
                (await declaredAuthResolver?.api.getSession({ headers })) ??
                null
              )
            },
          },
        }
      : declaredAuthResolver
    const resolvedAccess = validateAndResolveAccess(
      options.schema,
      options.access,
    )
    const realtimeBufferSize =
      typeof config.realtime === 'object'
        ? config.realtime.bufferSize
        : undefined
    const realtimeResumeSeconds =
      typeof config.realtime === 'object'
        ? config.realtime.resumeSeconds
        : undefined
    const configuredRedisUrl = config.realtime
      ? resolveRealtimeRedisUrl(config.realtime, env, source)
      : undefined
    const redisUrl = overrides.forceMemoryRealtime
      ? undefined
      : configuredRedisUrl
    const publisher = config.realtime
      ? redisUrl
        ? (() => {
            const redis = new Bun.RedisClient(redisUrl)
            const subscriber = redis.duplicate()
            lifecycle.add(async () => {
              redis.close()
              ;(await subscriber).close()
            })
            return createRedisRealtimePublisher(redis, subscriber, {
              prefix: source.BUNDERSTACK_REALTIME_PREFIX ?? 'bunderstack:',
              maxBufferedEvents: realtimeBufferSize,
              resumeSeconds: realtimeResumeSeconds,
            })
          })()
        : createMemoryRealtimePublisher({
            maxBufferedEvents: realtimeBufferSize,
            resumeSeconds: realtimeResumeSeconds,
          })
      : undefined
    const runtimeRealtimeTransport: RealtimeTransport = !publisher
      ? 'disabled'
      : redisUrl
        ? 'redis'
        : 'memory'
    const realtime = createRealtimeFacade<TSchema>(
      publisher,
      runtimeRealtimeTransport,
      options.schema,
      logger,
    )
    const registry = createBucketStorages(config.storage)
    const storageOperations = createStorageOperations({
      registry,
      db,
    })
    const storageApiRouter = buildStorageApiRouter(registry, storageOperations)
    const realtimeApiRouter = buildRealtimeApiRouter(publisher, resolvedAccess)
    const storage: StorageFacade = {
      async delete(fileId) {
        const bucketName = fileId.split('/')[0] ?? ''
        const entry = registry.get(bucketName)
        if (entry) {
          await deleteFileWithDerivatives(entry.adapter, db, fileId)
        } else {
          // Unknown bucket: no adapter to clean, but still drop the meta row.
          await deleteFileMetaRow(db, fileId)
        }
      },
      bucket(name) {
        return registry.get(name)?.adapter
      },
      sweep(olderThanMs = DEFAULT_PENDING_TTL_MS) {
        return sweepOrphans(registry, db, olderThanMs)
      },
      publicUrl(key, opts = {}) {
        const entry = registry.get(opts.bucket ?? key.split('/')[0] ?? '')
        if (entry?.bucket.visibility !== 'public') return undefined
        return entry.adapter.publicUrlFor?.(key)
      },
      async getUrl(key, opts = {}) {
        const bucketName =
          opts.bucket ?? key.split('/')[0] ?? config.storage.defaultBucket
        const entry = registry.get(bucketName)
        const adapter = entry?.adapter
        if (entry?.bucket.visibility === 'public') {
          const url = adapter?.publicUrlFor?.(key)
          if (url) return url
        }
        if (adapter?.presignGet) {
          return adapter.presignGet(key, {
            expiresIn: opts.expiresIn ?? 3600,
          })
        }
        return `/api/files/${key}`
      },
      async upload(key, body, contentType, opts = {}) {
        const bucketName = key.split('/')[0] ?? ''
        const adapter = registry.get(bucketName)?.adapter
        if (!adapter) throw new Error(`Unknown bucket: ${bucketName}`)
        const u8 = body instanceof Uint8Array ? body : new Uint8Array(body)
        const buf: ArrayBuffer = u8.buffer.slice(
          u8.byteOffset,
          u8.byteOffset + u8.byteLength,
        ) as ArrayBuffer
        await adapter.upload(key, buf, contentType)
        await insertReadyFile(db, {
          fileId: key,
          bucket: bucketName,
          ownerId: opts.ownerId ?? null,
          scopeJson: null,
          filename: opts.filename ?? key.split('/').at(-1) ?? null,
          contentType,
          size: buf.byteLength,
        })
      },
    }
    const storageConfigured = Boolean(options.storage)
    // The storage sweep used to be a hardcoded maintenance route. It is an
    // ordinary cron now, so it inherits retries, timeout and onFailed.
    const withSweep: JobsDefs | undefined = storageConfigured
      ? {
          ...jobsDefs,
          [STORAGE_SWEEP_JOB_NAME]: {
            kind: 'cron',
            schedule: STORAGE_SWEEP_SCHEDULE,
            handler: async () => {
              await storage.sweep()
            },
          },
        }
      : jobsDefs
    // Broadcasts ride on a worker the application already runs, so an app
    // without background work does not start polling for them.
    const sendsEmail = Object.values(
      (options.messaging ?? {}) as MessagingConfig,
    ).some((descriptor) => descriptor.kind === 'email')
    const resolvedDefs: JobsDefs | undefined =
      withSweep && sendsEmail
        ? {
            ...withSweep,
            [BROADCAST_JOB_NAME]: broadcastJob({
              db,
              messaging: messaging as Record<string, unknown>,
              secret: env.AUTH_SECRET,
              appUrl: env.APP_URL,
              contactsConfig: options.contacts,
              environmentId: env.BUNDERHOST_ENVIRONMENT_ID,
            }) as never,
          }
        : withSweep

    const jobRunner = resolvedDefs
      ? createJobRunner({
          db,
          defs: resolvedDefs,
          ctx: { db: userDb, env, messaging, contacts, storage, realtime },
          logger,
          telemetry,
        })
      : undefined
    let enqueueNow: number | undefined
    const jobs = {
      async enqueue(name: string, input?: unknown, opts?: EnqueueOptions) {
        if (!resolvedDefs) {
          throw new Error(
            '[bunderstack] no jobs configured — add a `jobs` key to bunderstack',
          )
        }
        const { tx, ...enqueueOptions } = opts ?? {}
        const now = enqueueNow ?? Date.now()
        const result = await enqueueJob(
          enqueueTarget(db, tx),
          resolvedDefs,
          name,
          input,
          enqueueOptions,
          now,
          tx === undefined,
        )
        // A worker in this process sleeps until its next due work; this job
        // may come due before that.
        jobRunner?.notify(enqueueRunAt(enqueueOptions, now))
        return result
      },
      tick(now?: number) {
        return jobRunner
          ? jobRunner.tick(now)
          : Promise.resolve({ claimed: 0, ran: 0, failed: 0 })
      },
    }
    if (jobRunner) jobRunner.setJobsFacade(jobs)
    const inboundRoutes = resolveInboundRoutes(
      (options.messaging ?? {}) as MessagingConfig,
      resolvedDefs,
      env,
    )
    const inbound =
      inboundRoutes.length > 0
        ? createInboundReceiver({
            db,
            routes: inboundRoutes,
            enqueue: (name, input, opts) => jobs.enqueue(name, input, opts),
          })
        : undefined
    overrides.captureTestingHandle?.({
      receive: async (payload) => {
        if (!inbound) {
          throw new Error(
            '[bunderstack] no channel receives mail — declare one with receive: true and a jobs.inbound handler',
          )
        }
        return inbound.accept(payload)
      },
      async tick(now) {
        const previous = enqueueNow
        enqueueNow = now
        try {
          return await jobs.tick(now)
        } finally {
          enqueueNow = previous
        }
      },
      inspect: (now) =>
        jobRunner
          ? jobRunner.inspect(now)
          : Promise.resolve({ runnable: 0, failed: [], jobs: [] }),
    })
    const startWorker = async (
      options: AppStartWorkerOptions = {},
    ): Promise<WorkerHandle> => {
      if (!jobRunner) {
        throw new Error('[bunderstack] no queue jobs configured')
      }
      if (lifecycle.status !== 'ready') {
        throw new Error('[bunderstack] application lifecycle is closed')
      }
      const signal = options.signal
        ? AbortSignal.any([lifecycle.signal, options.signal])
        : lifecycle.signal
      const handle = startJobWorker({
        ...options,
        // Embedded beside the code that enqueues, the worker is woken by each
        // enqueue; its interval only bounds how late it sees other processes'.
        pollIntervalMs: options.pollIntervalMs ?? EMBEDDED_POLL_INTERVAL_MS,
        signal,
        tick: (now, until) => jobRunner.pump(now, until),
        drain: () => jobRunner.drain(),
      })
      const unregister = lifecycle.add(() => handle.close())
      void handle.closed.finally(unregister)
      return handle
    }
    const runWorker = async (
      options: AppRunWorkerOptions = {},
    ): Promise<void> => {
      if (
        realtime.transport === 'memory' &&
        !options.allowProcessLocalRealtime
      ) {
        throw new Error(
          '[bunderstack] runWorker() cannot deliver realtime events through the in-memory broker. Configure REDIS_URL or realtime.redis, embed the worker with startWorker(), or pass allowProcessLocalRealtime: true only when jobs never publish realtime.',
        )
      }
      const {
        allowProcessLocalRealtime: _allowProcessLocalRealtime,
        ...workerOptions
      } = options
      const handle = await startWorker({
        ...workerOptions,
        pollIntervalMs:
          workerOptions.pollIntervalMs ?? DEDICATED_POLL_INTERVAL_MS,
      })
      try {
        const signal = workerOptions.signal
          ? AbortSignal.any([lifecycle.signal, workerOptions.signal])
          : lifecycle.signal
        await waitForWorkerShutdown(signal, !workerOptions.signal)
      } finally {
        await handle.close()
        await lifecycle.close()
      }
    }
    const crudApiRouter = buildCrudApiRouter<
      TSchema,
      TAccess,
      [TRealtime] extends [false | undefined] ? false : true
    >(options.schema, userDb, {
      access: resolvedAccess,
      idempotency: options.idempotency,
      realtime,
      livePublisher: publisher,
    })

    const customApiRouter = options.api as TCustomApiRouter | undefined

    const readinessProbes = createReadinessProbes(userDb)
    const queueJobsDeclared = Object.values(options.jobs ?? {}).some(
      (def) => def.kind === 'job',
    )
    const readiness = () =>
      buildReadinessReport({
        ...readinessProbes,
        queueJobsDeclared,
        ...(env.BUNDERSTACK_REVISION === undefined
          ? {}
          : { revision: env.BUNDERSTACK_REVISION }),
      })

    const nativeRouter = buildApiRouter({
      crud: crudApiRouter as Record<string, unknown>,
      storage: storageApiRouter as Record<string, unknown>,
      realtime: realtimeApiRouter as Record<string, unknown> | undefined,
      custom: customApiRouter as Record<string, unknown> | undefined,
      // Outermost, so every procedure is timed and an unhandled throw is
      // captured regardless of what the application's middleware does.
      middleware: telemetry.enabled
        ? [telemetryMiddleware(telemetry), ...(options.middleware ?? [])]
        : options.middleware,
      readiness,
    }) as any

    const authOpenAPISpecRaw =
      options.openapi &&
      authEnabled &&
      auth.api &&
      'generateOpenAPISchema' in auth.api &&
      typeof auth.api.generateOpenAPISchema === 'function'
        ? await auth.api.generateOpenAPISchema()
        : undefined

    const authOpenAPISpec = authOpenAPISpecRaw
      ? normalizeForeignOpenAPISpec(authOpenAPISpecRaw, {
          prefix: '/api/auth',
          source: 'auth',
        })
      : undefined

    await buildApiRegistry({
      nativeRouter,
      foreignSpecs: authOpenAPISpec ? [authOpenAPISpec] : [],
      reservedCoreHandles: new Set([
        'health',
        'readiness',
        ...(publisher ? ['realtime.changes'] : []),
        ...[...registry.keys()].flatMap((name) =>
          [
            'prepareUpload',
            'upload',
            'confirmUpload',
            'download',
            'delete',
          ].map((operation) => `files.${name}.${operation}`),
        ),
      ]),
    })

    const valibotConverter = new ValibotToJsonSchemaConverter()

    const combinedOpenAPISpec = options.openapi
      ? mergeOpenAPISpecs({
          nativeSpec: await new OpenAPIGenerator({
            converters: [
              valibotConverter,
              {
                condition: (schema: any) =>
                  Boolean(
                    schema?.['~standard'] && !schema['~standard'].jsonSchema,
                  ),
                convert: (schema: any) => {
                  const vendor = schema?.['~standard']?.vendor ?? 'unknown'
                  throw new OpenAPIGeneratorError(
                    `No JSON Schema converter is configured for Standard Schema vendor "${vendor}"`,
                  )
                },
              },
            ],
          }).generate(nativeRouter),
          authSpec: authOpenAPISpec,
        })
      : undefined

    const openapiHandler = new OpenAPIHandler(nativeRouter, {
      // Query strings and form bodies are strings; this coerces them to the
      // types each procedure's input schema declares, so schemas stay honest
      // (`v.number()`, not a string-union pipe) and REST matches RPC.
      plugins: [
        new SmartCoercionHandlerPlugin({ converters: [valibotConverter] }),
      ],
      customErrorResponseBodyEncoder: (error: any) => {
        // oRPC v2 errors have no `status`; derive it from the code, as the
        // handler does, so only real 5xx responses get this label.
        if (httpStatusOf(error) >= 500) {
          logger.error(
            '[bunderstack-api] 500 Internal Server Error:',
            error?.cause ?? error,
          )
        }
        return {
          error: error.message,
          code: error.data?.code ?? error.code,
          // oRPC reports schema failures as `data.issues`; forwarding them tells
          // the client which field was rejected instead of just "invalid".
          ...(error.data?.details !== undefined
            ? { details: error.data.details }
            : error.data?.issues !== undefined
              ? { details: error.data.issues }
              : {}),
        }
      },
      interceptors: [
        async (options) => {
          const res = await options.next()
          if (options.context.resHeaders) {
            options.context.resHeaders.forEach(
              (v: string, k: string) => (res.headers[k] = v),
            )
          }
          return res
        },
      ],
    })
    // No custom error encoding here: the RPC protocol owns its error body, and
    // `mapBunderstackErrors` already logs unhandled procedure errors for every
    // transport before rethrowing them.
    const rpcHandler = new RPCHandler(nativeRouter)

    const apiHandler = async (req: Request): Promise<Response | null> => {
      const urlString = typeof req === 'string' ? (req as string) : req.url
      if (!urlString) return null
      const url = new URL(urlString, 'http://localhost')
      if (
        combinedOpenAPISpec &&
        url.pathname === '/api/openapi.json' &&
        req.method === 'GET'
      ) {
        return new Response(JSON.stringify(combinedOpenAPISpec), {
          headers: { 'Content-Type': 'application/json' },
        })
      }

      const apiCtx = createApiContext(
        {
          db: userDb,
          env,
          storage,
          messaging,
          contacts,
          jobs,
          realtime,
          auth: auth as unknown as AuthInstance,
          authResolver,
          logger,
        },
        req,
      )

      if (url.pathname.startsWith('/api/rpc')) {
        const res = await rpcHandler.handle(req, {
          prefix: '/api/rpc',
          context: apiCtx,
        })
        if (res.matched) return res.response
      }

      const openapiRes = await openapiHandler.handle(req, { context: apiCtx })
      if (openapiRes.matched) return openapiRes.response

      return null
    }

    const secureResponse = createSecurityHeaders(options.securityHeaders)
    const route = buildHandler({
      authHandler: authEnabled ? (req) => auth.handler(req) : undefined,
      apiHandler,
      inboundHandler: inbound ? (req) => inbound.handle(req) : undefined,
      contactsHandler: createContactsHandler(contacts, options.contacts),
      rateLimit: options.rateLimit,
    })
    const handler = async (req: Request) =>
      secureResponse(req, await route(req))

    // Hidden handle for the optional `bunderstack/provision` entry. Kept off the
    // public type so provisioning stays opt-in (and drizzle-kit out of this
    // module graph).
    const provisionInternals: ProvisionInternals = {
      db,
      schema: mergedSchema,
      databaseUrl: config.database.url,
      migrationsFolder: config.database.migrations,
      dialect,
      driver,
      adapter: config.database.adapter,
      userSchema: options.schema as Record<string, unknown>,
      env,
      ...(config.database.seed ? { seed: config.database.seed } : {}),
      seedRequested: seedRequested(source),
    }
    // A host applies the migrations before it starts the application, and
    // many applications never call `provision(app)` themselves. So a process
    // that was asked to seed does it here when every committed migration is
    // already in the database, before background work starts writing. With
    // migrations still to apply, `provision(app)` seeds after applying them.
    // The runner is loaded only on request: nothing else pays for it.
    if (provisionInternals.seedRequested && provisionInternals.seed) {
      const { seedAtStart } = await import('./seed-runtime')
      await seedAtStart(provisionInternals)
    }

    // Topology is a deployment concern: the role decides whether this process
    // runs background work, so application code never has to.
    const roleWantsWorker =
      env.BUNDERSTACK_ROLE === 'all' || env.BUNDERSTACK_ROLE === 'worker'
    const autoStart =
      overrides.backgroundAutoStart === false
        ? false
        : (options.background?.autoStart ??
          (roleWantsWorker && resolvedDefs !== undefined))
    let backgroundRunning = false
    if (autoStart) {
      // A `worker` process serves no requests, so it hears no enqueues.
      await startWorker({
        pollIntervalMs:
          options.background?.pollIntervalMs ??
          (env.BUNDERSTACK_ROLE === 'worker'
            ? DEDICATED_POLL_INTERVAL_MS
            : EMBEDDED_POLL_INTERVAL_MS),
      })
      backgroundRunning = true
    }

    const app: BunderstackApp<
      TSchema,
      TAccess,
      BucketNamesOf<TStorage>,
      TEnv,
      JobsDefs | undefined,
      TCustomApiRouter,
      TRealtime,
      TMessaging,
      TAuthConfig
    > = {
      handler,
      // Internal tables live on the runtime db but stay out of the public type.
      db: userDb,
      auth,
      storage,
      env,
      messaging,
      contacts,
      realtime,
      // Runtime facade is untyped (JobsRuntimeFacade); the generic-typed field
      // narrows `enqueue` per-app from the declared job defs — same relationship
      // as `userDb` above.
      jobs: jobs as never,
      telemetry,
      secureResponse,
      startWorker,
      runWorker,
      close: () => lifecycle.close(),
      backgroundRunning,
      get status() {
        return lifecycle.status
      },
      signal: lifecycle.signal,
    }

    ;(app as WithProvisionInternals)[PROVISION_INTERNALS] = provisionInternals

    return app
  } catch (cause) {
    try {
      await lifecycle.close()
    } catch (cleanupCause) {
      throw new AggregateError(
        [cause, cleanupCause],
        '[bunderstack] application initialization failed and cleanup failed',
      )
    }
    throw cause
  }
}

export { listSpec } from './api/list-spec'
export type { ListSpecOptions } from './api/list-spec'
export type { BunderstackDb, BunderstackTx } from './db'
export { MAX_LIST_LIMIT } from './list-query'
export { BunderstackError } from './errors'
export type { BunderstackErrorCode } from './errors'
export { resolveConfig, resolveAuthConfig, defineAuth } from './config'
export type {
  AuthConfigContext,
  AuthConfigFactory,
  AuthConfigInput,
  BetterAuthConfig,
  BunderstackConfig,
  ResolvedConfig,
} from './config'
export { validateEnv, createClientEnv, BunderstackEnvError } from './env'
export type { EnvConfigInput, BaseEnv, ValidatedEnv } from './env'
export { buildManifest, parseManifest } from './manifest'
export type { BunderstackManifest, ManifestEnvVar } from './manifest'
export type { EmailMessage, EmailAdapter } from './email'
export { createJobsBuilder } from './jobs/index'
export type {
  BunderstackJobContext,
  BunderstackJobsBuilder,
  BackgroundDefinition,
  BackgroundDefs,
  CronDefinition,
  CronInvocation,
  DedupeUntil,
  EnqueueOptions,
  EnqueueTransaction,
  JobContext,
  JobDefinition,
  JobsDefs,
  JobsFacade,
  JobsRuntimeFacade,
  QueueJobDefinition,
  QueueJobKeys,
  TypedEnqueueOptions,
  RunWorkerOptions,
  StartWorkerOptions,
  WorkerHandle,
} from './jobs/index'
export {
  defineSessionUser,
  defineAccess,
  validateAndResolveAccess,
  checkAccess,
  AUTH_TABLE_NAMES,
} from './access'
export type {
  TableAccessInput,
  OperationRule,
  AccessContext,
  AccessUser,
  AccessUserBase,
  SessionUserConfig,
  SessionUserExtraOf,
  SessionUserSource,
} from './access'
export {
  typeid,
  generate as generateTypeId,
  parse as parseTypeId,
  asTypeId,
} from './typeid'
export type { TypeId } from './typeid'
export type {
  DatabaseAdapter,
  DatabaseConnection,
  DatabaseConnectionResult,
} from './database/adapter'
export type { StorageAdapter } from './storage/index'
export type {
  StorageConfigInput,
  BucketConfigInput,
  ResolvedBucket,
} from './storage/buckets'
// StorageFacade is declared+exported inline above.
export type { TransformSpec } from './storage/thumbnails'
export type { RealtimeAction } from './realtime/publisher'
export { createRealtimeFacade } from './realtime/facade'
export type {
  RealtimeFacade,
  RealtimeTransport,
  SchemaTable,
} from './realtime/facade'

export { createApiBuilder, defineApi } from './api/builder'
export type { BunderstackApiBuilder, ApiFactory } from './api/builder'
// Needed to declare shared middleware over the app's context, e.g.
// `os.$context<ApiContext<typeof schema>>().middleware(...)`.
export type { ApiContext } from './api/context'
export type {
  CrudApiRouterFor,
  ExposedApiTables,
  MergeApiRouterTypes,
  UnifiedApiRouter,
} from './api/types'
export type { TableCrudProcedures } from './api/crud-router'
export {
  buildApiRegistry,
  mergeApiRoutersStrict,
  normalizeApiPath,
  normalizeForeignOpenAPISpec,
} from './api/registry'
export { mergeOpenAPISpecs } from './api/openapi'

/**
 * Receiving channels paired with their `jobs.inbound` handler. The manifest
 * already refused a receiving channel without exactly one handler, so a miss
 * here means the definition changed between inspection and start.
 */
function resolveInboundRoutes(
  messaging: MessagingConfig,
  defs: JobsDefs | undefined,
  env: Record<string, unknown>,
): InboundRoute[] {
  const managed = managedConfig(
    env.BUNDERSTACK_MESSAGING_CONFIG as string | undefined,
  )
  const routes: InboundRoute[] = []
  for (const [channel, descriptor] of Object.entries(messaging)) {
    if (!isMessagingDescriptor(descriptor) || descriptor.kind !== 'email')
      continue
    if ((descriptor.config as { receive?: boolean }).receive !== true) continue
    const job = Object.entries(defs ?? {}).find(
      ([, def]) => def.kind === 'job' && def.inbound === channel,
    )?.[0]
    if (!job) {
      throw new Error(
        `[bunderstack] messaging.${channel} receives mail but no jobs.inbound('${channel}', …) handles it`,
      )
    }
    const { provider, secret, domains } = receivingFor(
      channel,
      descriptor,
      managed,
    )
    routes.push({
      channel,
      provider,
      secret,
      domains,
      job,
    })
  }
  return routes
}
