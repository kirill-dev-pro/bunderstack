import type { StartMiddleware } from '@solidjs/vite-plugin'

import { app } from './bunderstack'

/**
 * The mount — the same one-handler story as todo-solid-2: Start mode's
 * middleware gets the request event, `event.request` is the `Request` that
 * `app.handler` takes, so /api is a path check and a delegation. The browser
 * bundle never imports this module.
 */
const bunderstack: StartMiddleware = (event, next) =>
  new URL(event.request.url).pathname.startsWith('/api')
    ? app.handler(event.request)
    : next()

export default bunderstack
