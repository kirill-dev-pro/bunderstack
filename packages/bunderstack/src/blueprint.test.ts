import { test, expect } from 'bun:test'

import type { BunderstackManifest } from './manifest'

import {
  blueprintFromManifest,
  isSensitiveEnvVar,
  parseBlueprint,
  parseBlueprintYaml,
  serializeBlueprint,
} from './blueprint'
import { manifestFromBlueprint } from './hosted-contract'

const manifest: BunderstackManifest = {
  version: 4,
  database: {
    dialect: 'sqlite',
    migrationsDirectory: './migrations',
    tables: [
      { exportName: 'todos', physicalName: 'todos', system: false },
      {
        exportName: '_system.files',
        physicalName: 'bunderstack_file_meta',
        system: true,
      },
    ],
  },
  storage: {
    defaultBucket: 'images',
    buckets: [{ name: 'images', visibility: 'private' }],
  },
  realtime: { required: true },
  messaging: {
    channels: [{ name: 'email', kind: 'email', provider: 'resend' }],
  },
  environment: [
    {
      key: 'PUBLIC_APP_NAME',
      required: false,
      scope: 'client',
      sensitive: false,
    },
    {
      key: 'NOTIFY_COMPLETED',
      required: true,
      scope: 'server',
      sensitive: true,
    },
  ],
  api: { operations: [] },
  background: {
    jobs: [{ name: 'celebrateBoardComplete' }],
    cron: [
      { name: 'archiveDoneTodos', schedule: '* * * * *', timezone: 'UTC' },
    ],
    maintenance: [
      { name: 'storage-sweep', schedule: '0 4 * * *', timezone: 'UTC' },
    ],
  },
}

test('blueprint converts a manifest to canonical YAML', () => {
  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  const yaml = serializeBlueprint(blueprint)

  expect(blueprint.resources.realtime).toEqual({ required: true })
  expect(blueprint.background.worker).toEqual({ required: true })
  expect(yaml).toEndWith('\n')
  expect(yaml).toContain('schedule: "* * * * *"')
  expect(yaml).not.toContain('DATABASE_URL')
  expect(parseBlueprintYaml(yaml)).toEqual(blueprint)
  expect(serializeBlueprint(parseBlueprintYaml(yaml))).toBe(yaml)
})

test('blueprint parser rejects unsafe and duplicate declarations', () => {
  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'push',
  })
  expect(() =>
    parseBlueprint({
      ...blueprint,
      bunderstack: { ...blueprint.bunderstack, entry: '../outside.ts' },
    }),
  ).toThrow(/entry/)
  expect(() =>
    parseBlueprint({
      ...blueprint,
      environment: [...blueprint.environment, blueprint.environment[0]!],
    }),
  ).toThrow(/duplicate environment key/)
  expect(() =>
    parseBlueprint({
      ...blueprint,
      application: {
        ...blueprint.application,
        scripts: { build: 'build', start: 'start' },
      },
      background: { ...blueprint.background, worker: { required: false } },
    }),
  ).toThrow(/worker/)
  expect(() =>
    parseBlueprint({
      ...blueprint,
      resources: {
        ...blueprint.resources,
        storage: { ...blueprint.resources.storage, defaultBucket: 'missing' },
      },
    }),
  ).toThrow(/defaultBucket/)
})

test('blueprint accepts solid and bun-ssr framework declarations', () => {
  const solidBlueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
    framework: 'solid',
  })
  expect(solidBlueprint.application.framework).toBe('solid')
  const yaml = serializeBlueprint(solidBlueprint)
  expect(yaml).toContain('framework: solid')
  expect(parseBlueprintYaml(yaml).application.framework).toBe('solid')
})

test('parseBlueprint keeps sections a newer generator added', () => {
  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  const forward = {
    ...blueprint,
    telemetry: { operations: [{ handle: 'billing.refund' }] },
    environment: blueprint.environment.map((entry) => ({
      ...entry,
      futureFlag: true,
    })),
  }

  const parsed = parseBlueprint(forward) as unknown as Record<string, unknown>

  expect(parsed.telemetry).toEqual({
    operations: [{ handle: 'billing.refund' }],
  })
  expect((parsed.environment as Record<string, unknown>[])[0]!.futureFlag).toBe(
    true,
  )
})

test('an unknown section survives a serialize round-trip', () => {
  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  const forward = { ...blueprint, telemetry: { sampleRate: 1 } }

  const yaml = serializeBlueprint(forward as never)

  expect(parseBlueprintYaml(yaml)).toEqual(parseBlueprint(forward))
})

test('open objects still require declared keys', () => {
  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.13.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  const broken = {
    ...blueprint,
    resources: {
      database: blueprint.resources.database,
      storage: blueprint.resources.storage,
    },
  }

  expect(() => parseBlueprint(broken)).toThrow(/messaging/)
})

/**
 * A server with its own Dockerfile that keeps its data in its own file has
 * nothing for a host to create: no database, no bucket.
 */
test('a blueprint may leave out the database and storage', () => {
  const generated = blueprintFromManifest({
    manifest,
    generatorVersion: '0.37.0',
    entry: 'server.ts',
    migrationMode: 'migrations',
    framework: 'custom',
  })
  const {
    database: _database,
    storage: _storage,
    ...rest
  } = generated.resources
  const bare = parseBlueprint({
    ...generated,
    resources: rest,
    background: {
      jobs: [],
      cron: [],
      maintenance: [],
      worker: { required: false },
    },
    application: {
      ...generated.application,
      scripts: { build: 'build', start: 'start' },
    },
  })

  expect(bare.resources.database).toBeUndefined()
  expect(bare.resources.storage).toBeUndefined()
  const yaml = serializeBlueprint(bare)
  expect(yaml).not.toContain('database:')
  expect(yaml).not.toContain('storage:')
  expect(parseBlueprintYaml(yaml).resources.database).toBeUndefined()
  // Bunderstack itself runs on a database, so its own runtime refuses one.
  expect(() => manifestFromBlueprint(yaml)).toThrow(/declares no database/)
})

test('storage without a database is refused', () => {
  const generated = blueprintFromManifest({
    manifest,
    generatorVersion: '0.37.0',
    entry: 'server.ts',
    migrationMode: 'migrations',
  })
  const { database: _database, ...rest } = generated.resources

  expect(() => parseBlueprint({ ...generated, resources: rest })).toThrow(
    /storage needs a database/,
  )
})

test('blueprint environment entries expose secrecy with a scope default', () => {
  const legacy = parseBlueprint(
    blueprintFromManifest({
      manifest: {
        ...manifest,
        environment: [
          {
            key: 'PUBLIC_APP_NAME',
            required: false,
            scope: 'client',
            sensitive: false,
          },
          {
            key: 'NOTIFY_COMPLETED',
            required: true,
            scope: 'server',
            sensitive: true,
            description: 'Webhook token used to announce completed todos',
          },
        ],
      },
      generatorVersion: '0.23.0',
      entry: 'src/bunderstack.ts',
      migrationMode: 'migrations',
    }),
  )

  expect(legacy.environment[0]).toEqual({
    key: 'NOTIFY_COMPLETED',
    required: true,
    scope: 'server',
    sensitive: true,
    description: 'Webhook token used to announce completed todos',
  })
  expect(isSensitiveEnvVar(legacy.environment[0]!)).toBe(true)
})

test('a blueprint written before the flag falls back to scope', () => {
  expect(
    isSensitiveEnvVar({ key: 'STRIPE_KEY', required: true, scope: 'server' }),
  ).toBe(true)
  expect(
    isSensitiveEnvVar({
      key: 'PUBLIC_APP_NAME',
      required: true,
      scope: 'client',
    }),
  ).toBe(false)
})

test('the blueprint carries application operations and survives their absence', () => {
  const withApi = blueprintFromManifest({
    manifest: {
      ...manifest,
      api: {
        operations: [
          {
            handle: 'billing.refund',
            operationId: 'billing.refund',
            effect: 'mutation',
            method: 'POST',
            path: '/api/billing/refund',
          },
        ],
      },
    },
    generatorVersion: '0.23.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })

  expect(withApi.api?.operations[0]?.effect).toBe('mutation')
  expect(parseBlueprintYaml(serializeBlueprint(withApi))).toEqual(withApi)

  const { api: _api, ...legacy } = withApi
  expect(parseBlueprint(legacy).api).toBeUndefined()
})

test('a per-bucket request reaches the host through the blueprint', () => {
  const blueprint = blueprintFromManifest({
    manifest: {
      ...manifest,
      storage: { ...manifest.storage, provisioning: 'per-bucket' },
    },
    generatorVersion: '0.37.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  expect(blueprint.resources.storage?.provisioning).toBe('per-bucket')
  const yaml = serializeBlueprint(blueprint)
  expect(yaml).toContain('provisioning: per-bucket')
  expect(parseBlueprintYaml(yaml).resources.storage?.provisioning).toBe(
    'per-bucket',
  )
  // Blueprints without it stay as they were.
  const shared = blueprintFromManifest({
    manifest,
    generatorVersion: '0.37.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  expect(serializeBlueprint(shared)).not.toContain('provisioning')
})
