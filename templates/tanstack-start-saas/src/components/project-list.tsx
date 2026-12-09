import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import * as React from 'react'

import type { Project, Task } from '~/api'

import { describeDue } from '~/lib/format'
import { cn } from '~/lib/utils'

import { ProjectStatusBadge } from './project-status'

/** Done and total tasks per project, from one list of the caller's tasks. */
export function countTasks(tasks: Task[] | undefined) {
  const counts = new Map<string, { done: number; total: number }>()
  for (const task of tasks ?? []) {
    const entry = counts.get(task.projectId) ?? { done: 0, total: 0 }
    entry.total += 1
    if (task.status === 'done') entry.done += 1
    counts.set(task.projectId, entry)
  }
  return counts
}

/** Soonest due first; projects without a due date go last. */
export function byDueDate(projects: Project[]) {
  const time = (p: Project) =>
    p.dueAt ? new Date(p.dueAt).getTime() : Number.POSITIVE_INFINITY
  return [...projects].sort((a, b) => time(a) - time(b))
}

export function ProjectRows({
  projects,
  counts,
}: {
  projects: Project[]
  counts: Map<string, { done: number; total: number }>
}) {
  return (
    <ul className="divide-border border-border bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
      {projects.map((project) => {
        const due = describeDue(project.dueAt)
        const tally = counts.get(project.id) ?? { done: 0, total: 0 }
        return (
          <li key={project.id}>
            <Link
              to="/app/projects/$projectId"
              params={{ projectId: project.id }}
              className="group hover:bg-secondary/60 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 transition-colors sm:grid-cols-[minmax(0,1fr)_120px_140px_110px_16px] sm:px-5"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {project.name}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {project.clientName || 'No client yet'}
                </span>
              </span>
              <span className="justify-self-end sm:justify-self-start">
                <ProjectStatusBadge status={project.status} />
              </span>
              <span
                className={cn(
                  'text-xs',
                  due.overdue
                    ? 'text-tone-red-foreground font-medium'
                    : 'text-muted-foreground',
                )}
              >
                {due.text}
              </span>
              <TaskProgress {...tally} />
              <ChevronRight
                aria-hidden
                className="text-muted-foreground/60 hidden size-4 transition-transform group-hover:translate-x-0.5 sm:block"
              />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function TaskProgress({ done, total }: { done: number; total: number }) {
  if (total === 0) {
    return (
      <span className="text-muted-foreground justify-self-end text-xs sm:justify-self-start">
        No tasks
      </span>
    )
  }
  return (
    <span className="flex items-center gap-2 justify-self-end sm:justify-self-start">
      <span
        aria-hidden
        className="bg-secondary h-1.5 w-12 overflow-hidden rounded-full"
      >
        <span
          className="bg-primary block h-full rounded-full"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {done}/{total}
        <span className="sr-only"> tasks done</span>
      </span>
    </span>
  )
}
