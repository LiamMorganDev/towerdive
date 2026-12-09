import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
import { type Role, roleSchema } from '@towerdive/shared'
import { ChampionPage } from '@towerdive/ui'
import { getChampionPage } from '../server/champion.ts'

export const Route = createFileRoute('/champions/$champion')({
  // ?role=TOP picks the role; without it the page shows the role with the most games.
  validateSearch: (search: Record<string, unknown>): { role?: Role | undefined } => {
    const r = roleSchema.safeParse(String(search.role ?? '').toUpperCase())
    return { role: r.success ? r.data : undefined }
  },
  loader: async ({ params }) => {
    const page = await getChampionPage({ data: { champion: params.champion } })
    if (!page) throw notFound()
    return page
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.data.champion.name} builds · towerdive` : 'towerdive' }],
  }),
  component: ChampionRoute,
})

function ChampionRoute() {
  const { data, builds } = Route.useLoaderData()
  const { role } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const top = [...builds].sort((a, b) => b.games - a.games)[0]?.role ?? 'TOP'
  return (
    <ChampionPage
      data={data}
      builds={builds}
      role={role ?? top}
      onRole={(r) => navigate({ search: { role: r }, replace: true })}
      onSearch={(id) =>
        navigate({
          to: '/profile/$platform/$riotId',
          params: { platform: 'euw', riotId: `${id.gameName}-${id.tagLine}` },
        })
      }
    />
  )
}
