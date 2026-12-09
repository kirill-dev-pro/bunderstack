import { Link, useNavigate, useRouteContext } from '@tanstack/react-router'
import {
  FolderKanban,
  FolderOpen,
  Gauge,
  LayoutGrid,
  LogOut,
  Users,
  type LucideIcon,
} from 'lucide-react'
import * as React from 'react'

import { signOut } from '~/lib/auth-client'
import { initials } from '~/lib/format'
import { cn } from '~/lib/utils'

import { Button } from './ui/button'

export interface AppShellProps {
  children: React.ReactNode
  user: {
    name?: string
    email?: string
    role?: string | null
  }
}

type NavItem = {
  to: '/app' | '/app/projects' | '/admin' | '/admin/users' | '/admin/projects'
  label: string
  icon: LucideIcon
  exact?: boolean
}

const WORKSPACE: NavItem[] = [
  { to: '/app', label: 'Overview', icon: LayoutGrid, exact: true },
  { to: '/app/projects', label: 'Projects', icon: FolderKanban },
]

const ADMIN: NavItem[] = [
  { to: '/admin', label: 'Platform', icon: Gauge, exact: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/projects', label: 'All projects', icon: FolderOpen },
]

/**
 * The signed-in frame for both the workspace (`/app`) and the admin area
 * (`/admin`). Admin links appear only for people whose role is `admin`; the
 * server checks the role again on every admin call.
 */
export function AppShell({ children, user }: AppShellProps) {
  const navigate = useNavigate()
  const { appName } = useRouteContext({ from: '__root__' })
  const isAdmin = user.role === 'admin'

  const handleSignOut = async () => {
    await signOut()
    await navigate({ to: '/login' })
  }

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_1fr]">
      <aside className="border-border bg-background/90 sticky top-0 z-20 flex flex-col gap-3 border-b px-4 py-3 backdrop-blur md:h-screen md:gap-6 md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="flex items-center justify-between gap-2 md:px-2">
          <Link
            to="/app"
            className="flex min-w-0 items-center gap-2 text-[15px] font-semibold"
          >
            <span
              aria-hidden
              className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-bold"
            >
              {appName.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate">{appName}</span>
          </Link>
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-label="Sign out"
            onClick={() => void handleSignOut()}
          >
            <LogOut />
          </Button>
        </div>

        <nav className="-mx-1 flex gap-1 overflow-x-auto md:mx-0 md:flex-1 md:flex-col md:overflow-visible">
          <NavList items={WORKSPACE} />
          {isAdmin ? (
            <>
              <p className="text-muted-foreground hidden px-2 pt-5 pb-1 text-xs md:block">
                Admin
              </p>
              <span aria-hidden className="bg-border mx-1 w-px md:hidden" />
              <NavList items={ADMIN} />
            </>
          ) : null}
        </nav>

        <div className="hidden items-center gap-2.5 rounded-lg px-2 py-2 md:flex">
          <span
            aria-hidden
            className="bg-secondary text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
          >
            {initials(user.name, user.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {user.name || user.email}
            </p>
            {user.name ? (
              <p className="text-muted-foreground truncate text-xs">
                {user.email}
              </p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => void handleSignOut()}
          >
            <LogOut />
          </Button>
        </div>
      </aside>

      <main className="min-w-0 px-4 py-6 sm:px-6 md:px-10 md:py-10">
        <div className="mx-auto max-w-5xl space-y-8">{children}</div>
      </main>
    </div>
  )
}

function NavList({ items }: { items: NavItem[] }) {
  return items.map(({ to, label, icon: Icon, exact }) => (
    <Link
      key={to}
      to={to}
      activeOptions={{ exact }}
      className={cn(
        'text-muted-foreground hover:bg-secondary hover:text-foreground flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors',
        'data-[status=active]:bg-card data-[status=active]:text-foreground data-[status=active]:font-medium data-[status=active]:shadow-xs',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {label}
    </Link>
  ))
}
