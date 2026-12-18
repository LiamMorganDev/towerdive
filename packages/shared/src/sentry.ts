import type { ErrorEvent } from '@sentry/core'

// Allowlist only. Driver exceptions contain SQL/parameters, OAuth URLs contain codes,
// and even a breadcrumb or a source line can contain account data.
export function sentryOptions(service: string, dsn: string, environment: string, release?: string) {
  return {
    dsn,
    environment,
    ...(release && { release }),
    defaultIntegrations: false as const,
    sendDefaultPii: false,
    sendClientReports: false,
    beforeSend(event: ErrorEvent, hint?: { originalException?: unknown }): ErrorEvent {
      const original = hint?.originalException
      const code =
        original instanceof Error &&
        'code' in original &&
        typeof original.code === 'string' &&
        /^[A-Z0-9_]{5,24}$/.test(original.code)
          ? original.code
          : undefined
      const layer = event.tags?.service === 'database' ? 'database' : service
      // Console-capture keeps console.error args in extra.arguments; only a fixed `ipc:<command>` label is safe to send.
      const first = (event.extra?.arguments as unknown[] | undefined)?.[0]
      const ipc = typeof first === 'string' ? /^ipc:([a-z_]{1,40})$/.exec(first)?.[1] : undefined
      const values = event.exception?.values ?? [{ type: 'Error', stacktrace: undefined }]
      return {
        type: undefined,
        ...(event.event_id && { event_id: event.event_id }),
        ...(event.timestamp && { timestamp: event.timestamp }),
        level: event.level ?? 'error',
        platform: event.platform ?? 'javascript',
        environment,
        ...(release && { release }),
        tags: { service: layer, runtime: service, ...(code && { code }), ...(ipc && { ipc }) },
        ...(ipc && { fingerprint: ['ipc', ipc] }),
        exception: {
          values: values.map(({ type, stacktrace }) => ({
            type: type && /^[\w.]{1,64}$/.test(type) ? type : 'Error',
            value: code ? `${layer} · ${code}` : ipc ? `${layer} · ipc ${ipc}` : `${layer} failure`,
            stacktrace: {
              frames:
                stacktrace?.frames?.map((frame) => ({
                  filename: frame.filename?.split(/[?#]/)[0]?.split(/[\\/]/).pop() || 'unknown',
                  function: frame.function || '?',
                  ...(frame.lineno && { lineno: frame.lineno }),
                  ...(frame.colno && { colno: frame.colno }),
                  ...(frame.in_app !== undefined && { in_app: frame.in_app }),
                })) ?? [],
            },
          })),
        },
      }
    },
  }
}

const NETWORK = /failed to fetch|networkerror|load failed|fetch failed/i
const DOWN = /(?:^|\D)50[234](?:\D|$)|econnrefused|connection refused/i

/** Offline = no connection, a fetch that never reached a server, or the api answering 502/503/504. Else a real error. */
export function classifyError(
  error: unknown,
  // No DOM lib here: Node's `navigator` has no `onLine`, so the server always counts as online.
  online = (globalThis.navigator as { onLine?: boolean } | undefined)?.onLine !== false,
): 'offline' | 'error' {
  if (!online) return 'offline'
  if (error == null) return 'error'
  const status = (error as { status?: unknown }).status
  if (status === 502 || status === 503 || status === 504) return 'offline'
  // By message, not `instanceof TypeError`: web SSR hands the client a plain Error with the same message.
  const msg = error instanceof Error ? error.message : ''
  return NETWORK.test(msg) || DOWN.test(msg) ? 'offline' : 'error'
}

/** Web + desktop: an offline/api-down error is no bug (the error screen already retries), so it isn't sent. */
export function browserSentryOptions(service: string, dsn: string, environment: string, release?: string) {
  const options = sentryOptions(service, dsn, environment, release)
  return {
    ...options,
    beforeSend: (event: ErrorEvent, hint?: { originalException?: unknown }): ErrorEvent | null =>
      classifyError(hint?.originalException) === 'offline' ? null : options.beforeSend(event, hint),
  }
}
