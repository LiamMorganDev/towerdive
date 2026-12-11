import {
  createFileRoute,
  type ErrorComponentProps,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { ItemsPage } from '@towerdive/ui'
import { getItemsPage } from '../server/stats.ts'

export const Route = createFileRoute('/items')({
  loader: () => getItemsPage(),
  head: () => ({ meta: [{ title: 'Items · towerdive' }] }),
  component: ItemsRoute,
  errorComponent: ItemsError,
})

function useNav() {
  const navigate = useNavigate()
  return {
    onNavigate: (href: string) => navigate({ href }),
  }
}

function ItemsRoute() {
  const { items, slots, data } = Route.useLoaderData()
  // Only this page's own reloads: leaving it shows the global loading bar, not these skeletons.
  const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/items' })
  return <ItemsPage state={{ status: 'ready', items, slots }} data={data} pending={pending} {...useNav()} />
}

function ItemsError({ error }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <ItemsPage
      state={{
        status: 'error',
        message: `The stats server didn't answer (${error instanceof Error ? error.message : String(error)}). Nothing is lost; try again in a minute.`,
      }}
      data={{ version: '', items: {} }}
      onRetry={() => router.invalidate()}
      {...useNav()}
    />
  )
}
