// An application that keeps no files declares `storage: false`: no bucket, no
// `/api/files` route that accepts anything, no sweep, and a blueprint without
// a storage section, so its host provisions no bucket for it.
import { expect, test } from 'bun:test'

import { blueprintFromManifest, serializeBlueprint } from '../blueprint'
import { libsql } from '../database/libsql'
import {
  assertManifestMatchesBlueprint,
  manifestFromBlueprint,
} from '../hosted-contract'
import { bunderstack } from '../index'
import { provision } from '../provision-schema'
import { keepsNoFiles, resolveBuckets } from './buckets'

const backend = () =>
  bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    storage: false,
  })

test('storage: false resolves to no bucket at all', () => {
  const resolved = resolveBuckets(false, {})
  expect(resolved.buckets.size).toBe(0)
  expect(keepsNoFiles(resolved)).toBe(true)
  // Without a storage key the default bucket is still made, as before.
  expect(keepsNoFiles(resolveBuckets(undefined, {}))).toBe(false)
})

test('the manifest and blueprint of an application without files declare no storage', () => {
  const manifest = backend().inspect({ env: {} })
  expect(manifest.storage.buckets).toEqual([])
  expect(manifest.background.maintenance).toEqual([])
  expect(manifest.background.cron).toEqual([])

  const blueprint = blueprintFromManifest({
    manifest,
    generatorVersion: '0.38.0',
    entry: 'src/bunderstack.ts',
    migrationMode: 'migrations',
  })
  expect(blueprint.resources.storage).toBeUndefined()
  const yaml = serializeBlueprint(blueprint)
  expect(yaml).not.toContain('storage:')
  expect(yaml).not.toContain('storage-sweep')
  // The committed blueprint and the running application still agree.
  expect(manifestFromBlueprint(yaml).storage.buckets).toEqual([])
  expect(() => assertManifestMatchesBlueprint(manifest, yaml)).not.toThrow()
})

test('an application without files answers no upload', async () => {
  const app = await backend().start()
  await provision(app, { force: true })
  const form = new FormData()
  form.append('file', new File(['hello'], 'hello.txt', { type: 'text/plain' }))
  const upload = await app.handler(
    new Request('http://localhost/api/files/default', {
      method: 'POST',
      body: form,
    }),
  )
  expect(upload.status).toBe(404)
  expect(app.storage.bucket('default')).toBeUndefined()
})
