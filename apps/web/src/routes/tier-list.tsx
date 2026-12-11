import {
  createFileRoute,
  type ErrorComponentProps,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import {
  DEFAULT_BRACKET,
  DEFAULT_REGION,
  patchSchema,
  tierBracketSchema,
  tierRegionSchema,
  tierRoleFilterSchema,
  type YouChampion,
} from '@towerdive/shared'
import { meParam, type TierListFilters, TierListPage, type TierListSort, useMe } from '@towerdive/ui'
import { useEffect, useState } from 'react'
import { getTierList } from '../server/tiers.ts'

const SORTS: TierListSort[] = ['tier', 'win', 'games', 'pick', 'ban', 'you']
/** Each param falls back to its default when missing or invalid; the URL holds all of the page's state. */
const parse = (s: Record<string, unknown>): TierListFilters => {
  const up = (v: unknown) => String(v ?? '').toUpperCase()
  return {
    role: tierRoleFilterSchema.catch('TOP').parse(up(s.role)),
    bracket: tierBracketSchema.catch(DEFAULT_BRACKET).parse(up(s.rank)),
    region: tierRegionSchema.catch(DEFAULT_REGION).parse(up(s.region)),
    patch: patchSchema.safeParse(String(s.patch ?? '')).data,
    sort: SORTS.find((x) => x === s.sort) ?? 'tier',
  }
}
type Search = { role: string; rank: string; region: string; patch?: string | undefined; sort: string }

export const Route = createFileRoute('/tier-list')({
  validateSearch: (s: Record<string, unknown>): Search => {
    const f = parse(s)
    return { role: f.role, rank: f.bracket, region: f.region, patch: f.patch, sort: f.sort }
  },
  // Roles and sort are client-side; only rank / region / patch refetch.
  loaderDeps: ({ search }) => ({ rank: search.rank, region: search.region, patch: search.patch }),
  loader: ({ deps }) => {
    const f = parse(deps)
    return getTierList({ data: { bracket: f.bracket, region: f.region, patch: f.patch } })
  },
  head: () => ({ meta: [{ title: 'Tier list · towerdive' }] }),
  component: TierListRoute,
  errorComponent: TierListError,
})

function useNav() {
  const navigate = useNavigate()
  return {
    onNavigate: (href: string) => navigate({ href }),
    onSearch: (id: { gameName: string; tagLine: string }) =>
      navigate({
        to: '/profile/$platform/$riotId',
        params: { platform: 'euw', riotId: `${id.gameName}-${id.tagLine}` },
      }),
  }
}

function TierListRoute() {
  const data = Route.useLoaderData()
  const filters = parse(Route.useSearch())
  const navigate = useNavigate({ from: Route.fullPath })
  // Only this page's own reloads: leaving it shows the global loading bar, not these skeletons.
  const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/tier-list' })
  const me = useMe()
  const [you, setYou] = useState<YouChampion[] | null>(null)
  const { bracket, region, patch } = filters
  // "You" is per browser: fetched after hydration so server HTML never depends on it.
  useEffect(() => {
    setYou(null)
    const m = meParam(me)
    if (!m) return
    let stop = false
    getTierList({ data: { bracket, region, patch, me: m } }).then(
      (r) => !stop && setYou(r.res.you),
      () => {},
    )
    return () => {
      stop = true
    }
  }, [me, bracket, region, patch])

  const set = (f: Partial<TierListFilters>) => {
    const n = { ...filters, ...f }
    // A new rank/region keeps the patch only if the user picked one; "You" sort needs me.
    navigate({
      search: {
        role: n.role,
        rank: n.bracket,
        region: n.region,
        patch: n.patch,
        sort: n.sort === 'you' && !me ? 'tier' : n.sort,
      },
    })
  }
  return (
    <TierListPage
      state={data ? { status: 'ready', res: data.res, names: data.names } : { status: 'loading' }}
      filters={filters}
      onFilters={set}
      pending={pending}
      me={me}
      you={you}
      {...useNav()}
    />
  )
}

function TierListError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const filters = parse(Route.useSearch())
  const navigate = useNavigate({ from: Route.fullPath })
  return (
    <TierListPage
      state={{
        status: 'error',
        message: `The stats server didn't answer (${error instanceof Error ? error.message : String(error)}). Nothing is lost; try again in a minute.`,
      }}
      filters={filters}
      onFilters={(f) => {
        const n = { ...filters, ...f }
        navigate({ search: { role: n.role, rank: n.bracket, region: n.region, patch: n.patch, sort: n.sort } })
      }}
      me={useMe()}
      you={null}
      onRetry={() => router.invalidate()}
      {...useNav()}
    />
  )
}
