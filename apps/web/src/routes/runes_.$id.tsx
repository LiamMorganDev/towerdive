import { createFileRoute, notFound, redirect, useRouter } from '@tanstack/react-router'
import { parseEntityId } from '@towerdive/client'
import { EntityMessagePage, RunePage } from '@towerdive/ui'
import { getRunePage } from '../server/stats.ts'
import { useEntityNav } from './-entity-nav.ts'

// `runes_` keeps this out of /runes' layout: both are plain pages, not nested.
export const Route = createFileRoute('/runes_/$id')({
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    if (!id) throw notFound()
    const page = await getRunePage({ data: { id } })
    if (!page) throw notFound()
    // "8010" and a stale slug both land on the canonical "8010-conqueror".
    if (params.id !== page.slug) throw redirect({ to: '/runes/$id', params: { id: page.slug }, replace: true })
    return page
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · towerdive` : 'Rune · towerdive' }] }),
  component: RuneRoute,
  notFoundComponent: () => <EntityMessagePage current="runes" kind="rune" state="not-found" {...useEntityNav()} />,
  errorComponent: RuneError,
})

function RuneRoute() {
  return <RunePage data={Route.useLoaderData()} {...useEntityNav()} />
}

function RuneError() {
  const router = useRouter()
  return (
    <EntityMessagePage
      current="runes"
      kind="rune"
      state="error"
      onRetry={() => router.invalidate()}
      {...useEntityNav()}
    />
  )
}
