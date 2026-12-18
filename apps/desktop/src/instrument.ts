import * as Sentry from '@sentry/browser'
import { browserSentryOptions } from '@towerdive/shared/sentry'

if (typeof document !== 'undefined') {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  if (dsn)
    Sentry.init({
      ...browserSentryOptions('desktop', dsn, import.meta.env.MODE, import.meta.env.VITE_SENTRY_RELEASE),
      integrations: [
        Sentry.globalHandlersIntegration(),
        Sentry.captureConsoleIntegration({ levels: ['error'] }),
        Sentry.dedupeIntegration(),
      ],
    })
}

export function reportError(error: unknown) {
  if (typeof document !== 'undefined' && Sentry.isInitialized()) Sentry.captureException(error)
}

/** Logs a failed Tauri command; console-capture sends only the `ipc:<command>` label (sentry.ts drops the error text). */
export const logIpc = (command: string) => (error: unknown) => console.error(`ipc:${command}`, error)
