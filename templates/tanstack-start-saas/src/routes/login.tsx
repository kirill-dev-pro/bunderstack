import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { safeRedirectPath } from 'bunderstack/start'
import { EyeIcon, EyeOffIcon } from 'lucide-react'
import * as React from 'react'
import * as v from 'valibot'

import { AuthLayout } from '~/components/auth-layout'
import { FormError } from '~/components/form-error'
import { ManagedSignIn } from '~/components/managed-sign-in'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { signIn } from '~/lib/auth-client'

export const Route = createFileRoute('/login')({
  validateSearch: v.object({
    redirect: v.optional(v.string()),
  }),
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const search = Route.useSearch()
  // Only a path on this site: a link to /login?redirect=https://… must not
  // send a person who just signed in somewhere else.
  const target = safeRedirectPath(search.redirect) ?? '/app'
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [isPending, setIsPending] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsPending(true)

    try {
      const res = await signIn.email({
        email,
        password,
        callbackURL: target,
      })

      if (res.error) {
        setError(res.error.message ?? 'Could not sign in. Try again.')
        setIsPending(false)
      } else {
        await navigate({ href: target })
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not sign in. Try again.',
      )
      setIsPending(false)
    }
  }

  return (
    <AuthLayout
      title="Sign in"
      footer={
        <>
          New here?{' '}
          <Link
            to="/register"
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ManagedSignIn callbackURL={target} />

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FormError message={error} />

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
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="pe-10"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isPending}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="text-muted-foreground hover:text-foreground absolute end-1 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? (
                  <EyeOffIcon className="size-4" />
                ) : (
                  <EyeIcon className="size-4" />
                )}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isPending}
            className="mt-2 w-full"
          >
            {isPending ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  )
}
