# Changelog

## 0.39.0

- An `email()` channel can be routed to `bunderhost`, Bunderhost's own mail
  service. The host gives its address and the project's key in
  `BUNDERSTACK_MESSAGING_CONFIG`; the application's code and its `email()`
  declaration do not change. A lost answer is retried under one key, so a
  message is not sent twice, and a refusal ("shop.example is not a verified
  mail domain of this project") is kept in the journal as it is.
  `EMAIL_PROVIDERS` lists the new name first.

## 0.38.0

- `storage: false` declares an application that keeps no files. It gets no
  bucket: every `/api/files/...` request answers 404, `app.storage.bucket()`
  is `undefined`, no storage sweep is scheduled, and `bunderstack blueprint`
  writes no `resources.storage` section and no `storage-sweep` maintenance
  entry, so a host provisions no bucket for it. Without a `storage` key an
  application still gets its `default` bucket, which any signed-in user may
  upload to: an application that never stores a file should say
  `storage: false`. The runtime accepts a committed blueprint without storage
  when the application declares none; it still refuses one without a
  database. `GeneratedBlueprint` has `storage` optional.

## 0.37.0

- A blueprint may leave out `resources.database` and `resources.storage`. It
  is for a server that does not run Bunderstack, such as one with its own
  `Dockerfile.bunderhost` that keeps its data in its own file: a host then
  creates no database and no bucket for it and runs no migrations. Storage
  without a database is refused, since a stored file is a row as well as an
  object. `bunderstack blueprint` writes both, as before, because a
  Bunderstack application always has a database and its buckets, and its
  runtime refuses a committed blueprint without them. `BunderstackBlueprint`
  has both as optional; `GeneratedBlueprint` is the type of what the generator
  writes, with both present.

## 0.36.2

- `libsql()` gives up a request to a remote database (Turso, sqld) that has
  had no answer for 20 seconds. Bun waited minutes on such a request, and
  whatever sent it waited too: on 2026-12-25 a cron job sat four and a half
  minutes on one, past its one-minute `maxRuntime`. The request now fails
  with a `DatabaseTimeoutError` (name `TimeoutError`, code `ETIMEDOUT`,
  exported from `bunderstack/libsql`), and so does reading an answer that
  stops arriving. A read is sent once more, as after a dropped connection; a
  write is not, as it may still have been applied, and an `enqueue` with a
  `dedupeKey` checks for its row as it does after a dropped connection.
  Migrations are not limited. `libsql({ requestTimeoutMs })` sets the limit
  and `false` turns it off. An app with its own `@libsql/client` passes
  `retryingReadFetch(withRequestTimeout(fetch))` as its `fetch`.

## 0.36.1

- The seed runs on a local file and on `:memory:` with `@libsql/client` 0.18.
  That client pools its connections and rolls back a transaction opened with a
  plain `BEGIN`, so `BUNDERSTACK_SEED=1`, `bunderstack seed` and the seed
  check of `bunderstack blueprint` failed with `cannot rollback - no
  transaction is active`. There the seed now runs in the driver's own
  transaction, on a connection of its own: write through the `db` the seed is
  given, as the application's own handle waits for the seed or fails.
  Older clients and `bun:sqlite` behave as before.
- The SaaS template has a new design and is called Handoff by default
  (`PUBLIC_APP_NAME`, which now names the landing page, the sidebar, the
  sign-in pages and the page title). Colours, radii and fonts are tokens in
  `src/styles.css`; project statuses have one label, hint and colour each in
  `src/lib/project-status.ts`. The landing page shows the product drawn with
  the app's own components. The workspace and the admin area share one
  sidebar, and admins see the admin links in it.
- The template's project page opens again: `routes/app/projects.tsx` became
  `projects.index.tsx`, so `/app/projects/<id>` no longer renders the list.
  On that page the status moves with one click, finished tasks can be
  reopened (`reopenTask`), and files are attached and removed in place.
- The template's admin area reads real data: `adminUsers` and
  `adminProjects` list every account and every project, and
  `adminOverview` counts tasks that are not done as open, `doing` included.
- The template's task webhook reads `X-Webhook-Signature` instead of
  `X-Relay-Signature`. **A tool that already posts to it** sends the new
  header.
- The SaaS template and the app-creating skill lint and format with Bun 1.5
  (`bun lint`, `bun fmt`) instead of Uncheck, Oxlint and Oxfmt. `bun run
  check`, `bun run fix` and the commit hook work as before; the hook is now a
  file in `.githooks`. Existing apps need no change. A new one needs Bun 1.5
  on the machines that develop it, not where it runs.
- The SaaS template builds and type checks when it is copied out of the
  repository: `@orpc/tanstack-query` and `@types/bun` are its own
  dependencies now, and its README says what to change in `package.json`.

## 0.36.0

- A stored file the app streams from its own origin can no longer run script
  as the app. A public bucket without a public URL streams its files through
  the app; on a host's shared bucket that is every public bucket (Bunderhost
  sets `BUNDERSTACK_S3_PUBLIC_URL` empty there). Files went out `inline` with
  the type the uploader declared, so an SVG or HTML file opened from
  `/api/files/...` ran its scripts with the reader's session; `upload.accept`
  with `image/*` or `image/svg+xml` let any uploader do it. Such a file (HTML,
  SVG, XML, JavaScript, or no type) is now sent as a download
  (`Content-Disposition: attachment`) with `Content-Security-Policy: sandbox`,
  and every streamed file carries `X-Content-Type-Options: nosniff`. Images
  still open inline and an SVG in `<img>` still shows. Redirects to a public
  URL or a presigned URL are unchanged.
- Security headers: every response from `app.handler` carries
  `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Content-Security-Policy: frame-ancestors 'self'` with
  `X-Frame-Options: SAMEORIGIN`, and over HTTPS (by URL or a proxy's
  `X-Forwarded-Proto: https`) `Strict-Transport-Security: max-age=31536000`.
  A header the response already has is kept. Pages and static files come from
  the server entry: wrap it in `withSecurityHeaders(app, fetch)` from
  `bunderstack/start`, as the starter now does, and they get the same
  headers; `app.secureResponse(request, response)` does it for one response.
  `securityHeaders` in the declaration changes them:
  `{ frame: ['https://web.telegram.org'] }` for an app other sites embed
  (`'self'`, `'none'`, `'any'` or origins), `hsts: false` or
  `{ maxAge, includeSubDomains, preload }`, `headers` for single headers, and
  `false` for none. **An app shown in another site's frame** that wraps its
  entry must list that site.
- The contacts form's `redirect` is resolved the way a browser resolves it
  and followed only when it stays on the app. The old check (a leading `/`,
  no `//`) let `/\evil.example` through, which browsers read as
  `//evil.example`. `safeRedirectPath(value)` from `bunderstack/start` makes
  the same check for login pages.
- The starter's login page keeps `?redirect=` to paths on the app
  (`safeRedirectPath`); until now only better-auth's `callbackURL` check
  stood between a crafted link and a redirect elsewhere after sign-in. Its
  server entry sends the security headers and serves Vite's hashed files in
  `/assets/` with `Cache-Control: public, max-age=31536000, immutable`
  instead of no cache header at all.

## 0.35.1

- `withTelemetry` no longer reports an issue when the client went away and the
  runtime aborted the request (`request.signal.aborted`), such as an MCP client
  closing its event stream: it records the request as 499 instead of a 500
  with `AbortError: The connection was closed.`

## 0.35.0

- Storage can ask its host for a physical bucket per declared bucket:
  `storage.provisioning: 'per-bucket'` writes
  `resources.storage.provisioning: per-bucket` to the blueprint. A host that
  supports it creates a bucket per declared bucket, makes the `public` ones
  publicly readable and passes each with its own key in
  `BUNDERSTACK_STORAGE_CONFIG` (JSON: `{ "buckets": { "<name>": { bucket,
  endpoint, region, accessKeyId, secretAccessKey, visibility, publicUrl } } }`).
  Each declared bucket then uses only its own bucket. The config wins over the
  shared `BUNDERSTACK_S3_*` bucket and code-level `local`/`s3` settings, a
  declared bucket missing from it stops the app at start, and a malformed one
  names what is wrong. Without it nothing changes, and blueprints of apps that
  do not opt in stay byte for byte the same.
- With `provisioning: 'per-bucket'`, bucket names must be 3 to 40 lowercase
  letters, digits and `-`, since they become part of a physical bucket name.
- `app.storage.getUrl` returns a public bucket's public URL when the bucket has
  one (the host's per-bucket config, or its own `s3.publicUrl`) instead of a
  presigned URL. New `app.storage.publicUrl(key, { bucket? })` returns that
  permanent URL, or `undefined` for a private bucket or one without a public
  base URL.

## 0.34.0

- A job worker sleeps until its next due work instead of reading the
  database every second: an idle application on a hosted libSQL database
  sent a statement every second around the clock. The grouped query each
  look already makes now also returns when the next delayed job or retry
  comes due, and the next cron slot is computed in memory, so the worker
  knows how long to sleep at no extra read. An enqueue in the worker's own
  process, a job handler's included, wakes it at once; a job enqueued for
  later than the worker's next look does not wake it.
- `pollIntervalMs` is now the longest a worker waits between looks, and
  only bounds how late it sees rows another process wrote, such as a
  broadcast the host schedules. It defaults to 30 000 for a worker
  embedded in the process that serves requests (`BUNDERSTACK_ROLE=all`,
  `app.startWorker()`) and stays 1 000 for a dedicated worker
  (`app.runWorker()`, `BUNDERSTACK_ROLE=worker`), which hears no enqueues
  from the web process. `background.pollIntervalMs` sets it for the
  auto-started worker.
- After a failed cycle the worker tries again within 5 seconds, or sooner
  when its interval is shorter.

## 0.33.4

- An idle job worker reads the database once per tick, not twice per
  definition. Each tick asked every job type how many of its runs were
  running and then tried to claim one, whether or not anything was due:
  an application with 22 definitions sent 45 statements every couple of
  seconds, three quarters of all its statements on a hosted libSQL
  database, which bills the rows each of them reads. A tick now starts
  with one grouped count of due and running rows by type, claims only for
  the types that have due work, and looks for expired leases only while
  something runs. Workerstack has worked this way since 0.1.8.

## 0.33.3

- A stored file whose name is not Latin-1 downloads again. The download
  put the uploaded name into `Content-Disposition` as it was, and header
  values must be Latin-1, so `Headers#set` threw and the request answered
  500: a name in Cyrillic or Chinese, or a macOS screenshot name with its
  narrow no-break space, made the file unreachable, and an image uploaded
  under such a name showed nowhere. Such a name now travels as RFC 8187
  `filename*` (UTF-8, percent-encoded), next to an ASCII `filename` for
  clients that ignore the extended form. An ASCII name gives the same
  header as before. Files uploaded earlier are fixed too: the header is
  built when the file is downloaded.

## 0.33.2

- `jobs.enqueue()` with a `dedupeKey` survives a lost database connection.
  A remote libSQL database closes idle pooled connections, and the next
  insert can fail with `ECONNRESET` whether or not it reached the
  database; a scheduled job that enqueues work every minute met that a few
  times a day and skipped a run. An insert with a dedupe key is safe to
  send twice, so the enqueue now looks for the row and inserts again
  instead of failing. Without a dedupe key, or inside a transaction, the
  error stands as before: a second insert could queue the job twice.
- `realtime.publish()` never throws. A Redis that was unreachable for a
  minute turned every write that announced itself into a 500, although the
  write was saved, and a client that saw the 500 sent it again. The event
  is now dropped with a warning naming the table, and the procedure
  returns. Generated CRUD published without awaiting, so its failures were
  unhandled rejections; they are warnings now too.

## 0.33.1

- A process asked to seed (`BUNDERSTACK_SEED=1`) now does it at
  `backend.start()` when every committed migration is already recorded in
  the database, before background work starts. A host applies the
  migrations and then starts the application, and many hosted applications
  never call `provision(app)`: in 0.33.0 the seed ran only inside that call,
  so such an application came up empty without a word. With migrations
  still to apply, or with no migrations journal to go by, the seed is left
  to `provision(app)` as before. A seed that fails at start fails the start.

## 0.33.0

- Seeding: an application says in code what an empty database starts with.
  `database: { seed: () => import('./seed') }` names the module, and its
  default export is `defineSeed(backend, async ({ db, schema, env }) => ...)`
  from the new `bunderstack/seed` entry, typed against the application's own
  tables. The seed runs inside `provision(app)` (both `bunderstack/provision`
  and `bunderstack/provision-schema`) and only when the process was started
  with `BUNDERSTACK_SEED=1`: nothing in Bunderstack sets the variable, and a
  host sets it for previews, never for production. It runs once per
  database, in one transaction with the mark it leaves, so a seed that
  throws keeps nothing and fails the start. One new system table comes with
  `bunderstack/schema` (`_bunderstack_seed`); run `db:generate` after
  upgrading, and regenerate the blueprint.
- `bunderstack seed` runs the seed against the local database, and
  `bunderstack seed --reset` empties the application's tables first. Both
  refuse a remote database. `backend.test({ seed: true })` starts a test
  fixture from the seed.
- `bunderstack blueprint` and `bunderstack blueprint --check` run a declared
  seed against a throwaway database built from the application's migrations
  and stop with the seed's error when it fails. An application without a
  seed is still never started by the command.
- The blueprint gains `resources.database.seed: true` for an application
  that declares a seed. The manifest stays version 4: a host that does not
  know the field ignores it and never asks for a seed.
- A remote libSQL database ends a long transaction (measured on sqld 0.24:
  after five seconds once another write waits, after ten without a
  statement); a seed cut short that way says so and says to insert in
  batches. On a local SQLite database the transaction is opened on the
  application's own connection, because the libSQL client's transaction
  leaves an in-memory database behind for an empty one.
- The SaaS template has a seed: a demo user who can sign in
  (`demo@example.com`), two projects and their tasks. `bun run dev` asks for
  it, `bun run db:seed` and `bun run db:reset` run it by hand. Migration
  `0004` adds `_bunderstack_seed`.
- The SaaS template now uses every Bunderstack feature, each with a working
  example: managed Google/GitHub sign-in buttons when the host provides
  them; project attachments in the private bucket (an `attachments` table,
  `attachFile` / `removeAttachment`, thumbnails) and covers in a new public
  bucket, which Bunderhost's Broadcasts tab also uses for images; an
  "Email me a digest" button that enqueues `sendProjectDigest` with a dedupe
  key; an `inbox` channel (`email({ receive: true })`) whose `taskFromEmail`
  handler turns mail from the owner to `tasks+<projectId>@<domain>` into a
  task; and a signed `POST /api/webhooks/tasks` (`TASKS_WEBHOOK_SECRET`).
  Channels move to `src/bunderstack/messaging.ts`, so jobs and procedures
  get the exact channel types. Migration `0003` adds `attachments` and
  `projects.coverUrl`.
- The template collects newsletter contacts three ways and sends them
  through their own channel: a `news: email()` channel for broadcasts, a
  plain HTML form on the landing page posting to `contacts.capture`, and a
  "send me product news" box at sign-up backed by a `subscribeToNews`
  procedure (`ctx.contacts.upsert` plus `resubscribe`). Contacts docs gain
  "Getting people onto a list" and a double opt-in recipe built from
  `contacts.tag` / `untag`; there is no built-in confirmation email.

## 0.32.1

- A file of a public bucket served by the application itself (the storage
  has no public URL, which is how Bunderhost runs it now) carries
  `Cache-Control: public, max-age=86400`, so browsers and mail image
  proxies keep it instead of asking the app on every view.

## 0.32.0

- Broadcasts: one email to many contacts, sent by the application's own
  worker through one of its email channels. Two system tables come with
  `bunderstack/schema` (`_bunderstack_broadcasts`,
  `_bunderstack_broadcast_recipients`); run `db:generate` after upgrading.
  The host (Bunderhost) writes a broadcast and queues the
  `bunderstack:broadcast` job once a person approved it; the job snapshots
  the audience (tags any / all / none, sources, optional consent; never
  unsubscribed or suppressed addresses), personalises `{{name}}`,
  `{{email}}`, `{{attributes.*}}` and `{{unsubscribe_url}}`, adds RFC 8058
  `List-Unsubscribe` headers and a footer, sends five a second for up to four
  minutes a run, and never sends a claimed message twice. Test sends go only
  to the testers. Recipient rows are kept 90 days, counters for good. The
  job is registered only where a worker already runs and email is declared.
- Unsubscribe links from a broadcast carry its id, and an unsubscribe counts
  on that broadcast.

## 0.31.0

- Contacts: people an application writes to who need not be users.
  `app.contacts` / `ctx.contacts` add (`upsert`, merging by address), find,
  list (by tag, source, search and subscribed / unsubscribed / suppressed /
  consented status), tag, unsubscribe and remove them. Three new system
  tables come with `bunderstack/schema` (`_bunderstack_contacts`,
  `_bunderstack_contact_addresses`, `_bunderstack_contact_tags`); run
  `db:generate` after upgrading. Consent is an optional record on an address,
  never a requirement.
- One-click unsubscribe: `contacts.unsubscribeUrl({ email })` returns a link
  to `/api/_bunderstack/unsubscribe`, signed with `AUTH_SECRET`. `GET` shows
  a confirmation page and `POST` (RFC 8058 `List-Unsubscribe-Post`)
  unsubscribes. `contacts.unsubscribeUrl` in the config points links at the
  application's own page, which calls `contacts.unsubscribeByToken`.
- `contacts.capture` mounts `POST /api/_bunderstack/contacts` for sign-up
  forms: JSON or form posts, a honeypot field, ten posts a minute per
  address, and the same answer whether or not an address was known.

## 0.30.0

- `email()` declares an email channel whose provider the host chooses. On
  Bunderhost the project's Messaging tab switches it between hosted SES and
  the project's own Resend account without a code change; locally it
  captures. The host names the choice in `BUNDERSTACK_MESSAGING_CONFIG.email`
  (`{ send, receive? }`); `receive` lets a project send through one provider
  and receive through another. A provider this version cannot send through
  fails at startup. The journal's `provider` column records the provider a
  message went through, or `managed` when nothing was chosen. `ses()` and
  `resend()` are unchanged and ignore the host's choice.
- Email providers are a registry inside the messaging runtime; adding one is
  an adapter and an entry. `EMAIL_PROVIDERS` (from `bunderstack` and
  `bunderstack/blueprint`) lists the providers a managed channel can be
  routed to: `ses`, `resend`.
- The host can set a managed channel's sender in
  `BUNDERSTACK_MESSAGING_CONFIG.email.channels.<channel>.from`, so a channel
  can send from another domain without a code change. A `from` declared in
  code still wins.

## 0.29.1

- An error report keeps what caused it. Drizzle wraps every driver error in
  `Failed query: …` and keeps the driver's own error in `cause`; the report
  sent to Bunderhost carried only the wrapper, so an issue said which query
  failed but not why. The stack now ends with a `Caused by:` line for each
  error in the chain (up to five), and the message, which issues are grouped
  by, stays the wrapper's. `job.retrying` and `job.failed` log lines gain a
  `cause` field with the innermost message.
- A read from a remote libSQL database (Turso, sqld) that meets a dropped
  connection (`ECONNRESET`) or a 502/503/504/52x from the edge is sent once
  more after 100 ms. Only a pipeline outside a transaction whose statements
  are all `select`, `explain` or a write-free `with` is replayed; a write is
  never sent twice, because the first attempt may have reached the database.
  An app that creates its own `@libsql/client` gets the same by passing
  `fetch: retryingReadFetch((request) => fetch(request))` from
  `bunderstack/libsql`.

## 0.29.0

- The jobs table holds work, not history. A queue job's row is deleted the
  moment it succeeds; before, it stayed as `succeeded` for a day, so a busy
  app wrote, rewrote and later swept a row for every run and paid its database
  provider for each. What remains of a finished attempt is the structured
  `job.*` log line and, new, a run record in the telemetry batch (`jobs[]`:
  type, kind, outcome, attempt, `runAt`, `finishedAt`, duration and the error,
  never the payload), which Bunderhost stores next to the app's logs and lists
  in its Background tab. Failed rows keep their 30-day retention. The first
  hourly sweep after upgrading deletes the succeeded rows an earlier release
  left behind, in batches.
- A cron owns one row instead of one per occurrence. Its `dedupeKey` is now
  the constant `@slot` and its `runAt` the slot it last ran or is running for;
  a due minute moves the row with one insert-or-update, which any number of
  workers may race for. Slots run one at a time per schedule, so
  `catchUp: 'all'` works through missed slots over successive ticks. A
  retrying cron keeps `runAt` on its slot and waits out the backoff in
  `lockedUntil`, which the claim now reads as "not before" on a pending row;
  the handler's `scheduledFor` is therefore the slot on every attempt, not
  only the first. Per-occurrence rows from earlier releases are swept with
  the succeeded rows.
- `fixture.jobs.inspect()` in tests lists the rows still queued; a job that
  succeeded is no longer among them.
- `TelemetrySink` gains `recordJobRun(event)`; a custom sink must implement it.

## 0.28.2

- Failed background jobs no longer stay in `_bunderstack_jobs` forever. Rows
  that end `failed` are deleted 30 days after they finish; succeeded rows keep
  their 24-hour retention. Each row carries the job's full payload and last
  error, so an app whose handler failed on every job grew the table without
  bound. The hourly sweep deletes in batches of 1,000, so the first sweep
  after upgrading does not hold the write lock through one long statement.
- The message journal no longer grows forever. `_bunderstack_messages` rows,
  with their recipients and content, and their `_bunderstack_message_events`
  are deleted 30 days after they were created. Sending or receiving a message
  runs the sweep at most once an hour per process; a failed sweep is logged
  and never fails the send.
- The job queue gains the `bjq_ready` `(type, status, run_at)` and `bjq_reap`
  `(status, finished_at)` indexes, which workerstack has had since 0.1.7.
  `claim()` read every finished row of a job type to find the runnable ones,
  and the retention sweep scanned every succeeded row; with these indexes both
  read only the rows they return. `bjq_type_status` is dropped: `bjq_ready`
  covers it as a prefix. Applications with committed migrations must run
  their `db:generate` command and apply the generated migration after
  upgrading; until then the retention fixes above work without the indexes.

## 0.28.1

- Security: requires Better Auth 1.7.16 (`peerDependencies.better-auth`
  `^1.7.16`). Better Auth's security release of 2026-11-03 fixes 12
  advisories in core and plugins; every earlier version, 1.6.x included, is
  affected. Update `better-auth` and every `@better-auth/*` package to
  1.7.16 together with this release. No bunderstack API changes.

## 0.28.0

- Receiving mail. `ses({ receive: true })` declares a channel that accepts the
  mail the host routes to it, and `jobs.inbound('<channel>', { handler })`
  handles each message as an ordinary durable job with the parsed message:
  sender, recipients, subject, text, HTML, threading headers, attachments,
  receipt verdicts and `raw()` for the original. The host delivers to
  `POST /api/_bunderstack/messaging/inbound`, signed with a secret from
  `BUNDERSTACK_MESSAGING_CONFIG`; a repeated delivery is a no-op.
  `app.messaging.<channel>.receiving` and `.domains` say whether mail is
  routed to the channel yet. Tests deliver with
  `t.messaging.<channel>.receive({ from, to, … })`.
- `ses()`: Amazon SES as an email provider, sent with one signed SES v2
  request and no AWS SDK. On Bunderhost the platform supplies the credentials.
- `headers` on email messages (`In-Reply-To`, `References`, `X-…`) for Resend,
  SES and custom adapters, and `messageId` in the result when the provider
  makes it knowable.
- Fixed: hosted applications now tag Resend sends with
  `bunderstack_message_id` and `bunderhost_environment_id`. Bunderhost matches
  delivery events by these tags, and no version since 0.24 set them, so no
  delivery, bounce or complaint event reached the journal.

## 0.27.0

- Reports errors and performance to Bunderhost when the platform supplies
  `BUNDERHOST_TELEMETRY_URL` and `BUNDERHOST_TELEMETRY_TOKEN`: unhandled
  exceptions in API procedures, failed job and cron runs on every attempt,
  uncaught exceptions and unhandled rejections of the process, and request and
  job durations as window deltas. Without the variables nothing is sent.
- `app.telemetry.captureException(error, { source: 'api', … })` reports an
  error the application caught itself.
- `withTelemetry(app, fetch)` from `bunderstack/start` times SSR requests of a
  TanStack Start server entry and reports what they throw.

## 0.26.0

- Automatically installs Bunderhost managed identity for applications with Better
  Auth tables when the host supplies its sensitive server configuration.
- Declares protocol 2 capability in the blueprint and supports dynamic provider
  discovery and selected-provider login through `createStartAuthClient`.
- Uses the same `workerstack/managed-auth` SDK as Cloudflare applications.
  Set `auth.managedIdentity: false` when using a custom adapter.

All notable changes to `bunderstack` will be documented in this file.

## [0.25.6] — 2026-10-08

### Fixed

- Production bundles that import `bunderstack` no longer contain testing code
  or `drizzle-kit`. `backend.test()` loaded the testing code with a dynamic
  import that Vite (and rolldown via Nitro, as TanStack Start uses) followed
  into `drizzle-kit/api`, which imports every drizzle driver. Apps that do not
  install those optional peers failed `vite build` with errors such as
  `"RDSDataClient" is not exported by "__vite-optional-peer-dep:@aws-sdk/client-rds-data:drizzle-orm"`.
  Bundlers now cannot follow that import, so you can remove workarounds such
  as `rollupConfig.external: [/^drizzle-kit(\/|$)/]`. `backend.test()` works
  as before when your tests run against the installed package.

## [0.25.5]

### Added

- New-app skills and the TanStack Start SaaS template include Uncheck,
  editable formatting defaults, and staged lint/format pre-commit hooks.
  Full-project checks include TypeScript; the hook only runs Oxlint and Oxfmt.
- The README starts with `bunx bunderstack skills`, including agent discovery
  and reload guidance for starting an app before installing the framework.

### Fixed

- `bunderstack skills` no longer loads the backend's optional dependencies,
  so skills can be installed in an empty directory before creating an app.

## [0.25.4] — 2026-10-06

### Fixed

- `bunderstack blueprint` no longer fails with
  `AUTH_SECRET: required in production` when the app declares `AUTH_SECRET`
  as optional in its env schema. The generator probes the backend with
  `NODE_ENV=production` and its own `AUTH_SECRET`; probing the optional key as
  `undefined` removed that secret. Keys the probe sets itself (`NODE_ENV`,
  `AUTH_SECRET`, `DATABASE_URL`, `BUNDERSTACK_ROLE`) are no longer probed as
  `undefined`. Platforms such as Bunderhost inject `AUTH_SECRET`, so apps
  deployed there can keep it optional and out of the required environment.

## [0.25.3] — 2026-10-03

### Fixed

- `createApiHandlers(app)` from `bunderstack/start` now registers `GET`, `HEAD`,
  `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`. Before, it registered only
  `GET`, `POST`, `PATCH`, and `DELETE`, so TanStack Start sent a `PUT` request
  to SSR: the client got 200 with HTML and the write did not run.
- Expected API errors are no longer logged as
  `[bunderstack-api] 500 Internal Server Error`. The response status was
  already correct (for example 401 or 409); only the log was wrong, because
  oRPC v2 errors have no `status` field. Declared errors such as
  `errors.CONFLICT(...)` are also no longer logged as
  `Unhandled error in procedure`. Real 5xx errors are still logged.

## [0.25.2] — 2026-09-27

### Fixed

- `files.<bucket>.upload(file)` from the query client no longer fails with
  `NOT_FOUND` for buckets that use presigned uploads (S3, Tigris). The client
  sent the full file id (`media/<uuid>.jpg`) to `confirmUpload`, and the server
  added the bucket name again. The client now sends the bucket-relative id.
  Proxy uploads (local storage) were not affected.

## [0.25.1] — 2026-09-25

### Fixed

- Apps whose schema declares no Better Auth `user` and `session` tables no
  longer build or run a Better Auth instance. With better-auth 1.7.6 or later,
  such apps failed every request, or failed to start with `openapi: true`,
  with `BetterAuthError: Drizzle schema mismatch`. They now serve no
  `/api/auth/*` routes and no auth OpenAPI paths. `app.auth` and `ctx.auth`
  still build the instance on first use.

### Changed

- The repository tests against better-auth 1.7.6.

## [0.25.0] — 2026-09-25

### Added

- `jobs.enqueue(name, input, { tx })` inserts the job row through the caller's
  Drizzle transaction on `app.jobs`, `context.jobs`, job handler `ctx.jobs`,
  and test fixtures. The job becomes visible to workers only when the
  transaction commits, and a rollback removes it, so applications no longer
  need an outbox table to schedule work atomically with their writes. `app.jobs`
  types `tx` as the app's `BunderstackTx`; a transaction of the other database
  dialect throws. Delivery stays at-least-once.
- `dedupeUntil: 'start' | 'finish'` on `j.job()` declarations. The default
  `'finish'` keeps today's behavior: a `dedupeKey` collapses enqueues until the
  job reaches a terminal state. `'start'` releases the key when a worker claims
  the job, so an enqueue during the run schedules one more run that reads the
  newer state. Cron declarations reject `dedupeUntil`.
- Export the `DedupeUntil`, `EnqueueTransaction`, and `TypedEnqueueOptions`
  types.

## [0.24.6] — 2026-09-21

### Fixed

- Keep `@orpc/server` and `@orpc/client` peer-owned so Bunderstack, application
  middleware, and `@orpc/openapi` share one oRPC runtime instance. This prevents
  `.route()` from disappearing when Bun would otherwise install an isolated
  server copy below `bunderstack`.

## [0.24.5] — 2026-09-19

### Security

- Upgrade the synchronized oRPC dependency set to `2.0.0-beta.37`, which fixes
  the RPC serializer metadata denial-of-service vulnerability described in
  GHSA-4p2c-m292-ghmh.

### Fixed

- Adapt response-header propagation and RPC client URL typing to the updated
  oRPC handler and client contracts.

## [0.24.4] — 2026-09-19

### Fixed

- Preserve Better Auth's `emailVerified` value in `context.getSession()` and
  normalize a missing or malformed value to `false`, so applications can
  enforce verified-email access without patching Bunderstack.

### Added

- Add `defineSessionUser({ mapUser })` and the `session` declaration option for
  explicitly projecting application user fields into public and protected API
  contexts with inferred TypeScript types. Framework-owned identity fields
  cannot be overridden by the mapper.

## [0.24.3] — 2026-09-16

### Fixed

- Prefer the configured `APP_URL` when resolving relative API URLs during
  server-side rendering. Internal HTTP reverse-proxy requests no longer
  override the public HTTPS origin and cause unhandled redirects in RPC
  clients. Browser requests and the request-origin fallback are unchanged.

## [0.24.2] — 2026-09-14

### Fixed

- Remove redundant `& Auth` intersection from `BunderstackAuth<TConfig>`.
  The intersection forced TypeScript to evaluate the full Better Auth
  `router<Options>` endpoint type (~4 000 lines) twice — once for the
  concrete plugin configuration and once for the bare default — causing
  `tsc` to hang or OOM in projects with many auth plugins.

## [0.24.1] — 2026-09-14

### Fixed

- Preserve the exact Better Auth configuration through `defineAuth()`,
  `bunderstack()`, and `BunderstackApp`, so plugin APIs and session fields
  remain available on `app.auth`.
- Keep `drizzle-kit` out of the production `bunderstack/provision` bundle.
  Production provisioning now requires committed migrations; development
  schema push lives in `bunderstack/provision-schema`.

## [0.24.0] - 2026-09-05

### Changed

- **Env-first declarations.** The declaration stays one object, and the slots
  that hold credentials — `database`, `storage`, `messaging`, and `realtime` —
  now also accept a function of the validated environment; `auth` has taken a
  `{ db, env }` builder since 0.22. A slot function is resolved once per
  `inspect()`, `start()`, and test fixture, and it supplies values, never
  shapes.
- **`backend.manifest` becomes `backend.inspect({ env })`.** A manifest depends
  on the environment, so it is a call. Inspection validates the environment,
  resolves the declaration, and builds the manifest without opening a database,
  a bucket, a provider connection, or a worker.
- **`email` becomes `messaging`.** Channels are named, each names one provider,
  and each provider carries its own message type. `app.email.send()` becomes
  `app.messaging.<channel>.send()`, `ctx.email` becomes `ctx.messaging`, and
  `t.email.sent` becomes `t.messaging.<channel>.sent`. Providers are declared
  with `resend()`, `smtp()`, `customEmail()`, and `telegram()`.
- **Capture replaces the console provider.** A channel whose required
  configuration is absent or empty writes the message to the journal instead of
  sending, and prints it locally. On a host the body stays out of the logs. A
  wrong key and a rejected request still raise.
- **The message journal replaces the email log.** `_bunderstack_messages` and
  `_bunderstack_message_events` replace `_bunderstack_emails` and
  `_bunderstack_email_events`, and record the channel, provider, credential
  source, status, recipients, content, and error. Applications with committed
  migrations must run their `db:generate` command and apply the generated
  migration after upgrading.
- Manifest version 4 adds `messaging.channels`; the blueprint gains
  `resources.messaging`. Neither carries a key, a token, or a sender address.

### Added

- **Managed messaging credentials.** `BUNDERSTACK_MESSAGING_CONFIG` supplies
  provider-keyed defaults that every channel of that provider shares. A field
  the channel declares itself wins field by field, and each journal row records
  whether its credentials were `explicit`, `managed`, or `capture`.
- **Blueprint shape probes.** Blueprint generation resolves the declaration
  against two accepted environments and rejects a declaration whose shape
  depends on a value, naming the differing paths and never a value.
- **Hosted contract checking.** `bunderstack blueprint --hosted-check` compares
  an inspected declaration with the committed blueprint. At runtime,
  `BUNDERSTACK_BLUEPRINT_PATH` makes `start()` verify that contract before it
  connects to anything.
- `defineApi({ schema, env, messaging })` types `context.messaging` exactly for
  a router declared in its own module.
- `createMessaging(channels, { env, db })` builds the same channel facades
  outside a started app, for a Better Auth builder or a script. It replaces
  `createEmail`.

### Removed

- The eager `backend.manifest` property, the `email` configuration key,
  `app.email`, `ctx.email`, and `t.email`. See `docs/MIGRATION-0.24.md`.

## [0.23.4] - 2026-09-01

### Fixed

- **Cron scheduler read amplification.** Background workers now hydrate each cron
  watermark once per process and advance it in memory instead of aggregating
  `_bunderstack_jobs` every polling cycle. Cron slots retain their dedupe key
  through terminal status so delayed workers cannot recreate a completed slot.
  The jobs table adds the `bjq_type_run_at` index; applications with committed
  migrations must run their existing `db:generate` command and apply the
  generated migration after upgrading.

## [0.23.2] - 2026-08-31

### Fixed

- **Renewable job leases.** Active handlers renew their fenced lease while
  running, preventing a healthy long-running job from being reclaimed.
- **Bounded execution.** Jobs may use `leaseDuration`, `maxRuntime`, and
  `ctx.signal`; `timeout` remains a deprecated alias for the lease duration.
- **Safe observability.** Queue lifecycle events are structured JSON without
  payloads or exception stacks; agent-chat forwards queue cancellation to its
  provider request.

## [0.23.1] - 2026-08-31

### Changed

- **Continuous background-job concurrency.** Workers now fill declared
  concurrency above the internal ten-row claim batch and refill each freed slot
  immediately instead of waiting for the slowest job in a wave. Deterministic
  fixture ticks retain complete-wave execution.

## [0.23.0] - 2026-08-29

### Added

- **Environment metadata.** `env.meta` declares `sensitive` and `description` per
  key. Server keys default to sensitive and client keys can never be — `PUBLIC_*`
  values ship to the browser. Both reach the manifest and the blueprint; values
  never do.
- **Application operation catalog.** The blueprint gains `api.operations`, listing
  the procedures an application declared itself with an `effect` of `read`,
  `mutation`, or `unknown`. Generated CRUD, storage, and realtime routes stay
  derivable from `resources`.
- **Readiness endpoint.** `GET /api/readiness` reports database reachability,
  schema provisioning, and background-queue backlog, and echoes
  `BUNDERSTACK_REVISION` as `revision`. `GET /api/health` is unchanged.
- **`isSensitiveEnvVar(entry)`** exported from `bunderstack/blueprint`, encoding
  the scope-based default for blueprints written before this release.

### Changed

- **Forward-compatible blueprint parsing.** Every object in the blueprint schema
  now preserves unknown keys instead of rejecting the file, so a host can read a
  blueprint written by a newer generator. Run `bunderstack blueprint` to
  regenerate; the new sections only appear after you do.
- The application router passed as a callback is now resolved once when
  `bunderstack(config)` is called rather than at `start()`, so the manifest and
  the running app describe the same router.

## [0.22.1] - 2026-08-28

### Added

- **Configured test factories.** `backend.test.configure({ env, database, logs, setup })`
  creates a reusable fixture factory. Per-test options deep-merge `env` and
  `database`, and the setup result is available as `fixture.context`.
- **Fixture-owned cleanup and logs.** `fixture.defer()` runs async cleanup in LIFO
  order before runtime shutdown. Internal runtime logs are captured by default in
  `fixture.logs`; use `logs: 'inherit'` to forward them or `logs: 'silent'` to discard
  them.
- **Complete auth test lifecycle.** Added `signInEmail()`, `getSession()`, `signOut()`,
  and `verifyEmail()`. Mock identities are header-scoped, so multiple users can safely
  coexist in one fixture.
- **Queue inspection.** `fixture.jobs.inspect()`, `.pending()`, and `.failed()` expose
  normalized queue rows and accept `name` and `dedupeKey` filters.

## [0.22.0] - 2026-08-28

### Breaking Changes

- **Flat subpath exports.** Every nested subpath is now a single segment:
  `bunderstack/database/libsql` → `bunderstack/libsql` (same for `bun-sql`, `pglite`,
  `postgres-js`), `bunderstack/client/react` → `bunderstack/client-react` (same for
  `rest`, `solid`, `svelte`, `vue`), `bunderstack/query/react` → `bunderstack/query-react`,
  `bunderstack/start/auth` → `bunderstack/start-auth`, `bunderstack/schema/pg` →
  `bunderstack/schema-pg`, `bunderstack/typeid/pg` → `bunderstack/typeid-pg`,
  `bunderstack/email/smtp` → `bunderstack/email-smtp`. TypeScript's auto-import
  completion returns a replacement span covering the whole specifier for any
  multi-segment subpath, so accepting the suggestion dropped the package name and
  produced a broken import. Single-segment names get the correct span.
- **Pure declaration and explicit runtime separation.** Replaced `createBunderstack()`
  with synchronous `bunderstack(config)`. The declaration computes static metadata
  synchronously (`backend.manifest`) without connecting to databases, reading ambient
  `process.env`, or starting background workers.
- **Explicit startup environment.** `backend.start({ env })` treats the passed `env`
  object as the exclusive source of environment configuration and never mixes it with
  `process.env`.
- **Pure Blueprint generation.** `bunderstack blueprint` now directly imports
  `backend` declarations without booting the runtime or relying on
  `BUNDERSTACK_INTROSPECT`.

### Added

- **First-class testing framework (`bunderstack/testing`).** Exported `createTestApp`,
  `TestFixture`, and `backend.test()`:
  - Lexical fixture lifecycle with `AsyncDisposable` (`await using t = await backend.test()`).
  - Isolated in-memory/temporary databases for libSQL and PGlite.
  - In-memory email capturing (`t.email.sent`), isolated local storage (`t.storage.read`),
    and forced memory realtime.
  - Real Better Auth sign-up (`t.auth.signUpEmail()`), session mocking
    (`t.auth.mockSession()`), and typed in-process RPC clients (`t.client(identity)`).
  - Deterministic job execution with `t.jobs.runNext()` and `t.jobs.runUntilIdle()`
    without network or timing delays.

## [0.21.0] - 2026-08-25

### Changed

- **Consolidated package architecture.** Merged `bunderstack-client`,
  `bunderstack-query`, `bunderstack-sync`, and `bunderstack-start` into the single
  `bunderstack` npm package. Consumers now install only `bunderstack` and import
  modules via clean subpath exports:
  - `bunderstack/client` (core RPC client & framework-neutral `LiveView`)
  - `bunderstack/client/rest` (type-safe REST client)
  - `bunderstack/client/react`, `bunderstack/client/solid`, `bunderstack/client/svelte`, `bunderstack/client/vue` (UI framework live view bindings)
  - `bunderstack/query` & `bunderstack/query/react` (TanStack Query client and hooks)
  - `bunderstack/sync` (TanStack DB client with realtime collections)
  - `bunderstack/start` & `bunderstack/start/auth` (TanStack Start full-stack integration)
- Framework integrations (`react`, `solid-js`, `vue`, `@tanstack/react-query`,
  `@tanstack/react-start`, `@tanstack/db`, etc.) and database drivers remain
  optional peer dependencies.

## [0.20.0] - 2026-08-25

### Added

- **Framework-neutral typed client.** The new `bunderstack-client` package
  exposes `createClient<App>()`, confirmed realtime `LiveView`, and thin Solid,
  React, Vue, and Svelte adapters. TanStack Query and TanStack DB integrations
  reuse the same transport and realtime primitives.
- **Confirmed mutation correlation.** CRUD writes propagate an opaque
  `operationId` into live-view frames. Reconnect snapshots settle successful
  writes whose delta was lost, and a heartbeat watchdog reconnects silent
  streams.

### Changed

- **Direct oRPC CRUD inputs.** Update procedures now accept
  `{ id, ...changes }`; REST keeps `PATCH /api/{table}/{id}` and rejects an
  immutable `id` in the body. Live frames preserve the table row type.
- **Optional REST artifact.** OpenAPI route-map generation is now the fallback
  for separate frontend repositories and deliberately excludes Better Auth
  routes, which continue to use the official Better Auth client.

## [0.19.2] - 2026-08-24

### Added

- **Solid and Bun SSR application support in deployment blueprint.** The
  `bunderstack blueprint` generator and contract schema now support
  standalone Solid 2, Bun SSR, and custom full-stack setups without requiring
  `@tanstack/react-start`. The generator automatically infers the framework from
  declared dependencies.

## [0.19.1] - 2026-08-23

### Fixed

- **Inline source maps in published packages.** `tsconfig.build.json` enables
  `inlineSources: true` across all packages, embedding TypeScript source code
  into `.js.map` files. This prevents bundlers and dev servers (like Vite) from
  emitting warnings about missing source files when consuming packages whose
  `src/` directory is omitted from npm tarballs.

## [0.19.0] - 2026-08-23

### Added

- **Live views.** `GET /api/live/{table}` streams one list query: a snapshot of
  the result, then only the changes that belong to it. The server evaluates the
  view's filters per record and places each row (`afterId`), so a client keeps
  the view current without a cache, without invalidation, and without repeating
  the sort. Every connection opens with a snapshot, which makes a reconnect its
  own resynchronisation. The new `bunderstack/live` subpath holds a
  dependency-free browser client (`createLiveView`) built on `subscribe` plus
  `getRows`. Reading a live view needs the table's `list` right, which also
  gates every delivered change.

## [0.18.0] - 2026-08-20

### Fixed

- **A realtime stream that dies without closing is now detected.** A connection
  killed by a proxy idle-timeout, a sleeping laptop, a NAT rebind, or a phone
  moving between networks left the client's `for await` suspended forever: it
  neither resolved nor threw, so the retry loop below it never ran and the
  client stayed silently stale until a reload. The server already sent a
  heartbeat every five seconds and the client discarded it. The heartbeat now
  advertises its interval, and the client tears the connection down after 2.5
  intervals of silence and reconnects.
- `RPCHandler` no longer receives `customErrorResponseBodyEncoder`, which is not
  part of `RPCHandlerOptions`. The option was ignored at runtime and failed the
  build. Unhandled procedure errors are still logged by `mapBunderstackErrors`
  for every transport, now covered by a test.

### Added

- **`notifyScheduler` on `syncRealtime`** — `'frame'` (default), `'sync'`, or a
  millisecond debounce. Changes are buffered and reach the cache in one flush,
  with invalidations deduplicated by query-key hash: a burst of fifty changes to
  one table used to issue fifty `invalidateQueries` calls and now issues one.
- **`apply: 'patch'` on `syncRealtime`** — writes changes into cached list
  results instead of invalidating them, so a write costs one request instead of
  two. A list is patched only when its membership and ordering can be settled
  locally, and invalidated otherwise.
- `RealtimeHeartbeat` carries `intervalMs`, so a client sizes its own
  dead-stream timeout from the server's real setting.

### Changed

- **Realtime cache writes are batched by default.** `notifyScheduler` defaults
  to `'frame'`, so an event no longer reaches the cache in the same tick it
  arrives. Applications that depended on the synchronous write can pass
  `'sync'`.
- Connection lifecycle and flush pacing moved into their own modules inside
  `bunderstack-query`. The public API is unchanged.
- Documented the provider-neutral production container contract and
  Bunderhost's custom Dockerfile convention.

## [0.17.1] - 2026-08-13

### Added

- Every configured email is recorded in internal journal tables, including
  captured, sent, failed, and provider-updated delivery states.
- Bunderhost can supply a managed Resend provider and sender at runtime.
- Resend messages carry stable email and environment tags for webhook
  correlation across production and preview deployments.

## [0.17.0-beta.4] - 2026-08-12

### Added

- **`auth` accepts a builder** — `auth: ({ db, env }) => BetterAuthConfig`, alongside the existing plain-object form. `db` is the app's own connection, typed from `schema` alone, so better-auth database hooks can live in their own file without importing the app they help type — the same reason `api`, `jobs`, and `routes` take builders. Applications no longer need a second drizzle instance just to give auth hooks a database. Exported `AuthConfigContext`, `AuthConfigInput`, `AuthConfigFactory`, and `resolveAuthConfig`.

## [0.17.0-beta.3] - 2026-08-12

### Breaking

- **The package publishes built `dist`, not raw `src`.** Every entry point now
  resolves to `dist/<entry>.js` with `dist/<entry>.d.ts` beside it, and the
  tarball no longer contains TypeScript sources. Consumers therefore typecheck
  our _declarations_, which `skipLibCheck` can suppress — previously our sources
  were compiled under the app's own flags, where `exactOptionalPropertyTypes`
  alone produced 168 errors inside `node_modules` and
  `noPropertyAccessFromIndexSignature` another 79. A strict app now sees zero
  (`bun run verify:consumer` packs, installs, and proves it).
- **`createAuth` returns better-auth's plain `Auth`** instead of the
  plugin-parameterised instance type. The value is unchanged; only the declared
  type is narrower, because the inferred one did not survive declaration emit.
  Plugin endpoints are still reachable through runtime checks.
- **Relative imports inside the published JS and declarations carry `.js`
  extensions**, so the build no longer depends on bundler-style resolution.

### Fixed

- **Generated CRUD types survive publishing.** Declaration emit inlined
  drizzle-valibot's internal generics (`TRefinements`, `TType`) into the
  published `.d.ts`, where they are unbound — a `notNull` column silently became
  optional for consumers. `select`, `update`, and `list` schemas now state their
  types explicitly, which also makes the emitted API dramatically smaller.
- `lookupIdempotency` no longer takes an unused config parameter, and
  `Bun.Image` is typed locally so image transforms compile against any
  `bun-types` version and report a clear error on an older Bun.

### Added

- `bun run build` (and `prepare`/`prepack`) build every package;
  `scripts/build-package.ts` fails the build if an emitted import resolves to
  nothing.
- `bun run verify:consumer` — packs the tarballs, installs them into a scratch
  app with the strictest common flags and `skipLibCheck: false`, then typechecks
  and smoke-runs it.
- `noUnusedParameters` and `noImplicitReturns` are on in every package.
- The tarball now includes `CHANGELOG.md`, and the README links to the migration
  guides with absolute URLs so they are reachable from an installed package.

## [0.17.0-beta.2] - 2026-08-12

Migration guide: [docs/MIGRATION-0.17.md](https://github.com/kirill-dev-pro/bunderstack/blob/main/docs/MIGRATION-0.17.md).

### Breaking

- **Generated `list` takes a typed, nested `filters` object.** Filter, sort, and
  paging parameters are now declared by a per-table schema derived from the
  table's columns and its `access` allowlists, and query strings are coerced to
  those types by oRPC's `SmartCoercionHandlerPlugin`. `?filters[authorId]=u1`
  replaces `?authorId=u1`, `?filters[id][]=a&filters[id][]=b` replaces the
  comma-separated `?id=a,b`, and a bare query param is now a 400 instead of a
  silent filter. On the client, `filters` autocompletes to real columns and
  rejects wrong value types at compile time.
- **Error codes are oRPC's own codes.** `VALIDATION_ERROR` → `BAD_REQUEST`,
  `RATE_LIMITED` → `TOO_MANY_REQUESTS`. `BUNDERSTACK_ERROR_STATUS_MAP` is
  removed along with the handlers' `errorStatusMap` override.
- **Realtime events and subscriptions name tables by schema key**, not SQL table
  name, so one name works for procedures, subscriptions, and events. Only
  affects apps whose schema key differs from the table name.
- **`ScopedCollectionOptions.filter` → `filters`** in `bunderstack-sync`, and
  `table.list(input)` forwards its input to the procedure unchanged.
- **`filterableColumns` / `sortableColumns` no longer reject** column names like
  `limit` or `sort`; nesting removed the collision that made the rule necessary.

### Fixed

- **Client errors answer 4xx instead of 500.** Because the custom status map had
  no entry for oRPC's own codes, every schema failure and every rate-limit
  rejection answered HTTP 500 with a 4xx code in the body — on both REST and
  RPC. Validation responses now also carry `details` naming the failing field.
- **REST list parameters work.** `?offset=` and `?count=` failed validation
  because only `limit` was coerced from its query string; numeric, boolean, and
  date filters had no way through at all.
- **`operations.list` no longer reads the raw request URL.** The validated input
  is the only source, so a query param can no longer bypass the procedure schema
  and reach the WHERE clause.
- **Realtime updates reach sync collections** for tables whose schema key is not
  the SQL name; they previously degraded to refetch-only.
- **Packages compile under a consumer's `noUnusedLocals`.** Type-probe files are
  excluded from the tarball, unused imports are gone, and every package builds
  with the flag on so this cannot rot again (`scripts/packaging-contract.test.ts`).

### Added

- **`ApiContext` is exported**, so shared middleware can be declared as
  `os.$context<ApiContext<typeof schema>>()` instead of over a hand-written
  minimal context.
- `@orpc/json-schema` as a direct dependency (query/body coercion plugin).

## [0.17.0-beta.0] - 2026-08-11

The oRPC-first redesign: one procedure graph for CRUD, storage, realtime, and
custom procedures, served as RPC at `/api/rpc/*` and REST/OpenAPI at `/api/*`.

### Breaking

- **tRPC is replaced by oRPC.** `trpc:` → `api:`, `.query()`/`.mutation()` →
  `.handler()`, `ctx` → `context`. `@trpc/server` is no longer a dependency.
- **Validation is Standard Schema** (valibot in the box; zod and arktype work,
  with valibot the only vendor the bundled OpenAPI generator can convert).
- **Realtime runs on oRPC Publisher** as an event-iterator procedure at
  `/api/realtime`, with heartbeats and `Last-Event-ID` resume; the previous
  in-house broker is gone.
- **Storage and CRUD are procedures**, not bespoke Hono handlers.
- **`bunderstack-query` exposes oRPC's TanStack Query utilities.**
  `queryOptions(input, opts)` → `queryOptions({ input, ...opts })`,
  `keys.all` → `key()`; `listQuery`/`getQuery` are gone.

## [0.16.0] - 2026-08-07

### Breaking

- **Cron collapsed into the jobs table.** A cron occurrence is now an ordinary queue job with `type = 'cron:<name>'`, `runAt = <slot>`, and `dedupeKey = String(slot)`, reusing the existing `unique(type, dedupeKey)` constraint for exactly-once slot ownership. The `_bunderstack_cron_runs` table is dropped — **run `drizzle-kit generate` and apply the migration**.
- **Removed `app.startCronScheduler()`.** Cron runs through the same tick everywhere, so the development/production split no longer exists.
- **Removed the signed cron endpoints** `POST /api/_bunderstack/cron/:name` and `POST /api/_bunderstack/maintenance/:name`, along with `signScheduleRequest` / `verifyScheduleRequest` and the `BUNDERSTACK_CRON_SECRET` environment variable. Platforms no longer dispatch individual cron slots.
- **`bunderstack/cron` export changed.** It no longer re-exports the signing helpers; it now exports `parseCron`, `cronMatches`, `slotsDue`, `floorSlot`, `CRON_PREFIX`, and `SLOT_MS`.
- **`JobsRuntimeFacade.tick()` returns `TickResult`** (`{ claimed, ran, failed }`) instead of `void`.
- **Queue job names may not begin with `cron:`** — the prefix is reserved and rejected at startup.
- **`concurrency` is rejected on cron definitions** at startup; cron slots are already unique.
- **Removed the `envSource` config option**, replaced by `processEnv` (see below).

### Added

- **`BUNDERSTACK_ROLE`** (`all` | `web` | `worker`, default `all`) makes process topology a deployment concern. The background loop starts automatically when the role includes the worker; no application code calls `startWorker()`. Override with `background: { autoStart: false }`.
- **`app.backgroundRunning`** reports whether this process runs the background loop.
- **Cron definitions gained `retries`, `backoff`, `timeout`, and `onFailed`**, matching queue jobs. Previously a throwing cron handler was never retried.
- **Cron definitions gained `catchUp`** (`'latest'` default, or `'all'`) and `catchUpWindow` (default 1 hour) controlling how missed slots are handled after downtime.
- **`routes` config option** — a builder callback `(ctx) => Hono` mounting custom Hono routes at root, ahead of bunderstack's own. The context carries `db`, `env`, `storage`, `email`, `jobs`, `realtime`, `auth`, plus lazy `getSession(request)` / `getUser(request)`. Exported as `BunderstackRouteContext`.
- **`processEnv` config option** — a single stand-in for `process.env`, feeding both env validation and platform overrides. Replaces `envSource` and unifies what were three separate injection points.
- **`typecheck` script** on the package.

### Fixed

- **Terminal job updates are fenced on the held lease.** A worker whose lease expired could previously mark a row `succeeded` after another worker re-claimed and re-ran it, and could fire `onFailed` twice.
- **Retry backoff is jittered** (±20%), so jobs failed by a shared outage no longer retry in lockstep.
- **Custom routes are rate limited.** Routes mounted via `routes` sit inside the rate-limited app; the previous external-wrapper workaround left them uncovered.
- **`bunderstack/cron` no longer imports a deleted module.** The entry point was broken at runtime.
- **Succeeded-row reaping moved off the per-tick path** to at most hourly. Retention is unchanged at 24h.
- `tableEntryForName` is defined once in `access.ts` instead of copied into four modules, so CRUD, realtime, and route validation cannot disagree on which tables are enabled.

## [0.15.2] - 2026-08-05

### Fixed

- S3 uploads carry the correct content type.
- Documented the nested `node_modules` resolution issue for consumers.

## [0.15.1] - 2026-08-04

### Fixed

- Blueprint generator tests use a cross-platform temp directory; the CLI is
  marked executable.

## [0.15.0] - 2026-08-04

### Added

- **Deployment blueprints** (`bunderstack blueprint`) — static deploy metadata a
  hosting platform can read without executing application code.

## [0.13.0] - 2026-08-01

### Added

- **`StorageFacade.upload()`** for server-generated files.
- Nested file paths in the storage `GET`/`DELETE` routes.

## [0.12.0] - 2026-07-31

### Added

- **`storage` in the procedure context**, alongside `db`, `env`, and the rest.

### Fixed

- Presign fallback uses the configured default bucket.

## [0.11.0] - 2026-07-30

### Added

- **`BunderstackJobContext`** exported as a type alias for typing job handlers.

## [0.10.0] - 2026-07-28

### Added

- **Static Deployment Metadata**: Preserve cron schedule literals in the public jobs type so hosting platforms can infer deployment requirements without executing application code.

### Fixed

- **Browser Timer Compatibility**: Accept numeric timer handles in the local cron scheduler.

## [0.9.1] - 2026-07-26

### Fixed

- **npm Publish Workspace Resolution**: Automatically sanitize `workspace:*` dependency protocols to exact version specifiers (`^0.9.1`) during `npm publish` in CI/CD pipeline.

## [0.9.0] - 2026-07-26

### Added

- **Realtime Transport Metadata**: Added `realtime.transport` (`'disabled' | 'memory' | 'redis'`) to `RealtimeFacade` and `app.realtime`.
- **Manifest Transport Inspection**: Added `realtimeTransport` field to `BunderstackManifest` and `buildManifest()` for platform introspection (Bunderhost).
- **Standalone Worker Transport Safety**: `app.runWorker()` now rejects in-memory realtime brokers by default to prevent silent event loss between web and worker processes. Added `allowProcessLocalRealtime?: boolean` flag for workers that do not publish realtime events.
- Exported `RealtimeTransport` and `createRealtimeFacade` from `bunderstack`.

### Fixed

- Fixed test isolation in worker and introspection unit tests when `process.env.REDIS_URL` is set in the execution environment.

## [0.8.0] - 2026-07-25

### Added

- **Static Dependency Boundaries**: Clean separation of database, auth, email, and storage adapter boundaries.
- **JobContext & tRPC Context Realtime**: Wired generic-typed `ctx.realtime` into background job handlers and tRPC procedures.
- **DB Provisioning Internals**: Standalone `bunderstack/provision` module for database migration tooling.
