import { expect, test } from 'bun:test'

import { createBunderhostMailAdapter } from './bunderhost'

const message = {
  from: 'Shop <orders@shop.example>',
  to: 'ana@customer.example',
  subject: 'Order',
  text: 'Hi',
  replyTo: 'help@shop.example',
  tags: [{ name: 'bunderstack_message_id', value: 'message_1' }],
}

function adapter(answers: (Response | Error)[]) {
  const requests: { url: string; init: RequestInit }[] = []
  const send = createBunderhostMailAdapter(
    { url: 'https://mail.host.example/', apiKey: 'bhm_key' },
    (async (url: string, init: RequestInit) => {
      requests.push({ url, init })
      const answer = answers[requests.length - 1]!
      if (answer instanceof Error) throw answer
      return answer
    }) as never,
    0,
  )
  return { send, requests }
}

const accepted = () =>
  Response.json({ id: 'mail_1', messageId: 'x@shop.example' }, { status: 202 })

test('a message goes to the service with the project key', async () => {
  const { send, requests } = adapter([accepted()])
  expect(await send.send(message)).toEqual({
    id: 'mail_1',
    messageId: 'x@shop.example',
  })
  expect(requests[0]!.url).toBe('https://mail.host.example/v1/messages')
  const headers = requests[0]!.init.headers as Record<string, string>
  expect(headers.Authorization).toBe('Bearer bhm_key')
  expect(JSON.parse(requests[0]!.init.body as string)).toEqual({
    ...message,
    to: ['ana@customer.example'],
  })
})

test('a service that is unwell is tried again under the same key', async () => {
  const { send, requests } = adapter([
    new Error('socket closed'),
    new Response('bad gateway', { status: 502 }),
    accepted(),
  ])
  expect((await send.send(message)).id).toBe('mail_1')
  const keys = requests.map(
    ({ init }) => (init.headers as Record<string, string>)['Idempotency-Key'],
  )
  expect(keys).toHaveLength(3)
  expect(new Set(keys).size).toBe(1)
})

test('a refusal is final and keeps the reason of the service', async () => {
  const { send, requests } = adapter([
    Response.json(
      {
        error: {
          code: 'sender_not_allowed',
          message: 'other.example is not a mail domain of this project',
        },
      },
      { status: 403 },
    ),
  ])
  await expect(send.send(message)).rejects.toThrow(
    'Bunderhost mail (sender_not_allowed): other.example is not a mail domain of this project',
  )
  expect(requests).toHaveLength(1)
})

test('a service that stays down fails the message', async () => {
  const { send, requests } = adapter(
    [1, 2, 3].map(() => new Response('<html>', { status: 503 })),
  )
  await expect(send.send(message)).rejects.toThrow(
    'Bunderhost mail answered 503',
  )
  expect(requests).toHaveLength(3)
})
