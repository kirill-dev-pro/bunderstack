import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import * as React from 'react'

import { EmptyState } from '~/components/empty-state'
import { FormError } from '~/components/form-error'
import { PageHeader } from '~/components/page-header'
import { countTasks, ProjectRows } from '~/components/project-list'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  PROJECT_STATUS,
  PROJECT_STATUS_ORDER,
  type ProjectStatus,
} from '~/lib/project-status'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/app/projects/')({
  validateSearch: (search: Record<string, unknown>): { new?: true } =>
    search.new === true || search.new === 'true' ? { new: true } : {},
  component: ProjectsPage,
})

type Filter = 'all' | ProjectStatus

function ProjectsPage() {
  const { api } = Route.useRouteContext()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [filter, setFilter] = React.useState<Filter>('all')

  const projects = useQuery(
    api.projects.list.queryOptions({ input: { limit: 100 } }),
  )
  const tasks = useQuery(api.tasks.list.queryOptions({ input: { limit: 500 } }))

  const all = projects.data?.items ?? []
  const shown =
    filter === 'all' ? all : all.filter((project) => project.status === filter)
  const creating = search.new === true

  return (
    <>
      <PageHeader
        title="Projects"
        description="Each project follows one client engagement from brief to handoff."
        actions={
          creating ? null : (
            <Button onClick={() => void navigate({ search: { new: true } })}>
              <Plus />
              New project
            </Button>
          )
        }
      />

      {creating ? (
        <NewProjectForm
          onClose={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      {projects.isPending ? (
        <div
          aria-busy
          className="border-border bg-card h-48 animate-pulse rounded-xl border"
        />
      ) : all.length === 0 ? (
        creating ? null : (
          <EmptyState
            title="No projects yet"
            description="Create one for each client engagement. Its tasks, files and status live together."
            action={
              <Button
                size="sm"
                onClick={() => void navigate({ search: { new: true } })}
              >
                Create a project
              </Button>
            }
          />
        )
      ) : (
        <section className="space-y-3">
          <div
            role="tablist"
            aria-label="Filter by status"
            className="flex gap-1 overflow-x-auto"
          >
            {(['all', ...PROJECT_STATUS_ORDER] as Filter[]).map((value) => {
              const count =
                value === 'all'
                  ? all.length
                  : all.filter((project) => project.status === value).length
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(
                    'text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors',
                    filter === value &&
                      'bg-card text-foreground font-medium shadow-xs',
                  )}
                >
                  {value === 'all' ? 'All' : PROJECT_STATUS[value].label}
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title={`Nothing in “${filter === 'all' ? 'All' : PROJECT_STATUS[filter].label}”`}
              description="Projects move here when their status changes."
            />
          ) : (
            <ProjectRows
              projects={shown}
              counts={countTasks(tasks.data?.items)}
            />
          )}
        </section>
      )}
    </>
  )
}

function NewProjectForm({ onClose }: { onClose: () => void }) {
  const { api } = Route.useRouteContext()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = React.useState('')
  const [clientName, setClientName] = React.useState('')
  const [dueAt, setDueAt] = React.useState('')

  const create = useMutation(
    api.createProject.mutationOptions({
      onSuccess: async (project) => {
        await queryClient.invalidateQueries({ queryKey: api.projects.key() })
        await navigate({
          to: '/app/projects/$projectId',
          params: { projectId: project.id },
        })
      },
    }),
  )

  return (
    <Card className="p-5">
      <form
        className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_160px]"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate({
            name: name.trim(),
            clientName: clientName.trim(),
            // A date input gives the local calendar day; noon keeps it on that
            // day in every time zone.
            dueAt: dueAt ? new Date(`${dueAt}T12:00:00`) : undefined,
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="project-name">Project name</Label>
          <Input
            id="project-name"
            placeholder="Website refresh"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            autoFocus
            disabled={create.isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="client-name">Client</Label>
          <Input
            id="client-name"
            placeholder="Optional"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            maxLength={120}
            disabled={create.isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="due-at">Due date</Label>
          <Input
            id="due-at"
            type="date"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            disabled={create.isPending}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create project'}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
        {create.error ? (
          <div className="sm:col-span-3">
            <FormError message={create.error.message} />
          </div>
        ) : null}
      </form>
    </Card>
  )
}
