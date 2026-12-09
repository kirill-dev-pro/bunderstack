import * as React from 'react'

import { cn } from '~/lib/utils'

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        'text-foreground text-sm leading-none font-medium select-none',
        className,
      )}
      {...props}
    />
  )
}
