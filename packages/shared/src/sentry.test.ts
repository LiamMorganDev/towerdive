import type { ErrorEvent } from '@sentry/core'
import { expect, it } from 'vitest'
import { browserSentryOptions, sentryOptions } from './sentry.ts'

it('keeps stack locations but drops credentials, player data and request context', () => {
  const options = sentryOptions('api', 'https://abc@example.org/1', 'production', 'rev')
  const event = options.beforeSend({
    type: undefined,
    request: { url: '/oauth?code=private' },
    breadcrumbs: [{ message: 'private' }],
    user: { id: 'private' },
    extra: { body: 'private' },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'private',
          stacktrace: {
            frames: [{ filename: 'C:/Users/private/app.ts?key=private', lineno: 42, context_line: 'private' }],
          },
        },
      ],
    },
  })
  expect(JSON.stringify(event)).not.toContain('private')
  expect(event).toMatchObject({
    tags: { service: 'api' },
    exception: { values: [{ type: 'TypeError', stacktrace: { frames: [{ filename: 'app.ts', lineno: 42 }] } }] },
  })
})

it('browser clients drop offline / api-down errors and keep real ones', () => {
  const { beforeSend } = browserSentryOptions('desktop', 'https://abc@example.org/1', 'production')
  const event: ErrorEvent = { type: undefined, exception: { values: [{ type: 'TypeError' }] } }
  expect(beforeSend(event, { originalException: new TypeError('Failed to fetch') })).toBeNull()
  expect(beforeSend(event, { originalException: new Error('profile → 503') })).toBeNull()
  expect(beforeSend(event, { originalException: new TypeError('x is not a function') })).toMatchObject({
    tags: { service: 'desktop' },
  })
})

it('names the failed Tauri command from an ipc:<command> console label, never the error text', () => {
  const { beforeSend } = sentryOptions('desktop', 'https://abc@example.org/1', 'production')
  const labelled = beforeSend({ type: undefined, extra: { arguments: ['ipc:live_poll', 'private'] } })
  expect(JSON.stringify(labelled)).not.toContain('private')
  expect(labelled).toMatchObject({
    tags: { ipc: 'live_poll' },
    fingerprint: ['ipc', 'live_poll'],
    exception: { values: [{ value: 'desktop · ipc live_poll' }] },
  })
  const unlabelled = beforeSend({ type: undefined, extra: { arguments: ['private'] } })
  expect(unlabelled.tags).not.toHaveProperty('ipc')
  expect(unlabelled.exception?.values?.[0]?.value).toBe('desktop failure')
})
