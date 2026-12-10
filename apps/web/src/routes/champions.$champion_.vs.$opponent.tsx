import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
import { type Role, roleSchema, type VsResponse } from '@towerdive/shared'
import { meParam, useMe, VsPage } from '@towerdive/ui'
import { useEffect, useState } from 'react'
import { getVs } from '../server/tiers.ts'

// `$champion_` keeps this page out of the champion route's layout (that page has no outlet).
export const Route = createFileRoute('/champions/$champion_/vs/$opponent')({
  validateSearch: (search: Record<string, unknown>): { role?: Role | undefined } => {
    const r = roleSchema.safeParse(String(search.role ?? '').toUpperCase())
    return { role: r.success ? r.data : undefined }
  },
  loaderDeps: ({ search }) => ({ role: search.role }),
  loader: async ({ params, deps }) => {
    const page = await getVs({ data: { champion: params.champion, opponent: params.opponent, role: deps.role } })
    if (!page) throw notFound()
    return page
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.a.name} vs ${loaderData.b.name} · towerdive` : 'towerdive' }],
  }),
  component: VsRoute,
})

function VsRoute() {
  const { vs, a, b } = Route.useLoaderData()
  const params = Route.useParams()
  const navigate = useNavigate({ from: Route.fullPath })
  const me = useMe()
  const [you, setYou] = useState<VsResponse['you']>(null)
  const role = vs.role ?? undefined
  // Own games are per browser: fetched after hydration so server HTML never depends on them.
  useEffect(() => {
    setYou(null)
    const m = meParam(me)
    if (!m) return
    let stop = false
    getVs({ data: { champion: params.champion, opponent: params.opponent, role, me: m } }).then(
      (r) => !stop && setYou(r?.vs.you ?? { games: 0, wins: 0, matches: [] }),
      () => {},
    )
    return () => {
      stop = true
    }
  }, [me, params.champion, params.opponent, role])
  return (
    <VsPage
      a={a}
      b={b}
      vs={vs}
      me={me}
      you={you}
      onRole={(r) => navigate({ search: { role: r }, replace: true })}
      onNavigate={(href) => navigate({ href })}
      onSearch={(id) =>
        navigate({
          to: '/profile/$platform/$riotId',
          params: { platform: 'euw', riotId: `${id.gameName}-${id.tagLine}` },
        })
      }
    />
  )
}
