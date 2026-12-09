import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import * as React from 'react'

import { Cell, DataTable } from '~/components/data-table'
import { EmptyState } from '~/components/empty-state'
import { PageHeader } from '~/components/page-header'
import { ProjectStatusBadge } from '~/components/project-status'
import { Button } from '~/components/ui/button'
import { formatDate } from '~/lib/format'

export const Route = createFileRoute('/admin/')({
  component: AdminOverviewPage,
})

function AdminOverviewPage() {
  const { api } = Route.useRouteContext()
  const overview = useQuery(api.adminOverview.queryOptions({ input: {} }))
  const data = overview.data

  const stats = [
    { label: 'Accounts', value: data?.users, to: '/admin/users' as const },
    {
      label: 'Projects',
      value: data?.projects,
      to: '/admin/projects' as const,
    },
    { label: 'Open tasks', value: data?.openTasks },
  ]

  return (
    <>
      <PageHeader
        title="Platform"
        description="Every account and project in the app. Only admins see this."
      />

      <dl className="grid gap-3 sm:grid-cols-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="border-border bg-card rounded-xl border px-5 py-4 shadow-xs"
          >
            <dt className="text-muted-foreground text-sm">{stat.label}</dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
              {stat.value ?? (
                <span className="text-muted-foreground/50">–</span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Newest projects</h2>
          <Button variant="link" size="sm" asChild>
            <Link to="/admin/projects">All projects</Link>
          </Button>
        </div>
        {overview.isPending ? (
          <div
            aria-busy
            className="border-border bg-card h-40 animate-pulse rounded-xl border"
          />
        ) : !data || data.recent.length === 0 ? (
          <EmptyState
            title="No projects yet"
            description="Projects appear here as soon as anyone creates one."
          />
        ) : (
          <DataTable
            columns={[
              { label: 'Project' },
              { label: 'Status' },
              { label: 'Created', className: 'text-right' },
            ]}
          >
            {data.recent.map((project) => (
              <tr key={project.id}>
                <Cell>
                  <p className="font-medium">{project.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {project.clientName || 'No client'}
                  </p>
                </Cell>
                <Cell>
                  <ProjectStatusBadge status={project.status} />
                </Cell>
                <Cell className="text-muted-foreground text-right">
                  {formatDate(project.createdAt)}
                </Cell>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </>
  )
}
