import { Check } from 'lucide-react'
import * as React from 'react'

import {
  PROJECT_STATUS,
  PROJECT_STATUS_ORDER,
  type ProjectStatus,
} from '~/lib/project-status'
import { cn } from '~/lib/utils'

import { Badge } from './ui/badge'

export function ProjectStatusBadge({
  status,
  className,
}: {
  status: ProjectStatus
  className?: string
}) {
  const { label, tone } = PROJECT_STATUS[status]
  return (
    <Badge tone={tone} className={className}>
      {label}
    </Badge>
  )
}

/**
 * The project's place in delivery, from brief to handoff. With `onChange` each
 * step is a button that moves the project there; without it the steps only
 * show where it is.
 */
export function ProjectStatusSteps({
  status,
  onChange,
  pending,
  className,
}: {
  status: ProjectStatus
  onChange?: (status: ProjectStatus) => void
  pending?: boolean
  className?: string
}) {
  const current = PROJECT_STATUS_ORDER.indexOf(status)
  return (
    <ol
      className={cn('grid grid-cols-2 gap-2 sm:grid-cols-4', className)}
      aria-label="Project status"
    >
      {PROJECT_STATUS_ORDER.map((step, index) => {
        const { label, hint } = PROJECT_STATUS[step]
        const done = index < current
        const active = index === current
        const content = (
          <>
            <span
              aria-hidden
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums',
                done && 'border-primary bg-primary text-primary-foreground',
                active && 'border-primary text-primary',
                !done && !active && 'border-input text-muted-foreground',
              )}
            >
              {done ? <Check className="size-3" strokeWidth={3} /> : index + 1}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                className={cn(
                  'text-sm leading-5 font-medium',
                  !active && !done && 'text-muted-foreground',
                )}
              >
                {label}
              </span>
              <span className="text-muted-foreground text-xs leading-4">
                {hint}
              </span>
            </span>
          </>
        )
        const box = cn(
          'flex h-full w-full items-start gap-2.5 rounded-lg border p-3 text-left',
          active ? 'border-primary/40 bg-accent/60' : 'border-border bg-card',
        )
        return (
          <li key={step} aria-current={active ? 'step' : undefined}>
            {onChange ? (
              <button
                type="button"
                disabled={pending || active}
                onClick={() => onChange(step)}
                className={cn(
                  box,
                  'hover:border-primary/40 cursor-pointer transition-colors disabled:cursor-default',
                  pending && !active && 'opacity-60',
                )}
              >
                {content}
              </button>
            ) : (
              <div className={box}>{content}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
