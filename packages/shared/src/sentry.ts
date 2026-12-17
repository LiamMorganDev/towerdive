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
      const values = event.exception?.values ?? [{ type: 'Error', stacktrace: undefined }]
      return {
        type: undefined,
        ...(event.event_id && { event_id: event.event_id }),
        ...(event.timestamp && { timestamp: event.timestamp }),
        level: event.level ?? 'error',
        platform: event.platform ?? 'javascript',
        environment,
        ...(release && { release }),
        tags: { service: layer, runtime: service, ...(code && { code }) },
        exception: {
          values: values.map(({ type, stacktrace }) => ({
            type: type && /^[\w.]{1,64}$/.test(type) ? type : 'Error',
            value: code ? `${layer} · ${code}` : `${layer} failure`,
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
