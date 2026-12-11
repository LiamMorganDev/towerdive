import {
  createFileRoute,
  type ErrorComponentProps,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { RunesPage } from '@towerdive/ui'
import { getRunesPage } from '../server/stats.ts'

export const Route = createFileRoute('/runes')({
  loader: () => getRunesPage(),
  head: () => ({ meta: [{ title: 'Runes · towerdive' }] }),
  component: RunesRoute,
  errorComponent: RunesError,
})

function useNav() {
  const navigate = useNavigate()
  return {
    onNavigate: (href: string) => navigate({ href }),
  }
}

function RunesRoute() {
  const { runes, data } = Route.useLoaderData()
  // Only this page's own reloads: leaving it shows the global loading bar, not these skeletons.
  const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/runes' })
  return <RunesPage state={{ status: 'ready', runes }} data={data} pending={pending} {...useNav()} />
}

function RunesError({ error }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <RunesPage
      state={{
        status: 'error',
        message: `The stats server didn't answer (${error instanceof Error ? error.message : String(error)}). Nothing is lost; try again in a minute.`,
      }}
      data={{ runes: {} }}
      onRetry={() => router.invalidate()}
      {...useNav()}
    />
  )
}
