import { test, expect } from 'bun:test'
import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import * as v from 'valibot'

import { bunderstackJobs } from './internal-tables'
import { buildManifest, parseManifest } from './manifest'
import { resend } from './messaging'
import { resolveBuckets } from './storage/buckets'

const posts = sqliteTable('app_posts', { id: text('id').primaryKey() })
const accounts = sqliteTable('app_accounts', { id: text('id').primaryKey() })
const schema = { posts, accounts }

function makeManifest() {
  return buildManifest({
    schema,
    dialect: 'sqlite',
    migrationsDirectory: './migrations',
    storage: resolveBuckets(
      {
        local: './uploads',
        defaultBucket: 'attachments',
        buckets: {
          avatars: { visibility: 'public' },
          attachments: {},
        },
      },
      {},
    ),
    envConfig: {
      server: {
        STRIPE_KEY: v.string(),
        LOG_LEVEL: v.optional(v.string()),
      },
      client: { PUBLIC_APP_NAME: v.string() },
      meta: {
        STRIPE_KEY: { description: 'Secret key from the Stripe dashboard' },
        LOG_LEVEL: { sensitive: false, description: '  debug | info  ' },
      },
    },
    messaging: { email: resend(), personalEmail: resend() },
    realtime: true,
    jobs: {
      generateLook: { kind: 'job', handler: async () => {} },
      nightly: {
        kind: 'cron',
        schedule: '0 3 * * *',
        handler: async () => {},
      },
    },
    api: [],
  })
}

// Compares the whole manifest on purpose. The manifest is committed to the
// application's repository, and its defining property is that no value ever
// reaches it — only a whole-object comparison catches something extra
// appearing. Expect to update this test whenever a field is added.
test('the manifest contains exactly these fields and nothing more', () => {
  expect(makeManifest()).toEqual({
    version: 4,
    database: {
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      tables: [
        {
          exportName: '_system.broadcastRecipients',
          physicalName: '_bunderstack_broadcast_recipients',
          system: true,
        },
        {
          exportName: '_system.broadcasts',
          physicalName: '_bunderstack_broadcasts',
          system: true,
        },
        {
          exportName: '_system.contactAddresses',
          physicalName: '_bunderstack_contact_addresses',
          system: true,
        },
        {
          exportName: '_system.contactTags',
          physicalName: '_bunderstack_contact_tags',
          system: true,
        },
        {
          exportName: '_system.contacts',
          physicalName: '_bunderstack_contacts',
          system: true,
        },
        {
          exportName: '_system.idempotency',
          physicalName: '_bunderstack_idempotency',
          system: true,
        },
        {
          exportName: '_system.jobs',
          physicalName: '_bunderstack_jobs',
          system: true,
        },
        {
          exportName: '_system.messageEvents',
          physicalName: '_bunderstack_message_events',
          system: true,
        },
        {
          exportName: '_system.messages',
          physicalName: '_bunderstack_messages',
          system: true,
        },
        {
          exportName: '_system.seed',
          physicalName: '_bunderstack_seed',
          system: true,
        },
        { exportName: 'accounts', physicalName: 'app_accounts', system: false },
        { exportName: 'posts', physicalName: 'app_posts', system: false },
        {
          exportName: '_system.files',
          physicalName: 'bunderstack_file_meta',
          system: true,
        },
      ],
    },
    storage: {
      defaultBucket: 'attachments',
      buckets: [
        { name: 'attachments', visibility: 'private' },
        { name: 'avatars', visibility: 'public' },
      ],
    },
    realtime: { required: true },
    messaging: {
      channels: [
        { name: 'email', kind: 'email', provider: 'resend' },
        { name: 'personalEmail', kind: 'email', provider: 'resend' },
      ],
    },
    environment: [
      {
        key: 'LOG_LEVEL',
        required: false,
        scope: 'server',
        sensitive: false,
        description: 'debug | info',
      },
      {
        key: 'PUBLIC_APP_NAME',
        required: true,
        scope: 'client',
        sensitive: false,
      },
      {
        key: 'STRIPE_KEY',
        required: true,
        scope: 'server',
        sensitive: true,
        description: 'Secret key from the Stripe dashboard',
      },
    ],
    api: { operations: [] },
    background: {
      jobs: [{ name: 'generateLook' }],
      cron: [{ name: 'nightly', schedule: '0 3 * * *', timezone: 'UTC' }],
      maintenance: [
        { name: 'storage-sweep', schedule: '0 4 * * *', timezone: 'UTC' },
      ],
    },
  })
})

test('parseManifest rejects unsupported versions and invalid declarations', () => {
  const manifest = makeManifest()
  expect(parseManifest(manifest)).toEqual(manifest)
  expect(() => parseManifest({ ...manifest, version: 2 })).toThrow(/version/)
  expect(() =>
    parseManifest({
      ...manifest,
      database: { ...manifest.database, migrationsDirectory: '../migrations' },
    }),
  ).toThrow(/migrationsDirectory/)
  expect(() =>
    parseManifest({
      ...manifest,
      environment: [...manifest.environment, manifest.environment[0]!],
    }),
  ).toThrow(/duplicate environment key/)
})

test('buildManifest handles zero-config apps', () => {
  const manifest = buildManifest({
    schema: { posts },
    dialect: 'sqlite',
    migrationsDirectory: './migrations',
    storage: resolveBuckets(undefined, {}),
    envConfig: undefined,
    messaging: undefined,
    realtime: false,
    jobs: undefined,
    api: [],
  })
  expect(manifest.storage).toEqual({
    defaultBucket: 'default',
    buckets: [{ name: 'default', visibility: 'private' }],
  })
  expect(manifest.environment).toEqual([])
  expect(manifest.background).toEqual({
    jobs: [],
    cron: [],
    maintenance: [
      { name: 'storage-sweep', schedule: '0 4 * * *', timezone: 'UTC' },
    ],
  })
})

test('buildManifest does not duplicate system tables re-exported by an app schema', () => {
  const manifest = buildManifest({
    schema: { posts, bunderstackJobs },
    dialect: 'sqlite',
    migrationsDirectory: './migrations',
    storage: resolveBuckets(undefined, {}),
    envConfig: undefined,
    messaging: undefined,
    realtime: false,
    jobs: undefined,
    api: [],
  })
  expect(
    manifest.database.tables.filter(
      (table) => table.physicalName === '_bunderstack_jobs',
    ),
  ).toHaveLength(1)
})

test('environment entries carry secrecy and description', () => {
  const environment = makeManifest().environment
  const byKey = Object.fromEntries(
    environment.map((entry) => [entry.key, entry]),
  )

  expect(byKey.STRIPE_KEY).toEqual({
    key: 'STRIPE_KEY',
    required: true,
    scope: 'server',
    sensitive: true,
    description: 'Secret key from the Stripe dashboard',
  })
  expect(byKey.LOG_LEVEL).toEqual({
    key: 'LOG_LEVEL',
    required: false,
    scope: 'server',
    sensitive: false,
    description: 'debug | info',
  })
  expect(byKey.PUBLIC_APP_NAME).toEqual({
    key: 'PUBLIC_APP_NAME',
    required: true,
    scope: 'client',
    sensitive: false,
  })
  expect(byKey.RESEND_API_KEY).toBeUndefined()
})

test('a client var cannot be declared sensitive', () => {
  expect(() =>
    buildManifest({
      schema,
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      storage: resolveBuckets(
        { defaultBucket: 'files', buckets: { files: {} } },
        {},
      ),
      envConfig: {
        client: { PUBLIC_APP_NAME: v.string() },
        meta: { PUBLIC_APP_NAME: { sensitive: true } },
      },
      messaging: undefined,
      realtime: false,
      jobs: undefined,
      api: [],
    }),
  ).toThrow(/PUBLIC_APP_NAME/)
})

test('env.meta cannot describe an undeclared key', () => {
  expect(() =>
    buildManifest({
      schema,
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      storage: resolveBuckets(
        { defaultBucket: 'files', buckets: { files: {} } },
        {},
      ),
      envConfig: {
        server: { STRIPE_KEY: v.string() },
        meta: { STRIPE_KEYY: { description: 'typo' } },
      },
      messaging: undefined,
      realtime: false,
      jobs: undefined,
      api: [],
    }),
  ).toThrow(/STRIPE_KEYY/)
})

test('a description longer than 200 characters is rejected', () => {
  expect(() =>
    buildManifest({
      schema,
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      storage: resolveBuckets(
        { defaultBucket: 'files', buckets: { files: {} } },
        {},
      ),
      envConfig: {
        server: { STRIPE_KEY: v.string() },
        meta: { STRIPE_KEY: { description: 'x'.repeat(201) } },
      },
      messaging: undefined,
      realtime: false,
      jobs: undefined,
      api: [],
    }),
  ).toThrow(/at most 200/)
})

test('the manifest carries application-declared operations sorted by handle', () => {
  const manifest = buildManifest({
    schema,
    dialect: 'sqlite',
    migrationsDirectory: './migrations',
    storage: resolveBuckets(
      { defaultBucket: 'files', buckets: { files: {} } },
      {},
    ),
    envConfig: undefined,
    messaging: undefined,
    realtime: false,
    jobs: undefined,
    api: [
      { handle: 'ping', operationId: 'ping', effect: 'read', method: 'GET' },
      {
        handle: 'billing.refund',
        operationId: 'billing.refund',
        effect: 'mutation',
        method: 'POST',
      },
    ],
  })

  expect(manifest.api.operations.map((entry) => entry.handle)).toEqual([
    'billing.refund',
    'ping',
  ])
})

test('duplicate operation handles are rejected', () => {
  expect(() =>
    buildManifest({
      schema,
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      storage: resolveBuckets(
        { defaultBucket: 'files', buckets: { files: {} } },
        {},
      ),
      envConfig: undefined,
      messaging: undefined,
      realtime: false,
      jobs: undefined,
      api: [
        { handle: 'ping', operationId: 'ping', effect: 'read' },
        { handle: 'ping', operationId: 'ping2', effect: 'read' },
      ],
    }),
  ).toThrow(/duplicate api operation/)
})

test('storage asks its host for a bucket per declared bucket only when the app opts in', () => {
  const manifestWith = (provisioning?: 'shared' | 'per-bucket') =>
    buildManifest({
      schema,
      dialect: 'sqlite',
      migrationsDirectory: './migrations',
      storage: resolveBuckets(
        { provisioning, buckets: { avatars: { visibility: 'public' } } },
        {},
      ),
      envConfig: undefined,
      messaging: undefined,
      realtime: false,
      jobs: undefined,
      api: [],
    })

  // Unchanged for apps that do not opt in, so their committed blueprints stay valid.
  expect(manifestWith().storage).toEqual({
    defaultBucket: 'avatars',
    buckets: [{ name: 'avatars', visibility: 'public' }],
  })
  expect(manifestWith('shared').storage).not.toHaveProperty('provisioning')
  const perBucket = manifestWith('per-bucket')
  expect(perBucket.storage).toEqual({
    defaultBucket: 'avatars',
    buckets: [{ name: 'avatars', visibility: 'public' }],
    provisioning: 'per-bucket',
  })
  expect(parseManifest(perBucket)).toEqual(perBucket)
})
