import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import * as React from 'react'

import { EmptyState } from '~/components/empty-state'
import { PageHeader } from '~/components/page-header'
import { byDueDate, countTasks, ProjectRows } from '~/components/project-list'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'

export const Route = createFileRoute('/app/')({
  component: Overview,
})

function Overview() {
  const { api } = Route.useRouteContext()
  const queryClient = useQueryClient()
  // Realtime keeps both lists current: a task added by email or webhook
  // appears here without a reload.
  const projects = useQuery(
    api.projects.list.queryOptions({ input: { limit: 100 } }),
  )
  const tasks = useQuery(api.tasks.list.queryOptions({ input: { limit: 500 } }))
  const complete = useMutation(
    api.completeTask.mutationOptions({
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: api.tasks.key() }),
    }),
  )

  const projectList = byDueDate(projects.data?.items ?? [])
  const counts = countTasks(tasks.data?.items)
  const names = new Map(projectList.map((p) => [p.id, p.name]))
  const open = (tasks.data?.items ?? []).filter((t) => t.status !== 'done')

  return (
    <>
      <PageHeader
        title="Overview"
        description="Your projects and the tasks still open on them."
        actions={
          <Button asChild>
            <Link to="/app/projects" search={{ new: true }}>
              <Plus />
              New project
            </Link>
          </Button>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-3">
          <h2 className="text-sm font-medium">Projects by due date</h2>
          {projects.isPending ? (
            <Loading />
          ) : projectList.length === 0 ? (
            <EmptyState
              title="No projects yet"
              description="A project holds one client engagement: its status, tasks and files."
              action={
                <Button size="sm" asChild>
                  <Link to="/app/projects" search={{ new: true }}>
                    Create a project
                  </Link>
                </Button>
              }
            />
          ) : (
            <ProjectRows projects={projectList} counts={counts} />
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-medium">
            Open tasks
            {open.length > 0 ? (
              <span className="text-muted-foreground ml-1.5 tabular-nums">
                {open.length}
              </span>
            ) : null}
          </h2>
          {tasks.isPending ? (
            <Loading />
          ) : open.length === 0 ? (
            <EmptyState
              title="Nothing open"
              description="Tasks you add to a project, or send in by email, show up here."
            />
          ) : (
            <ul className="divide-border border-border bg-card divide-y rounded-xl border shadow-xs">
              {open.slice(0, 12).map((task) => (
                <li key={task.id} className="flex items-start gap-3 px-4 py-3">
                  <Checkbox
                    className="mt-0.5"
                    aria-label={`Mark “${task.title}” done`}
                    checked={false}
                    disabled={complete.isPending}
                    onChange={() => complete.mutate({ taskId: task.id })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm">{task.title}</span>
                    <Link
                      to="/app/projects/$projectId"
                      params={{ projectId: task.projectId }}
                      className="text-muted-foreground hover:text-foreground block truncate text-xs"
                    >
                      {names.get(task.projectId) ?? 'Project'}
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}

function Loading() {
  return (
    <div
      aria-busy
      className="border-border bg-card h-32 animate-pulse rounded-xl border"
    />
  )
}
