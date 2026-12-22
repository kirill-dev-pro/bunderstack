import { QueryClientProvider } from '@tanstack/react-query'
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from '@tanstack/react-router'
import * as React from 'react'

import type { RouterContext } from '~/router'

import { Button } from '~/components/ui/button'
import { fetchUser, loadAppName } from '~/lib/session'
import appCss from '~/styles.css?url'

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => {
    const [user, appName] = await Promise.all([fetchUser(), loadAppName()])
    return { user, appName }
  },
  loader: ({ context }) => ({ appName: context.appName }),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: loaderData?.appName },
      {
        name: 'description',
        content:
          'Client projects from brief to handoff: status, tasks and files in one place.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400..700&family=Geist+Mono:wght@400..600&family=Noto+Serif+Display:ital,wght@1,400..500&display=swap',
      },
    ],
  }),
  notFoundComponent: NotFoundComponent,
  // The error replaces the root component, so it brings its own document.
  errorComponent: (props) => (
    <RootDocument>
      <ErrorComponent {...props} />
    </RootDocument>
  ),
  component: RootComponent,
})

function RootComponent() {
  const { queryClient } = Route.useRouteContext()
  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    </RootDocument>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      {children}
    </main>
  )
}

function NotFoundComponent() {
  return (
    <Centered>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">Page not found</h1>
        <p className="text-muted-foreground max-w-sm">
          The link may be mistyped, or the page has moved.
        </p>
      </div>
      <Button asChild>
        <Link to="/">Go to the home page</Link>
      </Button>
    </Centered>
  )
}

function ErrorComponent({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : ''
  const router = useRouter()
  return (
    <Centered>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">Something went wrong</h1>
        <p className="text-muted-foreground max-w-md">
          Try again. If it keeps happening, the message below helps whoever
          looks into it.
        </p>
      </div>
      {message ? (
        <pre className="bg-secondary text-muted-foreground max-w-xl overflow-x-auto rounded-lg px-4 py-3 text-left font-mono text-xs whitespace-pre-wrap">
          {message}
        </pre>
      ) : null}
      <div className="flex gap-2">
        <Button onClick={() => void router.invalidate()}>Try again</Button>
        <Button variant="secondary" asChild>
          <Link to="/">Go to the home page</Link>
        </Button>
      </div>
    </Centered>
  )
}
