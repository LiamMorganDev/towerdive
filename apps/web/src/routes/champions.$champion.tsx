import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
import { type Role, roleSchema, type YouMatchup } from '@towerdive/shared'
import { ChampionPage, MatchupsPanel, meParam, useMe } from '@towerdive/ui'
import { useEffect, useState } from 'react'
import { getChampionPage } from '../server/champion.ts'
import { getMatchups } from '../server/tiers.ts'

export const Route = createFileRoute('/champions/$champion')({
  // ?role=TOP picks the role; ?build=<id> picks a build variant.
  validateSearch: (search: Record<string, unknown>): { role?: Role | undefined; build?: string | undefined } => {
    const r = roleSchema.safeParse(String(search.role ?? '').toUpperCase())
    const build = typeof search.build === 'string' && search.build.trim() ? search.build.trim() : undefined
    return { role: r.success ? r.data : undefined, build }
  },
  loaderDeps: ({ search }) => ({ role: search.role }),
  loader: async ({ params, deps }) => {
    const page = await getChampionPage({ data: { champion: params.champion } })
    if (!page) throw notFound()
    const role = deps.role ?? [...page.builds].sort((a, b) => b.games - a.games)[0]?.role ?? 'TOP'
    // Matchups are extra: the build page still renders when the stats api is down.
    const matchups = await getMatchups({ data: { championKey: page.data.champion.key, role } }).catch(() => null)
    return { ...page, role, matchups }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.data.champion.name} builds · towerdive` : 'towerdive' }],
  }),
  component: ChampionRoute,
})

function ChampionRoute() {
  const { data, builds, role, matchups, patches, patchStarts } = Route.useLoaderData()
  const { build } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const me = useMe()
  const [you, setYou] = useState<YouMatchup[] | null>(null)
  const key = data.champion.key
  // "You" pills are per browser: fetched after hydration so server HTML never depends on them.
  useEffect(() => {
    setYou(null)
    const m = meParam(me)
    if (!m) return
    let stop = false
    getMatchups({ data: { championKey: key, role, me: m } }).then(
      (r) => !stop && setYou(r.res.you),
      () => {},
    )
    return () => {
      stop = true
    }
  }, [me, key, role])
  return (
    <ChampionPage
      data={data}
      builds={builds}
      patches={patches}
      patchStarts={patchStarts}
      role={role}
      initialBuild={build}
      onRole={(r) => navigate({ search: { role: r }, replace: true })}
      onNavigate={(href) => navigate({ href })}
      matchups={
        matchups && (
          <MatchupsPanel
            champion={{ id: data.champion.id, name: data.champion.name }}
            role={role}
            rows={matchups.res.rows}
            you={you}
            names={matchups.names}
            onNavigate={(href) => navigate({ href })}
          />
        )
      }
    />
  )
}
