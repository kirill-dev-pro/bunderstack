/**
 * A request to a remote libSQL database (Turso, sqld) that never gets an
 * answer is not abandoned by Bun for minutes, and whatever sent it waits all
 * that time: a page load, a job past its `maxRuntime`, a write holding the
 * database's write lock in a transaction. On 2026-12-25 a five-minute cron job
 * of one app sat four and a half minutes on such a request, long after its
 * one-minute limit had passed. An answer normally comes in milliseconds, and
 * the heaviest statements of the apps on Bunderhost take a second or two, so
 * a request still unanswered after twenty seconds is given up.
 */

type Fetch = (request: Request) => Promise<Response>

export const DEFAULT_REQUEST_TIMEOUT_MS = 20_000

/**
 * The database did not answer in time. Whether the statement ran is unknown,
 * as after a dropped connection: a write may have landed. `code` is the one
 * a socket timeout has, so code that recognises a lost connection recognises
 * this too.
 */
export class DatabaseTimeoutError extends Error {
  override readonly name = 'TimeoutError'
  readonly code = 'ETIMEDOUT'
  readonly timeoutMs: number

  constructor(timeoutMs: number) {
    super(`[bunderstack] the database did not answer within ${timeoutMs} ms`)
    this.timeoutMs = timeoutMs
  }
}

/** Throws unless `timeoutMs` is a usable number of milliseconds. */
export function checkRequestTimeout(timeoutMs: number): void {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(
      `[bunderstack] requestTimeoutMs must be a positive number of milliseconds or false, got ${timeoutMs}`,
    )
  }
}

/**
 * Gives up a request to the database that has not been answered, its whole
 * body included, within `timeoutMs`: the request fails with a
 * {@link DatabaseTimeoutError}, and so does reading a body that stops
 * arriving. While `unlimited()` is true requests go out without the limit.
 */
export function withRequestTimeout(
  inner: Fetch,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  unlimited: () => boolean = () => false,
): Fetch {
  checkRequestTimeout(timeoutMs)
  return async (request) => {
    if (unlimited()) return inner(request)
    const controller = new AbortController()
    // The body is read after this function returns, so the timer outlives
    // it. It holds only the controller and never keeps the process alive.
    const timer = setTimeout(
      () => controller.abort(new DatabaseTimeoutError(timeoutMs)),
      timeoutMs,
    )
    timer.unref?.()
    try {
      return await inner(
        new Request(request, {
          signal: AbortSignal.any([request.signal, controller.signal]),
        }),
      )
    } catch (error) {
      clearTimeout(timer)
      throw error
    }
  }
}
