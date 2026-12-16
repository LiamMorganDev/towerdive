import * as Sentry from '@sentry/browser'
import { sentryOptions } from '@towerdive/shared/sentry'

if (typeof document !== 'undefined') {
  const dsn = document.querySelector<HTMLMetaElement>('meta[name=sentry-dsn]')?.content
  if (dsn)
    Sentry.init({
      ...sentryOptions(
        'web',
        dsn,
        import.meta.env.MODE,
        document.querySelector<HTMLMetaElement>('meta[name=sentry-release]')?.content,
      ),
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
