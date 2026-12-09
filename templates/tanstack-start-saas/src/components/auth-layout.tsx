import { Link, useRouteContext } from '@tanstack/react-router'
import * as React from 'react'

/** The frame for sign-in and sign-up: the product's name, a title, the form. */
export function AuthLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string
  description?: string
  children: React.ReactNode
  footer: React.ReactNode
}) {
  const { appName } = useRouteContext({ from: '__root__' })
  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-10 sm:py-16">
      <Link
        to="/"
        className="flex items-center gap-2 text-[15px] font-semibold"
      >
        <span
          aria-hidden
          className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md text-xs font-bold"
        >
          {appName.slice(0, 1).toUpperCase()}
        </span>
        {appName}
      </Link>

      <div className="my-auto w-full max-w-sm py-10">
        <div className="mb-8 space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? (
            <p className="text-muted-foreground text-sm">{description}</p>
          ) : null}
        </div>
        {children}
        <p className="text-muted-foreground mt-8 text-center text-sm">
          {footer}
        </p>
      </div>
    </main>
  )
}
