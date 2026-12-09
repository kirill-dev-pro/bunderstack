import { createFileRoute, Outlet } from '@tanstack/react-router'

import { AppShell } from '~/components/app-shell'
import { requireAdminAuth } from '~/lib/admin-auth-context'

export const Route = createFileRoute('/admin')({
  beforeLoad: ({ context, location }) =>
    requireAdminAuth({ context, location }),
  component: AdminLayout,
})

function AdminLayout() {
  const { adminAuth } = Route.useRouteContext()
  return (
    <AppShell user={adminAuth.user}>
      <Outlet />
    </AppShell>
  )
}
