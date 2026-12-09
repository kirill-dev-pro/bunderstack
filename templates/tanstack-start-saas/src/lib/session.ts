import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getSessionUser, type SessionUser } from 'bunderstack/start'

import { app } from '~/bunderstack'

/**
 * Isomorphic server function to fetch the current authenticated user session.
 */
export const fetchUser = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SessionUser | null> => {
    const request = getRequest()
    if (!request) return null
    return await getSessionUser(app, request)
  },
)

const fetchAppName = createServerFn({ method: 'GET' }).handler(
  () => app.env.PUBLIC_APP_NAME,
)

let appName: string | undefined

/**
 * The product's name, from `PUBLIC_APP_NAME`. It is read at runtime, so the
 * host's environment variables rename the app without a rebuild. It never
 * changes while the process runs, so it is fetched once.
 */
export async function loadAppName() {
  appName ??= await fetchAppName()
  return appName
}
