import type { StartMiddleware } from '@solidjs/vite-plugin'

import { app } from './bunderstack'

/**
 * The mount — and the only one. Start mode's middleware receives the request
 * event and `next`; the request is `event.request`, and `app.handler` already
 * takes a `Request` and returns a `Response`. So putting Bunderstack in front
 * of the app is a path check and a delegation: no adapter, no body
 * marshalling, no custom Vite plugin, no second process.
 *
 * The same chain runs in `vite dev`, in `vite preview`, and inside the built
 * Nitro server, so one handler serves `/api` everywhere. During SSR the client
 * skips HTTP altogether and calls `app.handler` in process — see src/api.ts.
 *
 * This module is server-only: the browser bundle never imports it, so
 * Bunderstack and the database stay out of the client.
 */
const bunderstack: StartMiddleware = (event, next) =>
  new URL(event.request.url).pathname.startsWith('/api')
    ? app.handler(event.request)
    : next()

export default bunderstack
