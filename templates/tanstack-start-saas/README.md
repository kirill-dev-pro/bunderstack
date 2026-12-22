# Bunderstack SaaS template — TanStack Start

A production-ready SaaS starting point built with **Bunderstack** and
**TanStack Start**. The example product, Handoff, tracks client projects from
brief to handoff: a workspace for project owners (`/app`), an admin area
(`/admin`) with its own TanStack Start auth context, owner-scoped CRUD,
email/password sign-in (Better Auth), realtime lists, file attachments and
background jobs.

## Quick Start

Copied out of the Bunderstack repository? In `package.json`, set `bunderstack`
to a released version instead of `workspace:*`, and replace
`bun ../../packages/bunderstack/src/cli.ts` with `bunderstack` in the scripts.

### 1. Installation

```bash
bun install
```

### 2. Environment Setup

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

### 3. Database & Schema Provisioning

Generate or push database schema:

```bash
bun run db:generate
```

### 4. Development Server

Start the full stack development server (Vite + SSR + Bunderstack backend):

```bash
bun run dev
```

A fresh local database starts from the seed in `src/bunderstack/seed.ts`: a
demo user (`demo@example.com` / `demo-password`), two projects and their
tasks. `bun run dev` asks for it by starting with `BUNDERSTACK_SEED=1`; a
database that is already seeded is left alone. To run it by hand:

```bash
bun run db:seed    # seed the local database, once
bun run db:reset   # empty the application's tables and seed again
```

The seed never runs in production. On Bunderhost a project can start its
pull request previews from it instead of from a copy of production data.

Run the background worker in a separate terminal:

```bash
bun run worker
```

### 5. Blueprint Validation

Validate the Bunderstack blueprint manifest:

```bash
bun run blueprint:check
```

To update the blueprint manifest:

```bash
bun run blueprint
```

## Code Quality

Bun 1.5 or newer lints and formats this project; there is no linter or
formatter to install. `.oxlintrc.json` holds the rules and `.oxfmtrc.json` the
style, a copy of Bunderstack's defaults: edit both freely. Keep the files:
without them Bun uses another rule set and another style.

```bash
bun run check # lint, check formatting, and type check the whole project
bun run fix   # apply safe lint fixes and formatting
```

After `git init`, `bun install` points Git at the hook in `.githooks` through
`prepare`. If you installed before initializing Git, run `bun run prepare`
afterwards. Each commit lints and formats staged files and blocks on remaining
errors. A file staged only in part is checked as staged and left as it is.
Type checking is left to `bun run check` rather than the commit hook.

Run `bun run check` in CI too: local hooks can be skipped. Run `bun run build`
before it there: the build generates the route tree the types need.

## Features

The template uses every part of Bunderstack, so each one has a working
example to copy:

| What                                                                          | Where                                            | On Bunderhost         |
| ----------------------------------------------------------------------------- | ------------------------------------------------ | --------------------- |
| Email/password sign-in, Google and GitHub through the host, `role` for admins | `src/bunderstack/auth.ts`, `/login`, `/register` | Users                 |
| Owner-scoped generated CRUD for projects, tasks and attachments               | `src/bunderstack/access.ts`                      | Data                  |
| Typed procedures and one middleware for every call                            | `src/bunderstack/api.ts`                         | Logs                  |
| Realtime updates on every list                                                | `connectRealtime` in `src/api.ts`                |                       |
| A private bucket for attachments, with thumbnails                             | project page, `attachFile`                       | Storage               |
| A public bucket for covers and newsletter images                              | `setProjectCover`                                | Storage, Broadcasts   |
| A queued job with a dedupe key: "Email me a digest"                           | `requestDigest`, `sendProjectDigest`             | Background, Messaging |
| A nightly cron that archives done tasks                                       | `archiveCompletedTasks`                          | Background            |
| Transactional mail (`email`) and newsletters (`news`) as separate channels    | `src/bunderstack/messaging.ts`                   | Messaging             |
| Incoming mail: `tasks+<projectId>@<domain>` becomes a task                    | `taskFromEmail`                                  | Messaging             |
| A signed webhook that adds tasks                                              | `taskWebhook`, `TASKS_WEBHOOK_SECRET`            | Environment           |
| Contacts from the landing form and the sign-up box                            | `contacts.capture`, `subscribeToNews`            | Contacts, Broadcasts  |
| Server-render timing and errors                                               | `withTelemetry` in `src/server.ts`               | Monitoring            |
| Admin-only reads across every account: users, projects, totals                | `adminUsers`, `adminProjects`, `adminOverview`   | Users, Data           |

Also:

- **Workspace and admin area**:
  - **Workspace (`/app/*`)**: guarded by the `clientAuth` route context.
  - **Admin (`/admin/*`)**: guarded by the `adminAuth` route context
    (`role: 'admin'`); every admin procedure checks the role again on the
    server.
- **Catch-all API Routing**: Integrated via `createApiHandlers(app)` in `src/routes/api/$.tsx`.
- **shadcn/ui Ready**: `components.json`, Tailwind v4, Radix primitives,
  Lucide icons and `cn()`. The tokens in `src/styles.css` use shadcn's names,
  so `bunx shadcn@latest add <component>` drops in components that already
  match.

## Design

- **Name.** The product's name comes from `PUBLIC_APP_NAME` (default
  `Handoff`). It is read at runtime, so set it on the host's environment
  variables page; the header, page title and footer follow.
- **Colour, type and radius** live as tokens at the top of `src/styles.css`,
  with a dark theme that follows the system setting. Components use
  `bg-primary`, `text-muted-foreground` and the like, never hex values, so a
  new brand is one block of edits. Type is Geist; one word of a landing
  headline can sit in `<em className="accent-word">` for an italic serif.
- **Status tones.** `Badge` has five tones, each with one meaning: neutral
  (not started), blue (in progress), amber (waiting on someone), green (done),
  red (a problem). Project statuses map to them in `src/lib/project-status.ts`,
  together with the labels people read; the raw column value is never shown.
- **Honest interface.** Every badge, number and status on screen comes from
  stored data, and every link goes somewhere. Keep it that way when you
  extend the template: no placeholder metrics, no "live" labels on static
  content, no links to `#`.

### Calling the webhook

```bash
body='{"projectId":"project_…","title":"Deploy finished"}'
sig="sha256=$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$TASKS_WEBHOOK_SECRET" -hex | sed 's/.* //')"
curl -X POST "$APP_URL/api/webhooks/tasks" \
  -H 'Content-Type: application/json' -H "X-Webhook-Signature: $sig" -d "$body"
```
