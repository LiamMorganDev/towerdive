import { tracingChannel } from 'node:diagnostics_channel'
import * as Sentry from '@sentry/node'
import { sentryOptions } from './sentry.ts'

export function startSentry(service: 'api' | 'worker' | 'web-server' | 'migration') {
  const dsn = process.env.SENTRY_DSN
  if (!dsn || Sentry.isInitialized()) return
  Sentry.init({
    ...sentryOptions(service, dsn, process.env.NODE_ENV || 'development', process.env.COMMIT_HASH),
    integrations: [
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
      Sentry.captureConsoleIntegration({ levels: ['error'] }),
    ],
  })
  if (service === 'web-server') return
  // postgres.js publishes failures even when a caller recovers. Never attach the query context.
  for (const name of ['query', 'connect', 'transaction']) {
    tracingChannel('postgres:' + name).error.subscribe((context) => {
      if (context && typeof context === 'object' && 'error' in context && context.error instanceof Error)
        Sentry.captureException(context.error, { tags: { service: 'database' } })
    })
  }
}

export { captureException, flush } from '@sentry/node'
