import * as React from 'react'

import { cn } from '~/lib/utils'

/** A plain table in a card that scrolls sideways on a narrow screen. */
export function DataTable({
  columns,
  children,
  className,
}: {
  columns: Array<{ label: string; className?: string }>
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'border-border bg-card overflow-x-auto rounded-xl border shadow-xs',
        className,
      )}
    >
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={cn('px-4 py-2.5 font-medium', column.className)}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-border border-border divide-y border-t">
          {children}
        </tbody>
      </table>
    </div>
  )
}

export function Cell({
  className,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-4 py-3 align-middle', className)} {...props} />
}
