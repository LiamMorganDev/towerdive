import { createRouter, type ErrorComponentProps, useRouter } from '@tanstack/react-router'
import { classifyError, type ErrorEnv, ErrorScreen, setEntityNamesLoader } from '@towerdive/ui'
import { reportError } from './instrument.ts'
import { routeTree } from './routeTree.gen.ts'
import { getEntityNames } from './server/stats.ts'

const ERROR_ENV: ErrorEnv = { surface: 'web', dev: import.meta.env.DEV }

/** Full-page error / offline screen (404 when `kind` is set), inside the root document's providers and navbar. */
function RouteError({ error, kind }: Partial<ErrorComponentProps> & { kind?: 'notFound' }) {
  const router = useRouter()
  return (
    <ErrorScreen
      kind={kind ?? classifyError(error)}
      error={error}
      onRetry={() => router.invalidate()}
      onNavigate={(href) => router.navigate({ href })}
      canGoBack={() => router.history.canGoBack()}
      onBack={() => router.history.back()}
      env={ERROR_ENV}
    />
  )
}

export function getRouter() {
  // Match-row item icons name themselves from these (tip + link) once the page is up.
  setEntityNamesLoader(() => getEntityNames())
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultOnCatch: reportError,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: () => <RouteError kind="notFound" />,
  })
}
