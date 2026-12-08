import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import { withSecurityHeaders, withTelemetry } from 'bunderstack/start'
import { join } from 'node:path'

import { app } from './bunderstack'

const handler = createStartHandler(defaultStreamHandler)

/** `index-5Ov9JVBE.js`, `badge-D0Lok-uk.css`: Vite's content hash in the name. */
const HASHED_ASSET = /^\/assets\/.+-[\w-]{8}\.[a-z0-9]+$/i

export default {
  // Every page and file gets the app's security headers (nosniff, framing by
  // the app itself only, HSTS); `securityHeaders` in the backend changes them.
  // Server renders are timed and their failures reported to the host when it
  // supplies the telemetry variables; without them this is a plain fetch.
  fetch: withSecurityHeaders(
    app,
    withTelemetry(app, async (req: Request) => {
      const url = new URL(req.url)

      // Serve static client assets and files from dist/client
      if (url.pathname.startsWith('/assets/') || url.pathname.includes('.')) {
        const filePath = join(process.cwd(), 'dist/client', url.pathname)
        const file = Bun.file(filePath)
        if (await file.exists()) {
          // A hashed file never changes under its name: a year in the
          // browser instead of a conditional request on every page load.
          return new Response(file, {
            headers: HASHED_ASSET.test(url.pathname)
              ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
              : {},
          })
        }
      }

      return handler(req)
    }),
  ),
}
