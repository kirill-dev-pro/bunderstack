import * as React from 'react'

/** A failed action's message, announced to screen readers when it appears. */
export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="bg-tone-red text-tone-red-foreground rounded-lg px-3 py-2.5 text-sm"
    >
      {message}
    </p>
  )
}
