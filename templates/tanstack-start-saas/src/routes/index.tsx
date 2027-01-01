import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import * as React from 'react'

import { CopyrightYear } from '~/components/copyright-year'
import { ProjectStatusSteps } from '~/components/project-status'
import { Badge } from '~/components/ui/badge'
import { Checkbox } from '~/components/ui/checkbox'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { subscribed?: true } =>
    search.subscribed === '1' || search.subscribed === 1
      ? { subscribed: true }
      : {},
  component: LandingPage,
})

function LandingPage() {
  const { user, appName } = Route.useRouteContext()
  const { subscribed } = Route.useSearch()

  return (
    <>
      <SiteHeader appName={appName} signedIn={Boolean(user)} />
      <main>
        <section className="bg-brand text-brand-foreground pt-28 sm:pt-36">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h1 className="rise max-w-[11ch] text-[clamp(48px,8.4vw,128px)] leading-[0.95] font-semibold tracking-[-0.045em]">
              Client work, from brief to{' '}
              <em className="accent-word">handoff</em>
            </h1>
            <div className="rise mt-8 flex flex-col gap-8 sm:mt-10 md:flex-row md:items-end md:justify-between">
              <p className="text-brand-muted max-w-md text-lg leading-relaxed sm:text-xl">
                One place for each client project: where it stands, what is left
                to do, and the files that go with it.
              </p>
              <PrimaryCta signedIn={Boolean(user)} />
            </div>
          </div>
          {/* The product itself, built from the app's own components. */}
          <div className="rise-late relative z-10 mx-auto -mb-24 max-w-6xl px-4 pt-14 sm:-mb-36 sm:px-6 sm:pt-16">
            <ProductPreview />
          </div>
        </section>

        <section className="pt-44 pb-24 sm:pt-64 sm:pb-32">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 md:grid-cols-3 md:gap-10">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="reveal space-y-3">
                <h2 className="text-2xl leading-tight font-semibold tracking-tight">
                  {feature.title}
                </h2>
                <p className="text-muted-foreground leading-relaxed">
                  {feature.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-brand text-brand-foreground overflow-hidden">
          <div className="mx-auto max-w-6xl px-4 pt-24 sm:px-6 sm:pt-32">
            <h2 className="max-w-[14ch] text-[clamp(40px,6.4vw,96px)] leading-[0.98] font-semibold tracking-[-0.04em]">
              Start with your next <em className="accent-word">client</em>
            </h2>
            <div className="mt-10">
              <PrimaryCta signedIn={Boolean(user)} />
            </div>

            <div className="mt-24 flex flex-col gap-10 sm:mt-32 md:flex-row md:items-end md:justify-between">
              <NewsletterForm subscribed={subscribed === true} />
              <nav
                aria-label="Footer"
                className="text-brand-muted flex gap-6 text-sm"
              >
                {user ? (
                  <Link to="/app" className="hover:text-brand-foreground">
                    Workspace
                  </Link>
                ) : (
                  <>
                    <Link to="/login" className="hover:text-brand-foreground">
                      Sign in
                    </Link>
                    <Link
                      to="/register"
                      className="hover:text-brand-foreground"
                    >
                      Create an account
                    </Link>
                  </>
                )}
              </nav>
            </div>
          </div>
          <footer className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
            <p className="text-brand-muted text-sm">
              © <CopyrightYear /> {appName}
            </p>
            <p
              aria-hidden
              className="mt-6 text-[clamp(96px,24vw,360px)] leading-[0.74] font-semibold tracking-[-0.06em] whitespace-nowrap select-none"
              style={{ marginBottom: '-0.06em' }}
            >
              {appName}
            </p>
          </footer>
        </section>
      </main>
    </>
  )
}

const FEATURES = [
  {
    title: 'One status everyone reads the same way',
    body: 'Brief, in production, client review, ready to send. Move a project along with one click, and the list shows where everything stands.',
  },
  {
    title: 'Tasks arrive on their own',
    body: 'Type them in, email them to the project’s own address, or let another tool add them through a signed webhook.',
  },
  {
    title: 'Files stay private',
    body: 'Attachments sit in private storage that only the project’s owner can open. Ask for a digest and the open tasks come to your inbox.',
  },
]

function SiteHeader({
  appName,
  signedIn,
}: {
  appName: string
  signedIn: boolean
}) {
  const [scrolled, setScrolled] = React.useState(false)

  React.useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return (
    <header
      data-scrolled={scrolled || undefined}
      className={cn(
        'text-brand-foreground fixed inset-x-0 top-0 z-30 transition-[background-color,color,box-shadow] duration-300',
        'data-[scrolled]:bg-background/90 data-[scrolled]:text-foreground data-[scrolled]:shadow-[0_1px_0_var(--border)] data-[scrolled]:backdrop-blur',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="text-lg font-semibold tracking-tight">
          {appName}
        </Link>
        <nav className="flex items-center gap-1 text-sm font-medium sm:gap-2">
          {signedIn ? (
            <HeaderButton to="/app" solid>
              Open workspace
            </HeaderButton>
          ) : (
            <>
              <HeaderButton to="/login">Sign in</HeaderButton>
              <HeaderButton to="/register" solid>
                Create account
              </HeaderButton>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

function HeaderButton({
  to,
  solid,
  children,
}: {
  to: '/app' | '/login' | '/register'
  solid?: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      to={to}
      className={cn(
        'rounded-full px-4 py-2 transition-colors',
        solid
          ? 'bg-brand-foreground text-brand in-data-[scrolled]:bg-primary in-data-[scrolled]:text-primary-foreground'
          : 'hover:bg-brand-foreground/10 in-data-[scrolled]:hover:bg-secondary',
      )}
    >
      {children}
    </Link>
  )
}

function PrimaryCta({ signedIn }: { signedIn: boolean }) {
  return (
    <Link
      to={signedIn ? '/app' : '/register'}
      className="group bg-brand-foreground text-brand ease-out-soft inline-flex h-14 shrink-0 items-center gap-3 self-start rounded-full ps-7 pe-6 text-base font-semibold transition-transform duration-300 hover:scale-[1.02]"
    >
      {signedIn ? 'Open your workspace' : 'Create a workspace'}
      <ArrowRight className="ease-out-soft size-5 transition-transform duration-300 group-hover:translate-x-1" />
    </Link>
  )
}

const PREVIEW_TASKS = [
  { title: 'Collect the brand assets', done: true },
  { title: 'Draft the home page', done: false, doing: true },
  { title: 'Write the case study copy', done: false },
  { title: 'Send the review link to Northwind', done: false },
]

/**
 * A still of the project page, drawn with the same components the app uses,
 * so it changes when the design system does. Nothing in it is interactive.
 */
function ProductPreview() {
  return (
    <div
      aria-hidden
      inert
      className="border-border bg-background text-foreground overflow-hidden rounded-2xl border shadow-[0_40px_120px_-40px_rgb(8_20_80/0.55)]"
    >
      <div className="space-y-6 p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <p className="text-xl font-semibold tracking-tight">
                Website refresh
              </p>
              <Badge tone="blue">In production</Badge>
            </div>
            <p className="text-muted-foreground text-sm">
              Northwind · Due in 14 days
            </p>
          </div>
        </div>
        <ProjectStatusSteps status="production" />
        <div className="border-border bg-card rounded-xl border p-4 sm:p-5">
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-[15px] font-semibold">Tasks</p>
            <p className="text-muted-foreground text-xs">1 of 4 done</p>
          </div>
          <ul>
            {PREVIEW_TASKS.map((task) => (
              <li key={task.title} className="flex items-center gap-3 py-2">
                <Checkbox checked={task.done} readOnly tabIndex={-1} />
                <span
                  className={cn(
                    'flex-1 text-sm',
                    task.done && 'text-muted-foreground line-through',
                  )}
                >
                  {task.title}
                </span>
                {task.doing ? <Badge tone="blue">In progress</Badge> : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

/**
 * A plain HTML form: it works before the page hydrates, and Bunderstack's
 * capture endpoint answers it with a redirect back here. The hidden `website`
 * field is a honeypot that only bots fill in.
 */
function NewsletterForm({ subscribed }: { subscribed: boolean }) {
  if (subscribed) {
    return (
      <p className="text-brand-foreground" role="status">
        Thanks, you are on the list.
      </p>
    )
  }
  return (
    <form
      method="post"
      action="/api/_bunderstack/contacts"
      className="w-full max-w-md space-y-3"
    >
      <label htmlFor="news-email" className="text-brand-muted block text-sm">
        Product news, a few times a year
      </label>
      <div className="flex gap-2">
        <input
          id="news-email"
          type="email"
          name="email"
          required
          placeholder="you@company.com"
          className="bg-brand-foreground/12 text-brand-foreground placeholder:text-brand-foreground/55 focus-visible:bg-brand-foreground/18 focus-visible:outline-brand-foreground h-11 min-w-0 flex-1 rounded-full px-5 text-sm outline-none focus-visible:outline-2"
        />
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
        <input type="hidden" name="redirect" value="/?subscribed=1" />
        <button
          type="submit"
          className="bg-brand-foreground text-brand h-11 shrink-0 cursor-pointer rounded-full px-5 text-sm font-semibold transition-opacity hover:opacity-90"
        >
          Subscribe
        </button>
      </div>
    </form>
  )
}
