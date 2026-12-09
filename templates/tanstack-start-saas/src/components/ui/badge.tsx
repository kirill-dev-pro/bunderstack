import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '~/lib/utils'

/**
 * A short label for a state. Each tone has one meaning across the app:
 * neutral for not started, blue for in progress, amber for waiting on
 * someone, green for done, red for a problem.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-tone-neutral text-tone-neutral-foreground',
        blue: 'bg-tone-blue text-tone-blue-foreground',
        amber: 'bg-tone-amber text-tone-amber-foreground',
        green: 'bg-tone-green text-tone-green-foreground',
        red: 'bg-tone-red text-tone-red-foreground',
        outline: 'border border-border text-muted-foreground',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
)

export interface BadgeProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}
