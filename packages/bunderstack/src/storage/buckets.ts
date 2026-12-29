// src/storage/buckets.ts
import type { OperationRule, ScopeResolver } from '../access'

// ---------------------------------------------------------------------------
// Input types (developer-facing config)
// ---------------------------------------------------------------------------

export type BucketBackendInput =
  | {
      s3: {
        bucket: string
        region?: string
        endpoint?: string
        publicUrl?: string
      }
    }
  | { local: string }

export type BucketConfigInput = {
  visibility?: 'public' | 'private'
  access?: {
    create?: OperationRule
    get?: OperationRule
    delete?: OperationRule
  }
  upload?: { maxSize?: string | number; accept?: string[] }
  transforms?: boolean
  scope?: {
    read?: ScopeResolver
    write?: ScopeResolver
  }
  quota?: { perUser?: string | number; perScope?: string | number }
} & Partial<BucketBackendInput>

export type StorageConfigInput = {
  s3?: true | { endpoint?: string }
  local?: true | string
  defaultBucket?: string
  buckets?: Record<string, BucketConfigInput>
  /**
   * How a hosting platform should provision the buckets. `'shared'` (default):
   * one physical bucket holds every logical bucket as a key prefix.
   * `'per-bucket'`: each declared bucket gets its own physical bucket, made
   * publicly readable when its visibility is `public`, with its own key, passed
   * in `BUNDERSTACK_STORAGE_CONFIG`. Written to the blueprint, where the host
   * reads it. Bucket names must then be DNS-safe (see `PER_BUCKET_NAME`).
   */
  provisioning?: StorageProvisioning
}

export type StorageProvisioning = 'shared' | 'per-bucket'

/**
 * What an application passes as `storage`: its buckets, or `false` for an
 * application that keeps no files. With `false` there is no bucket, no
 * `/api/files` route answers, no storage sweep runs, and the blueprint has no
 * storage section, so a host provisions no bucket for it.
 */
export type StorageOption = StorageConfigInput | false

/** Whether the application declared `storage: false`: it has no bucket at all. */
export function keepsNoFiles(
  storage: Pick<ResolvedStorageBuckets, 'buckets'>,
): boolean {
  return storage.buckets.size === 0
}

// ---------------------------------------------------------------------------
// Resolved types (internal)
// ---------------------------------------------------------------------------

export type ResolvedBackend =
  | { type: 'local'; path: string }
  | {
      type: 's3'
      bucket: string
      region: string
      endpoint?: string
      accessKeyId: string
      secretAccessKey: string
      publicUrl?: string
    }

export type ResolvedBucket = {
  name: string
  backend: ResolvedBackend
  visibility: 'public' | 'private'
  access: { create: OperationRule; get: OperationRule; delete: OperationRule }
  upload?: { maxSizeBytes?: number; accept?: string[] }
  transforms: boolean
  readScope?: ScopeResolver
  writeScope?: ScopeResolver
  quota?: { perUserBytes?: number; perScopeBytes?: number }
}

export type ResolvedStorageBuckets = {
  defaultBucket: string
  buckets: Map<string, ResolvedBucket>
  provisioning: StorageProvisioning
}

// ---------------------------------------------------------------------------
// parseSize
// ---------------------------------------------------------------------------

const SIZE_UNITS: Record<string, number> = {
  b: 1,
  kb: 1024,
  mb: 1024 * 1024,
  gb: 1024 * 1024 * 1024,
}

export function parseSize(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
      throw new Error(`[bunderstack] invalid size "${value}"`)
    }
    return value
  }

  const trimmed = value.trim()
  if (trimmed === '') throw new Error(`[bunderstack] invalid size "${value}"`)

  const match = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i.exec(trimmed)
  if (!match) throw new Error(`[bunderstack] invalid size "${value}"`)

  const numStr = match[1]
  if (numStr === undefined)
    throw new Error(`[bunderstack] invalid size "${value}"`)
  const num = parseFloat(numStr)
  const unit = (match[2] ?? '').toLowerCase()

  if (unit === '') return Math.floor(num)

  const multiplier = SIZE_UNITS[unit]
  if (multiplier === undefined)
    throw new Error(`[bunderstack] invalid size "${value}"`)

  return Math.floor(num * multiplier)
}

// ---------------------------------------------------------------------------
// Platform override (Bunderhost & co.)
// ---------------------------------------------------------------------------

/**
 * A deployment platform that injects BUNDERSTACK_S3_ENDPOINT forces every
 * bucket onto that backend — code-level `local`/per-bucket `s3` blocks are
 * ignored so apps deploy unchanged. Logical buckets already prefix object
 * keys ("<bucket>/<uuid>"), so one physical bucket per environment suffices.
 */
function platformS3Backend(
  env: Record<string, string | undefined>,
): ResolvedBackend | undefined {
  const endpoint = env['BUNDERSTACK_S3_ENDPOINT']
  if (!endpoint) return undefined
  return {
    type: 's3',
    bucket: env['BUNDERSTACK_S3_BUCKET'] ?? '',
    region: env['BUNDERSTACK_S3_REGION'] ?? 'auto',
    endpoint,
    accessKeyId: env['BUNDERSTACK_S3_ACCESS_KEY_ID'] ?? '',
    secretAccessKey: env['BUNDERSTACK_S3_SECRET_ACCESS_KEY'] ?? '',
    publicUrl: env['BUNDERSTACK_S3_PUBLIC_URL'],
  }
}

/** One bucket of `BUNDERSTACK_STORAGE_CONFIG`, as a hosting platform writes it. */
export type PlatformBucketConfig = {
  bucket: string
  endpoint: string
  region?: string
  accessKeyId: string
  secretAccessKey: string
  visibility?: 'public' | 'private'
  /** Public base URL of the bucket; set by the platform for public buckets. */
  publicUrl?: string
}

const PLATFORM_STORAGE_CONFIG = 'BUNDERSTACK_STORAGE_CONFIG'

/**
 * A platform that provisions a physical bucket per declared bucket passes them
 * all in `BUNDERSTACK_STORAGE_CONFIG`: `{ "buckets": { "<name>": { bucket,
 * endpoint, region, accessKeyId, secretAccessKey, visibility, publicUrl } } }`.
 * Each declared bucket then reads and writes its own bucket with its own key.
 * Absent or empty means no such platform.
 */
export function platformBucketBackends(
  env: Record<string, string | undefined>,
): Map<string, ResolvedBackend> | undefined {
  const raw = env[PLATFORM_STORAGE_CONFIG]?.trim()
  if (!raw) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(
      `[bunderstack] ${PLATFORM_STORAGE_CONFIG} must be valid JSON`,
    )
  }
  const buckets = isRecord(parsed) ? parsed['buckets'] : undefined
  if (!isRecord(buckets)) {
    throw new Error(
      `[bunderstack] ${PLATFORM_STORAGE_CONFIG} must be an object with a "buckets" object`,
    )
  }
  const backends = new Map<string, ResolvedBackend>()
  for (const [name, entry] of Object.entries(buckets)) {
    if (!isRecord(entry)) {
      throw new Error(
        `[bunderstack] ${PLATFORM_STORAGE_CONFIG} bucket "${name}" must be an object`,
      )
    }
    const field = (key: keyof PlatformBucketConfig) => {
      const value = entry[key]
      return typeof value === 'string' && value !== '' ? value : undefined
    }
    const required = (key: keyof PlatformBucketConfig) => {
      const value = field(key)
      if (!value) {
        throw new Error(
          `[bunderstack] ${PLATFORM_STORAGE_CONFIG} bucket "${name}" has no ${key}`,
        )
      }
      return value
    }
    backends.set(name, {
      type: 's3',
      bucket: required('bucket'),
      region: field('region') ?? 'auto',
      endpoint: required('endpoint'),
      accessKeyId: required('accessKeyId'),
      secretAccessKey: required('secretAccessKey'),
      publicUrl: field('publicUrl'),
    })
  }
  return backends
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * A per-bucket name becomes part of a physical bucket name, so it must be valid
 * there: lowercase letters, digits and `-`, starting and ending with a letter or
 * digit, 3 to 40 characters.
 */
export const PER_BUCKET_NAME = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/

// ---------------------------------------------------------------------------
// Shared backend resolution
// ---------------------------------------------------------------------------

function resolveSharedBackend(
  input: StorageConfigInput | undefined,
  env: Record<string, string | undefined>,
): ResolvedBackend {
  if (!input) return { type: 'local', path: './uploads' }

  if ('local' in input && input.local !== undefined) {
    return {
      type: 'local',
      path: input.local === true ? './uploads' : input.local,
    }
  }

  if ('s3' in input && input.s3 !== undefined) {
    const s3Cfg = typeof input.s3 === 'object' ? input.s3 : {}
    return {
      type: 's3',
      bucket: env['S3_BUCKET'] ?? '',
      region: env['S3_REGION'] ?? 'us-east-1',
      endpoint: s3Cfg.endpoint ?? env['S3_ENDPOINT'],
      accessKeyId: env['S3_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['S3_SECRET_ACCESS_KEY'] ?? '',
    }
  }

  return { type: 'local', path: './uploads' }
}

// ---------------------------------------------------------------------------
// Per-bucket backend resolution
// ---------------------------------------------------------------------------

function resolveBucketBackend(
  bucketInput: BucketConfigInput,
  sharedBackend: ResolvedBackend,
  env: Record<string, string | undefined>,
): ResolvedBackend {
  // Platform override active → sharedBackend IS the platform backend and
  // code-level per-bucket backends are ignored.
  if (env['BUNDERSTACK_S3_ENDPOINT']) return sharedBackend
  if ('s3' in bucketInput && bucketInput.s3 !== undefined) {
    const block = bucketInput.s3
    return {
      type: 's3',
      bucket: block.bucket,
      region: block.region ?? env['S3_REGION'] ?? 'us-east-1',
      endpoint: block.endpoint ?? env['S3_ENDPOINT'],
      accessKeyId: env['S3_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['S3_SECRET_ACCESS_KEY'] ?? '',
      publicUrl: block.publicUrl,
    }
  }

  if ('local' in bucketInput && bucketInput.local !== undefined) {
    return { type: 'local', path: bucketInput.local }
  }

  return sharedBackend
}

// ---------------------------------------------------------------------------
// Bucket resolution
// ---------------------------------------------------------------------------

function resolveSingleBucket(
  name: string,
  input: BucketConfigInput,
  sharedBackend: ResolvedBackend,
  env: Record<string, string | undefined>,
): ResolvedBucket {
  const visibility = input.visibility ?? 'private'
  const backend = resolveBucketBackend(input, sharedBackend, env)

  const defaultGet: OperationRule = visibility === 'public' ? 'public' : 'owner'

  const access: ResolvedBucket['access'] = {
    create: input.access?.create ?? 'authenticated',
    get: input.access?.get ?? defaultGet,
    delete: input.access?.delete ?? 'owner',
  }

  let upload: ResolvedBucket['upload'] | undefined = undefined
  if (input.upload !== undefined) {
    upload = {}
    if (input.upload.maxSize !== undefined) {
      upload.maxSizeBytes = parseSize(input.upload.maxSize)
    }
    if (input.upload.accept !== undefined) {
      upload.accept = input.upload.accept
    }
  }

  let quota: ResolvedBucket['quota'] | undefined = undefined
  if (input.quota !== undefined) {
    quota = {}
    if (input.quota.perUser !== undefined) {
      quota.perUserBytes = parseSize(input.quota.perUser)
    }
    if (input.quota.perScope !== undefined) {
      quota.perScopeBytes = parseSize(input.quota.perScope)
    }
  }

  return {
    name,
    backend,
    visibility,
    access,
    upload,
    transforms: input.transforms ?? false,
    readScope: input.scope?.read,
    writeScope: input.scope?.write,
    quota,
  }
}

// ---------------------------------------------------------------------------
// resolveBuckets
// ---------------------------------------------------------------------------

export function resolveBuckets(
  input: StorageOption | undefined,
  env: Record<string, string | undefined> = process.env,
): ResolvedStorageBuckets {
  // No bucket at all; the name is only what a refused key would fall back to.
  if (input === false)
    return {
      defaultBucket: 'default',
      buckets: new Map(),
      provisioning: 'per-bucket',
    }
  const provisioning = input?.provisioning ?? 'shared'
  const platformBuckets = platformBucketBackends(env)
  const sharedBackend =
    platformS3Backend(env) ?? resolveSharedBackend(input, env)
  const bucketsInput = input?.buckets

  const declaredNames = bucketsInput ? Object.keys(bucketsInput) : []
  const defaultBucketName =
    input?.defaultBucket ??
    // A single declared bucket is unambiguous — treat it as the default.
    (declaredNames.length === 1 ? declaredNames[0]! : 'default')

  const buckets = new Map<string, ResolvedBucket>()
  // With the platform's per-bucket config, each bucket uses its own backend and
  // nothing else: a declared bucket the platform did not pass is an error now,
  // not a silent fallback to another bucket at first upload.
  const resolve = (name: string, bucketInput: BucketConfigInput) => {
    const bucket = resolveSingleBucket(name, bucketInput, sharedBackend, env)
    if (!platformBuckets) return bucket
    const backend = platformBuckets.get(name)
    if (!backend) {
      throw new Error(
        `[bunderstack] ${PLATFORM_STORAGE_CONFIG} has no bucket "${name}"; the platform did not provision it`,
      )
    }
    return { ...bucket, backend }
  }

  if (!bucketsInput || Object.keys(bucketsInput).length === 0) {
    // Synthesize a single default bucket
    buckets.set(defaultBucketName, resolve(defaultBucketName, {}))
    return { defaultBucket: defaultBucketName, buckets, provisioning }
  }

  if (provisioning === 'per-bucket') {
    for (const name of declaredNames) {
      if (!PER_BUCKET_NAME.test(name)) {
        throw new Error(
          `[bunderstack] storage bucket "${name}" cannot be provisioned per bucket: use 3-40 lowercase letters, digits and "-"`,
        )
      }
    }
  }

  // Validate defaultBucket is declared
  if (!(defaultBucketName in bucketsInput)) {
    throw new Error(
      `[bunderstack] defaultBucket "${defaultBucketName}" is not a declared bucket`,
    )
  }

  for (const [name, bucketInput] of Object.entries(bucketsInput)) {
    buckets.set(name, resolve(name, bucketInput))
  }

  return { defaultBucket: defaultBucketName, buckets, provisioning }
}
