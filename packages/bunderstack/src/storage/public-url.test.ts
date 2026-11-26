import { test, expect, afterEach } from 'bun:test'

import { libsql } from '../database/libsql'
import { bunderstack } from '../index'

const KEY = 'BUNDERSTACK_STORAGE_CONFIG'
const previous = process.env[KEY]
afterEach(() => {
  if (previous === undefined) delete process.env[KEY]
  else process.env[KEY] = previous
})

const entry = (bucket: string, extra: Record<string, string> = {}) => ({
  bucket,
  endpoint: 'https://t3.storage.dev',
  region: 'auto',
  accessKeyId: `tid_${bucket}`,
  secretAccessKey: `tsec_${bucket}`,
  ...extra,
})

async function appWithPlatformBuckets() {
  process.env[KEY] = JSON.stringify({
    buckets: {
      avatars: entry('bh-app-prod-avatars', {
        visibility: 'public',
        publicUrl: 'https://bh-app-prod-avatars.t3.tigrisfiles.io',
      }),
      docs: entry('bh-app-prod-docs', { visibility: 'private' }),
    },
  })
  return bunderstack({
    schema: {},
    database: { url: ':memory:', adapter: libsql() },
    storage: {
      provisioning: 'per-bucket',
      defaultBucket: 'docs',
      buckets: { avatars: { visibility: 'public' }, docs: {} },
    },
  }).start()
}

test('a public bucket gives permanent public URLs', async () => {
  const app = await appWithPlatformBuckets()
  const url = 'https://bh-app-prod-avatars.t3.tigrisfiles.io/avatars/a.png'
  expect(app.storage.publicUrl('avatars/a.png')).toBe(url)
  expect(await app.storage.getUrl('avatars/a.png')).toBe(url)
  // A key outside the bucket's prefix, named by `bucket`.
  expect(app.storage.publicUrl('import/b.png', { bucket: 'avatars' })).toBe(
    'https://bh-app-prod-avatars.t3.tigrisfiles.io/import/b.png',
  )
  await app.close()
})

test('a private bucket has no public URL and presigns from its own bucket', async () => {
  const app = await appWithPlatformBuckets()
  expect(app.storage.publicUrl('docs/c.pdf')).toBeUndefined()
  expect(app.storage.publicUrl('nowhere/c.pdf')).toBeUndefined()
  const url = new URL(await app.storage.getUrl('docs/c.pdf'))
  expect(url.pathname).toBe('/bh-app-prod-docs/docs/c.pdf')
  expect(url.searchParams.get('X-Amz-Credential')).toStartWith(
    'tid_bh-app-prod-docs/',
  )
  await app.close()
})
