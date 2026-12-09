import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import * as React from 'react'

import { AuthLayout } from '~/components/auth-layout'
import { FormError } from '~/components/form-error'
import { ManagedSignIn } from '~/components/managed-sign-in'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { signUp } from '~/lib/auth-client'

export const Route = createFileRoute('/register')({
  component: RegisterPage,
})

/** Better Auth's default minimum; change both if you change the config. */
const MIN_PASSWORD_LENGTH = 8

function RegisterPage() {
  const navigate = useNavigate()
  const { api } = Route.useRouteContext()
  const [news, setNews] = React.useState(false)
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [isPending, setIsPending] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsPending(true)

    try {
      const res = await signUp.email({
        name,
        email,
        password,
        callbackURL: '/app',
      })

      if (res.error) {
        setError(res.error.message ?? 'Could not create the account.')
        setIsPending(false)
      } else {
        // The account exists either way; a failed subscription is not worth
        // blocking the first visit to the workspace.
        if (news) await api.subscribeToNews.call({}).catch(() => {})
        await navigate({ to: '/app' })
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not create the account.',
      )
      setIsPending(false)
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      description="Your projects stay private to your account."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ManagedSignIn callbackURL="/app" />

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FormError message={error} />

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              type="text"
              name="name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              aria-describedby="password-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isPending}
            />
            <p id="password-hint" className="text-muted-foreground text-xs">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox
              id="news"
              className="mt-0.5"
              checked={news}
              onChange={(e) => setNews(e.target.checked)}
              disabled={isPending}
            />
            <Label
              htmlFor="news"
              className="text-muted-foreground text-sm leading-snug font-normal"
            >
              Email me product news. Every email has a one-click unsubscribe.
            </Label>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isPending}
            className="mt-2 w-full"
          >
            {isPending ? 'Creating account…' : 'Create account'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  )
}
