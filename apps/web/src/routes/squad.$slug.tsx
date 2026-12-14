import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import {
  platformBySlug,
  queueFilterSchema,
  SQUAD_MEMBERS_MAX,
  SQUAD_MEMBERS_MIN,
  type SquadFilters,
  type SquadPage as SquadPageData,
  squadSeasonFilterSchema,
} from '@towerdive/shared'
import { ErrorScreen, SquadPage, type SquadPageState, showToast, useNavSquads } from '@towerdive/ui'
import { useEffect, useState } from 'react'
import { getMatchDetail } from '../server/profile.ts'
import {
  deleteSquad,
  getSquadPage,
  getSquadSuggestions,
  leaveSquad,
  refreshSquad,
  updateSquad,
} from '../server/squads.ts'

type SquadSearch = {
  with?: string | undefined
  exact?: 1 | undefined
  min?: number | undefined
  q?: Exclude<SquadFilters['q'], 'ALL'> | undefined
  season?: Exclude<SquadFilters['season'], 'all'> | undefined
}

const POLL_MS = 2500

function parseSearch(search: Record<string, unknown>): SquadSearch {
  const out: SquadSearch = {}
  if (typeof search.with === 'string' && search.with.trim()) {
    out.with = search.with
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(',')
  }
  if (search.exact === '1' || search.exact === 1 || search.exact === true) out.exact = 1
  const minNum = Number(search.min)
  if (Number.isInteger(minNum) && minNum > SQUAD_MEMBERS_MIN && minNum <= SQUAD_MEMBERS_MAX) out.min = minNum
  const qParsed = queueFilterSchema.safeParse(search.q)
  if (qParsed.success && qParsed.data !== 'ALL') out.q = qParsed.data
  const seasonParsed = squadSeasonFilterSchema.safeParse(search.season)
  if (seasonParsed.success && seasonParsed.data !== 'all') out.season = seasonParsed.data
  return out
}

function toFilters(s: SquadSearch): SquadFilters {
  return {
    with: s.with ? s.with.split(',').filter(Boolean) : [],
    exact: s.exact === 1,
    min: s.min,
    q: s.q ?? 'ALL',
    season: s.season ?? 'all',
  }
}

function toSearch(f: SquadFilters): SquadSearch {
  return {
    with: f.with.length > 0 ? f.with.join(',') : undefined,
    exact: f.exact && f.with.length >= 2 ? 1 : undefined,
    min: f.min && f.min > SQUAD_MEMBERS_MIN ? f.min : undefined,
    q: f.q !== 'ALL' ? f.q : undefined,
    season: f.season !== 'all' ? f.season : undefined,
  }
}

const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s]))

export const Route = createFileRoute('/squad/$slug')({
  validateSearch: parseSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps }) => {
    try {
      const data = await getSquadPage({ data: { slug: params.slug, filters: toFilters(deps) } })
      return { ok: true as const, data }
    } catch {
      return { ok: false as const, data: null }
    }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData?.data ? `${loaderData.data.squad.name} · towerdive` : 'Squad · towerdive' }],
  }),
  component: SquadRoute,
})

function SquadRoute() {
  const { slug } = Route.useParams()
  const search = Route.useSearch()
  const loaded = Route.useLoaderData()
  const navigate = useNavigate()
  const routeNavigate = Route.useNavigate()
  const router = useRouter()
  const { refresh: refreshNavSquads } = useNavSquads()

  const filters = toFilters(search)
  const [liveData, setLiveData] = useState<SquadPageData | null>(loaded.data)
  const [refreshing, setRefreshing] = useState(Boolean(loaded.data?.refreshing))

  useEffect(() => {
    setLiveData(loaded.data)
    setRefreshing(Boolean(loaded.data?.refreshing))
  }, [loaded.data])

  // Poll while member refreshes are queued.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-arm poll on filter or data changes
  useEffect(() => {
    if (!refreshing || !liveData) return
    let stop = false
    const t = setTimeout(() => {
      getSquadPage({ data: { slug, filters } }).then(
        (next) => {
          if (stop) return
          if (next) {
            setLiveData(next)
            setRefreshing(next.refreshing)
          } else {
            setRefreshing(false)
          }
        },
        () => {
          if (!stop) setRefreshing(false)
        },
      )
    }, POLL_MS)
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [refreshing, liveData, slug, search.with, search.exact, search.min, search.q, search.season])

  if (loaded.ok && loaded.data === null) {
    return (
      <ErrorScreen
        kind="notFound"
        onRetry={() => void router.invalidate()}
        onNavigate={(href) => navigate({ href })}
        env={{ surface: 'web', dev: import.meta.env.DEV }}
      />
    )
  }

  const state: SquadPageState = !loaded.ok
    ? { status: 'error', message: "Couldn't reach towerdive. Try again in a moment." }
    : liveData
      ? { status: 'ready', data: liveData }
      : { status: 'loading' }

  const handleRefresh = () => {
    setRefreshing(true)
    refreshSquad({ data: { slug } }).then(
      (res) => {
        if (!res.refreshing) {
          setRefreshing(false)
          showToast({ id: 'squad-refresh', title: 'Already up to date', meta: 'Updated in the last 2 minutes' })
        }
      },
      () => {
        setRefreshing(false)
        showToast({ id: 'squad-refresh', tone: 'error', title: "Couldn't queue refresh" })
      },
    )
  }

  return (
    <SquadPage
      state={state}
      filters={filters}
      onFiltersChange={(next) => void routeNavigate({ search: toSearch(next), resetScroll: false })}
      onRefresh={handleRefresh}
      refreshing={refreshing}
      onRetry={() => void router.invalidate()}
      onUpdate={async (id, patch) => {
        const res = await updateSquad({ data: { id, patch } })
        if (res.ok) {
          refreshNavSquads?.()
          if (res.squad.slug !== slug) {
            await navigate({ to: '/squad/$slug', params: { slug: res.squad.slug }, search, replace: true })
          } else {
            await router.invalidate()
          }
        }
        return res
      }}
      onDelete={async (id) => {
        await deleteSquad({ data: { id } })
        refreshNavSquads?.()
        showToast({ id: 'squad-delete', title: 'Squad deleted' })
        await navigate({ to: '/squads' })
      }}
      onLeave={async (id) => {
        await leaveSquad({ data: { id } })
        refreshNavSquads?.()
        showToast({ id: 'squad-leave', title: 'Left squad' })
        await router.invalidate()
      }}
      loadSuggestions={(params) => getSquadSuggestions({ data: params })}
      loadMatchDetail={(platform, riotId, matchId) => {
        const pSlug = slugByPlatform[platform] ?? 'euw'
        return getMatchDetail({ data: { platform: pSlug, riotId: `${riotId.gameName}-${riotId.tagLine}`, matchId } })
      }}
      onNavigate={(href) => navigate({ href })}
    />
  )
}
