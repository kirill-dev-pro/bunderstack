const DAY = 86_400_000

const dateFormat = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
})
const dateWithYearFormat = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** "12 Mar", or "12 Mar 2027" outside the current year. */
export function formatDate(value: Date | string | number) {
  const date = new Date(value)
  return date.getFullYear() === new Date().getFullYear()
    ? dateFormat.format(date)
    : dateWithYearFormat.format(date)
}

/**
 * A due date as a person plans with it: relative while it is close, a date
 * once it is far. `overdue` lets the caller colour it.
 */
export function describeDue(value: Date | string | number | null) {
  if (value === null) return { text: 'No due date', overdue: false }
  const due = startOfDay(new Date(value))
  const days = Math.round((due - startOfDay(new Date())) / DAY)
  if (days < 0) {
    const late = -days
    return {
      text: `Overdue by ${late} ${late === 1 ? 'day' : 'days'}`,
      overdue: true,
    }
  }
  if (days === 0) return { text: 'Due today', overdue: false }
  if (days === 1) return { text: 'Due tomorrow', overdue: false }
  if (days < 14) return { text: `Due in ${days} days`, overdue: false }
  return { text: `Due ${formatDate(value)}`, overdue: false }
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Up to two initials for an avatar: "Demo User" → "DU". */
export function initials(name: string | undefined, email?: string) {
  const source = name?.trim() || email || '?'
  const parts = source.split(/\s+/).filter(Boolean)
  const letters =
    parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : source.slice(0, 2)
  return letters.toUpperCase()
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}
