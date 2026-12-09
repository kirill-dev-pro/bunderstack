import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ChevronRight, ImagePlus, Mail, Trash2, Upload } from 'lucide-react'
import * as React from 'react'

import type { Attachment, Task } from '~/api'

import { CopyButton } from '~/components/copy-button'
import { EmptyState } from '~/components/empty-state'
import { FormError } from '~/components/form-error'
import {
  ProjectStatusBadge,
  ProjectStatusSteps,
} from '~/components/project-status'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '~/components/ui/card'
import { Checkbox } from '~/components/ui/checkbox'
import { Input } from '~/components/ui/input'
import { describeDue, formatSize } from '~/lib/format'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/app/projects/$projectId')({
  component: ProjectPage,
})

function ProjectPage() {
  const { projectId } = Route.useParams()
  const { api } = Route.useRouteContext()
  const queryClient = useQueryClient()
  const [notice, setNotice] = React.useState<string | null>(null)
  const [noticeError, setNoticeError] = React.useState<string | null>(null)

  const project = useQuery(
    api.projects.get.queryOptions({ input: { id: projectId } }),
  )
  const refreshProject = () =>
    queryClient.invalidateQueries({ queryKey: api.projects.key() })

  const updateStatus = useMutation(
    api.projects.update.mutationOptions({ onSettled: refreshProject }),
  )
  const setCover = useMutation({
    mutationFn: async (file: File) => {
      const { fileId } = await api.files.public.upload(file)
      return api.setProjectCover.call({ projectId, fileId })
    },
    onMutate: () => setNoticeError(null),
    onError: (err) => setNoticeError(err.message),
    onSettled: refreshProject,
  })
  const digest = useMutation(
    api.requestDigest.mutationOptions({
      onMutate: () => {
        setNotice(null)
        setNoticeError(null)
      },
      onSuccess: () =>
        setNotice('Digest queued. It arrives in your inbox in a moment.'),
      onError: (err) => setNoticeError(err.message),
    }),
  )

  if (project.isPending) {
    return (
      <div
        aria-busy
        className="border-border bg-card h-64 animate-pulse rounded-xl border"
      />
    )
  }

  if (!project.data) {
    return (
      <EmptyState
        title="This project is not available"
        description="It may have been deleted, or it belongs to another account."
        action={
          <Button size="sm" asChild>
            <Link to="/app/projects">All projects</Link>
          </Button>
        }
      />
    )
  }

  const { name, clientName, status, dueAt, coverUrl } = project.data
  const due = describeDue(dueAt)

  return (
    <>
      <nav aria-label="Breadcrumb">
        <ol className="text-muted-foreground flex items-center gap-1 text-sm">
          <li>
            <Link to="/app/projects" className="hover:text-foreground">
              Projects
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="text-foreground truncate">
            {name}
          </li>
        </ol>
      </nav>

      {coverUrl ? (
        // The public bucket resizes on the fly: ask for the size shown.
        <img
          src={`${coverUrl}?w=1600&format=webp`}
          alt=""
          className="-mt-2 h-44 w-full rounded-xl object-cover"
        />
      ) : null}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
            <ProjectStatusBadge status={status} />
          </div>
          <p className="text-muted-foreground text-sm">
            {clientName || 'No client yet'}
            <span aria-hidden> · </span>
            <span
              className={cn(
                due.overdue && 'text-tone-red-foreground font-medium',
              )}
            >
              {due.text}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="secondary"
            asChild
            className={cn(
              setCover.isPending && 'pointer-events-none opacity-60',
            )}
          >
            <label>
              <ImagePlus />
              {setCover.isPending
                ? 'Uploading…'
                : coverUrl
                  ? 'Change cover'
                  : 'Add cover'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                className="sr-only"
                disabled={setCover.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) setCover.mutate(file)
                  e.target.value = ''
                }}
              />
            </label>
          </Button>
          <Button
            variant="secondary"
            disabled={digest.isPending}
            onClick={() => digest.mutate({ projectId })}
          >
            <Mail />
            Email me a digest
          </Button>
        </div>
      </header>

      {notice ? (
        <p role="status" className="text-muted-foreground text-sm">
          {notice}
        </p>
      ) : null}
      <FormError message={noticeError} />

      <section aria-labelledby="status-heading" className="space-y-3">
        <h2 id="status-heading" className="text-sm font-medium">
          Status
        </h2>
        <ProjectStatusSteps
          status={updateStatus.variables?.status ?? status}
          pending={updateStatus.isPending}
          onChange={(next) =>
            updateStatus.mutate({ id: projectId, status: next })
          }
        />
        <FormError message={updateStatus.error?.message} />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <TasksCard projectId={projectId} />
        <div className="space-y-6">
          <FilesCard projectId={projectId} />
          <ElsewhereCard projectId={projectId} />
        </div>
      </div>
    </>
  )
}

function TasksCard({ projectId }: { projectId: string }) {
  const { api } = Route.useRouteContext()
  const queryClient = useQueryClient()
  const [title, setTitle] = React.useState('')

  const tasks = useQuery(
    api.tasks.list.queryOptions({
      input: { limit: 500, filters: { projectId } },
    }),
  )
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: api.tasks.key() })
  const add = useMutation(
    api.addTask.mutationOptions({
      onSuccess: () => setTitle(''),
      onSettled: refresh,
    }),
  )
  const complete = useMutation(
    api.completeTask.mutationOptions({ onSettled: refresh }),
  )
  const reopen = useMutation(
    api.reopenTask.mutationOptions({ onSettled: refresh }),
  )

  const all = tasks.data?.items ?? []
  const open = all.filter((task) => task.status !== 'done')
  const done = all.filter((task) => task.status === 'done')
  const busy = complete.isPending || reopen.isPending

  const toggle = (task: Task) =>
    task.status === 'done'
      ? reopen.mutate({ taskId: task.id })
      : complete.mutate({ taskId: task.id })

  return (
    <Card>
      <CardHeader className="flex-row items-baseline justify-between">
        <CardTitle>Tasks</CardTitle>
        {all.length > 0 ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {done.length} of {all.length} done
          </span>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (title.trim()) add.mutate({ projectId, title: title.trim() })
          }}
        >
          <Input
            aria-label="New task"
            placeholder="Add a task"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            disabled={add.isPending}
          />
          <Button type="submit" disabled={add.isPending || !title.trim()}>
            Add
          </Button>
        </form>
        <FormError message={add.error?.message} />

        {tasks.isPending ? (
          <div
            aria-busy
            className="bg-secondary h-24 animate-pulse rounded-lg"
          />
        ) : all.length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">
            No tasks yet. Add one above, or send one in by email.
          </p>
        ) : (
          <div className="space-y-4">
            {open.length > 0 ? (
              <TaskList tasks={open} busy={busy} onToggle={toggle} />
            ) : (
              <p className="text-muted-foreground text-sm">
                Every task is done.
              </p>
            )}
            {done.length > 0 ? (
              <div className="space-y-1">
                <h3 className="text-muted-foreground text-xs font-medium">
                  Done
                </h3>
                <TaskList tasks={done} busy={busy} onToggle={toggle} />
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function TaskList({
  tasks,
  busy,
  onToggle,
}: {
  tasks: Task[]
  busy: boolean
  onToggle: (task: Task) => void
}) {
  return (
    <ul className="-mx-2">
      {tasks.map((task) => {
        const done = task.status === 'done'
        return (
          <li key={task.id}>
            <label className="hover:bg-secondary/60 flex cursor-pointer items-start gap-3 rounded-md px-2 py-2">
              <Checkbox
                className="mt-0.5"
                checked={done}
                disabled={busy}
                onChange={() => onToggle(task)}
              />
              <span
                className={cn(
                  'flex-1 text-sm',
                  done && 'text-muted-foreground line-through',
                )}
              >
                {task.title}
              </span>
              {task.status === 'doing' ? (
                <Badge tone="blue">In progress</Badge>
              ) : null}
            </label>
          </li>
        )
      })}
    </ul>
  )
}

function FilesCard({ projectId }: { projectId: string }) {
  const { api } = Route.useRouteContext()
  const queryClient = useQueryClient()
  const attachments = useQuery(
    api.attachments.list.queryOptions({
      input: { limit: 100, filters: { projectId } },
    }),
  )
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: api.attachments.key() })

  // Two steps: the browser uploads to the private bucket, then the server
  // checks the file is the caller's and links it to the project.
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const { fileId } = await api.files['project-files'].upload(file)
      return api.attachFile.call({ projectId, fileId })
    },
    onSettled: refresh,
  })
  const remove = useMutation(
    api.removeAttachment.mutationOptions({ onSettled: refresh }),
  )

  const files = attachments.data?.items ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Files</CardTitle>
        <CardDescription>Only you can open them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {files.length > 0 ? (
          <ul className="-mx-2">
            {files.map((file) => (
              <FileRow
                key={file.id}
                file={file}
                removing={remove.isPending}
                onRemove={() => remove.mutate({ attachmentId: file.id })}
              />
            ))}
          </ul>
        ) : attachments.isPending ? null : (
          <p className="text-muted-foreground text-sm">No files yet.</p>
        )}
        <FormError message={upload.error?.message ?? remove.error?.message} />
        <Button
          variant="secondary"
          size="sm"
          asChild
          className={cn(
            'w-full',
            upload.isPending && 'pointer-events-none opacity-60',
          )}
        >
          <label>
            <Upload />
            {upload.isPending
              ? `Uploading ${upload.variables?.name ?? ''}…`
              : 'Upload a file'}
            <input
              type="file"
              className="sr-only"
              disabled={upload.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) upload.mutate(file)
                e.target.value = ''
              }}
            />
          </label>
        </Button>
      </CardContent>
    </Card>
  )
}

function FileRow({
  file,
  removing,
  onRemove,
}: {
  file: Attachment
  removing: boolean
  onRemove: () => void
}) {
  const { api } = Route.useRouteContext()
  const bucket = api.files['project-files']
  return (
    <li className="group hover:bg-secondary/60 flex items-center gap-3 rounded-md px-2 py-1.5">
      {file.contentType.startsWith('image/') ? (
        <img
          src={bucket.url(file.fileId, { w: 80, format: 'webp' })}
          alt=""
          className="size-9 shrink-0 rounded-md object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="bg-secondary text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold uppercase"
        >
          {file.filename.split('.').pop()?.slice(0, 4)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <a
          href={bucket.url(file.fileId)}
          className="block truncate text-sm font-medium hover:underline"
        >
          {file.filename}
        </a>
        <span className="text-muted-foreground text-xs">
          {formatSize(file.size)}
        </span>
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${file.filename}`}
        title="Remove"
        disabled={removing}
        onClick={onRemove}
        className="text-muted-foreground hover:text-destructive opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
      >
        <Trash2 />
      </Button>
    </li>
  )
}

function ElsewhereCard({ projectId }: { projectId: string }) {
  const { api } = Route.useRouteContext()
  const inbox = useQuery(
    api.projectInbox.queryOptions({ input: { projectId } }),
  )
  const address = inbox.data?.address

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add tasks from elsewhere</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <div className="space-y-1.5">
          <p className="font-medium">By email</p>
          {address ? (
            <>
              <p className="text-muted-foreground">
                Write from your account’s address. The subject becomes the task.
              </p>
              <CopyField value={address} label="Copy email address" />
            </>
          ) : (
            <p className="text-muted-foreground">
              {inbox.isPending
                ? 'Checking…'
                : 'Not set up for this app yet: it needs a domain that receives mail.'}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <p className="font-medium">From other tools</p>
          <p className="text-muted-foreground">
            The tasks webhook adds a task to this project by its ID.
          </p>
          <CopyField value={projectId} label="Copy project ID" />
        </div>
      </CardContent>
    </Card>
  )
}

function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-secondary flex items-center gap-1 rounded-md py-1 ps-2.5 pe-1">
      <code className="min-w-0 flex-1 truncate font-mono text-xs">{value}</code>
      <CopyButton value={value} label={label} />
    </div>
  )
}
