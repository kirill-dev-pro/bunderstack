import type { EmailMessage } from '../email'
import type { MessageTag } from './ses'

/**
 * Bunderhost's own mail service. The host gives the address and the project's
 * key; what delivers the mail behind that address is its decision, so nothing
 * here changes when it does.
 */
export type BunderhostMailConfig = { url: string; apiKey: string }

const ATTEMPTS = 3
const RETRY_DELAY_MS = 400
const TIMEOUT_MS = 10_000

const list = (value: string | string[] | undefined) =>
  value === undefined ? undefined : Array.isArray(value) ? value : [value]

/** What the service says went wrong, as a sentence for the journal. */
function failure(status: number, body: string): string {
  try {
    const { error } = JSON.parse(body) as {
      error?: { code?: string; message?: string }
    }
    if (error?.message) {
      return `Bunderhost mail (${error.code ?? status}): ${error.message}`
    }
  } catch {
    // Not ours: a proxy answered. The status says more than its page.
  }
  return `Bunderhost mail answered ${status}`
}

/**
 * Sends through the service. A message keeps one key over its attempts, so a
 * lost answer never sends it twice.
 */
export function createBunderhostMailAdapter(
  config: BunderhostMailConfig,
  fetchFn: typeof fetch,
  delayMs = RETRY_DELAY_MS,
) {
  const endpoint = `${config.url.replace(/\/+$/, '')}/v1/messages`
  return {
    async send(
      input: EmailMessage & { from: string; tags?: MessageTag[] },
    ): Promise<{ id?: string; messageId?: string }> {
      const request = {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          from: input.from,
          to: list(input.to),
          cc: list(input.cc),
          bcc: list(input.bcc),
          replyTo: input.replyTo,
          subject: input.subject,
          html: input.html,
          text: input.text,
          headers: input.headers,
          tags: input.tags,
        }),
      }
      let problem = 'Bunderhost mail did not answer'
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        if (attempt > 0) {
          await new Promise((resolve) =>
            setTimeout(resolve, delayMs * 2 ** (attempt - 1)),
          )
        }
        let response: Response
        try {
          response = await fetchFn(endpoint, {
            ...request,
            signal: AbortSignal.timeout(TIMEOUT_MS),
          })
        } catch (error) {
          problem = `Bunderhost mail did not answer: ${error instanceof Error ? error.message : String(error)}`
          continue
        }
        if (response.ok) {
          return (await response.json()) as { id?: string; messageId?: string }
        }
        problem = failure(response.status, await response.text())
        // A refusal is final; only the service being unwell is worth a retry.
        if (response.status < 500) break
      }
      throw new Error(problem)
    },
  }
}
