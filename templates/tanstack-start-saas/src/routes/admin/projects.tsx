import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'

import { Cell, DataTable } from '~/components/data-table'
import { EmptyState } from '~/components/empty-state'
import { FormError } from '~/components/form-error'
import { PageHeader } from '~/components/page-header'
import { ProjectStatusBadge } from '~/components/project-status'
import { describeDue, formatDate } from '~/lib/format'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/admin/projects')({
  component: AdminProjectsPage,
})

function AdminProjectsPage() {
  const { api } = Route.useRouteContext()
  const projects = useQuery(api.adminProjects.queryOptions({ input: {} }))

  return (
    <>
      <PageHeader
        title="All projects"
        description="Projects from every account, newest first."
      />
      <FormError message={projects.error?.message} />
      {projects.isPending ? (
        <div
          aria-busy
          className="border-border bg-card h-48 animate-pulse rounded-xl border"
        />
      ) : !projects.data || projects.data.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Projects appear here as soon as anyone creates one."
        />
      ) : (
        <DataTable
          columns={[
            { label: 'Project' },
            { label: 'Owner' },
            { label: 'Status' },
            { label: 'Due' },
            { label: 'Created', className: 'text-right' },
          ]}
        >
          {projects.data.map((project) => {
            const due = describeDue(project.dueAt)
            return (
              <tr key={project.id}>
                <Cell>
                  <p className="font-medium">{project.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {project.clientName || 'No client'}
                  </p>
                </Cell>
                <Cell>
                  <p>{project.ownerName ?? 'Deleted account'}</p>
                  <p className="text-muted-foreground text-xs">
                    {project.ownerEmail}
                  </p>
                </Cell>
                <Cell>
                  <ProjectStatusBadge status={project.status} />
                </Cell>
                <Cell
                  className={cn(
                    'text-muted-foreground',
                    due.overdue && 'text-tone-red-foreground',
                  )}
                >
                  {due.text}
                </Cell>
                <Cell className="text-muted-foreground text-right">
                  {formatDate(project.createdAt)}
                </Cell>
              </tr>
            )
          })}
        </DataTable>
      )}
    </>
  )
}
