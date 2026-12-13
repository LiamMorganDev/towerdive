import { createFileRoute, type ErrorComponentProps, useNavigate, useRouter } from '@tanstack/react-router'
import { DEFAULT_BRACKET, DEFAULT_REGION } from '@towerdive/shared'
import { type ChampionsFilters, ChampionsPage, parseChampionsFilters } from '@towerdive/ui'
import { getTierList } from '../server/tiers.ts'

// Role and sort are client-side; the data is the tier list's default scope (newest patch).
export const Route = createFileRoute('/champions/')({
  validateSearch: (s: Record<string, unknown>): ChampionsFilters => parseChampionsFilters(s),
  loader: () => getTierList({ data: { bracket: DEFAULT_BRACKET, region: DEFAULT_REGION } }),
  head: () => ({ meta: [{ title: 'Champions · towerdive' }] }),
  component: ChampionsRoute,
  errorComponent: ChampionsError,
})

function useNav() {
  const navigate = useNavigate()
  return { onNavigate: (href: string) => navigate({ href }) }
}

function ChampionsRoute() {
  const data = Route.useLoaderData()
  const filters = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  return (
    <ChampionsPage
      state={{ status: 'ready', res: data.res, names: data.names }}
      filters={filters}
      onFilters={(f) => navigate({ search: { ...filters, ...f }, replace: true })}
      {...useNav()}
    />
  )
}

function ChampionsError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const filters = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  return (
    <ChampionsPage
      state={{
        status: 'error',
        message: `The stats server didn't answer (${error instanceof Error ? error.message : String(error)}). Nothing is lost; try again in a minute.`,
      }}
      filters={filters}
      onFilters={(f) => navigate({ search: { ...filters, ...f }, replace: true })}
      onRetry={() => router.invalidate()}
      {...useNav()}
    />
  )
}
