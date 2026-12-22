# bunderstack

The complete backend & full-stack framework for Bun: type-safe oRPC APIs, auth, storage, realtime, jobs, messaging, live views, and client bindings from one single file declaration.

```sh
bun add bunderstack better-auth drizzle-orm valibot @libsql/client
```

```ts
import { bunderstack, defineApi } from 'bunderstack'
import { libsql } from 'bunderstack/libsql'
import * as v from 'valibot'

import * as schema from './schema'

export const backend = bunderstack({
  schema,
  database: { adapter: libsql() },
  access: { posts: { crud: true } },
  realtime: true,
  api: {
    ping: defineApi({ schema })
      .public.route({ method: 'GET', path: '/api/ping' })
      .input(v.optional(v.object({})))
      .handler(() => ({ ok: true })),
  },
})

export const app = await backend.start()
Bun.serve({ fetch: app.handler })
export type App = typeof app
```

CRUD, custom procedures, webhooks, file buckets, health, and the Publisher
event iterator form one router. Validation accepts Standard Schema; internal
generated schemas use Valibot. OpenAPI is opt-in with `openapi: true`.

Generated CRUD writes publish automatically. After a custom write commits,
publish its complete returned row with:

```ts
await context.realtime.publish(schema.posts, 'update', post)
```

Use the in-memory Publisher for one process or configure
`realtime: (env) => ({ redis: env.REDIS_URL })` for multi-process delivery and
replay. Deployment metadata is generated with `bunx bunderstack blueprint`.

## Package Subpaths (0.21+)

- `bunderstack` — Declarative backend and runtime (`bunderstack`, `defineApi`, `buildApiRegistry`)
- `bunderstack/testing` — Isolated lexical fixtures and reusable test factories
  (`backend.test()` / `backend.test.configure()`)
- `bunderstack/provision` — Explicit production schema provisioning
- `bunderstack/provision-schema` — Development-only schema push via Drizzle Kit
- `bunderstack/seed` — The data an empty database starts with (`defineSeed`); never runs in production
- `bunderstack/client` — Framework-neutral RPC & LiveView client (`createClient`, `createLiveView`)
- `bunderstack/client-rest` — Type-safe REST client
- `bunderstack/client-react`, `bunderstack/client-solid`, `bunderstack/client-vue`, `bunderstack/client-svelte` — LiveView UI bindings
- `bunderstack/query` & `bunderstack/query-react` — TanStack Query client (`createClient`, `syncRealtime`)
- `bunderstack/sync` — TanStack DB collections (`createSyncClient`)
- `bunderstack/start` & `bunderstack/start-auth` — TanStack Start full-stack integration
- `bunderstack/libsql`, `bunderstack/postgres-js`, `bunderstack/bun-sql`, `bunderstack/bun-sqlite`, `bunderstack/pglite` — Database adapters
- `bunderstack/storage/*` — Storage adapters (`s3`, `disk`)
- `bunderstack/messaging` — Messaging channel descriptors (`resend`, `customEmail`, `telegram`)
- `bunderstack/email-smtp` — SMTP email channel
- `bunderstack/jobs/*` — Job queue adapters (`memory`, `redis`)

See the [workspace documentation](https://github.com/kirill-dev-pro/bunderstack#readme) for webhooks, clients,
storage, collections, lifecycle, and complete examples.

## Upgrading

Every change is listed with before/after code in the migration guides, which live in full at:

- [Migrating to 0.24](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.24.md)
- [Migrating to 0.22](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.22.md)
- [Migrating to 0.21](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.21.md)
- [Migrating to 0.17](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.17.md)
- [Migrating to 0.16](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.16.md)

## License

MIT

## Managed identity on Bunderhost

Applications with Better Auth user, session, account and verification tables
can enable managed providers in their Bunderhost environment settings. The
framework declares its capability in the blueprint and installs the adapter
when Bunderhost supplies `APP_URL` and the sensitive, server-only
`BUNDERHOST_AUTH_CONFIG`. Provider credentials stay in the central identity
service. Set `auth: { managedIdentity: false }` to use a custom adapter.

```ts
import { createStartAuthClient } from 'bunderstack/start-auth'

const auth = createStartAuthClient()
const { providers } = await auth.managed.providers()
// Render these providers, then call the selected provider:
await auth.signIn.managed({ provider: providers[0]!.id, callbackURL: '/' })
```

Discovery returns only enabled, configured providers. Refresh discovery to
reflect environment policy changes without rebuilding the application.
`workerstack/managed-auth` exposes the same server adapter for other Better
Auth integrations; `workerstack/managed-auth/client` contains only HTTP browser
helpers. Existing application account-linking policies continue to apply.
