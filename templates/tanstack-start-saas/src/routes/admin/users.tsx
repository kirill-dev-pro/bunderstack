import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

import { Cell, DataTable } from '~/components/data-table'
import { FormError } from '~/components/form-error'
import { PageHeader } from '~/components/page-header'
import { Badge } from '~/components/ui/badge'
import { formatDate, initials } from '~/lib/format'

export const Route = createFileRoute('/admin/users')({
  component: AdminUsersPage,
})

function AdminUsersPage() {
  const { api, adminAuth } = Route.useRouteContext()
  const users = useQuery(api.adminUsers.queryOptions({ input: {} }))

  return (
    <>
      <PageHeader
        title="Users"
        description={
          users.data
            ? `${users.data.length} ${users.data.length === 1 ? 'account' : 'accounts'}, newest first.`
            : 'Everyone with an account.'
        }
      />
      <FormError message={users.error?.message} />
      {users.isPending ? (
        <div
          aria-busy
          className="border-border bg-card h-48 animate-pulse rounded-xl border"
        />
      ) : (
        <DataTable
          columns={[
            { label: 'Name' },
            { label: 'Role' },
            { label: 'Email' },
            { label: 'Projects', className: 'text-right' },
            { label: 'Joined', className: 'text-right' },
          ]}
        >
          {(users.data ?? []).map((user) => (
            <tr key={user.id}>
              <Cell>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="bg-secondary text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                  >
                    {initials(user.name, user.email)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {user.name}
                      {user.id === adminAuth.user.id ? (
                        <span className="text-muted-foreground font-normal">
                          {' '}
                          (you)
                        </span>
                      ) : null}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {user.email}
                    </p>
                  </div>
                </div>
              </Cell>
              <Cell>
                {user.role === 'admin' ? (
                  <Badge tone="blue">Admin</Badge>
                ) : (
                  <Badge tone="neutral">Member</Badge>
                )}
              </Cell>
              <Cell>
                {user.emailVerified ? (
                  <span className="text-muted-foreground">Confirmed</span>
                ) : (
                  <Badge tone="amber">Not confirmed</Badge>
                )}
              </Cell>
              <Cell className="text-right tabular-nums">{user.projects}</Cell>
              <Cell className="text-muted-foreground text-right">
                {formatDate(user.createdAt)}
              </Cell>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  )
}
