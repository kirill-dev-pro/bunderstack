import type { Project } from '~/api'

export type ProjectStatus = Project['status']
export type Tone = 'neutral' | 'blue' | 'amber' | 'green' | 'red'

/**
 * What a person reads for each stored status, in delivery order. The column
 * holds the short value; the interface never shows it raw.
 */
export const PROJECT_STATUS: Record<
  ProjectStatus,
  { label: string; hint: string; tone: Tone }
> = {
  brief: {
    label: 'Brief',
    hint: 'Collecting requirements and assets',
    tone: 'neutral',
  },
  production: {
    label: 'In production',
    hint: 'The work is being made',
    tone: 'blue',
  },
  review: {
    label: 'Client review',
    hint: 'Waiting for the client’s feedback',
    tone: 'amber',
  },
  ready: {
    label: 'Ready to send',
    hint: 'Approved and ready for handoff',
    tone: 'green',
  },
}

export const PROJECT_STATUS_ORDER = Object.keys(
  PROJECT_STATUS,
) as ProjectStatus[]
