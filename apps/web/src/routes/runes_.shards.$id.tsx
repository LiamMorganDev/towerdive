import { createFileRoute, notFound, useRouter } from '@tanstack/react-router'
import { parseEntityId } from '@towerdive/client'
import { EntityMessagePage, ShardPage } from '@towerdive/ui'
import { getShardPage } from '../server/stats.ts'
import { useEntityNav } from './-entity-nav.ts'

export const Route = createFileRoute('/runes_/shards/$id')({
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    if (!id) throw notFound()
    const page = await getShardPage({ data: { id } })
    if (!page) throw notFound()
    return page
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.name} · towerdive` : 'Shard · towerdive' }],
  }),
  component: ShardRoute,
  notFoundComponent: () => <EntityMessagePage current="runes" kind="shard" state="not-found" {...useEntityNav()} />,
  errorComponent: ShardError,
})

function ShardRoute() {
  return <ShardPage data={Route.useLoaderData()} {...useEntityNav()} />
}

function ShardError() {
  const router = useRouter()
  return (
    <EntityMessagePage
      current="runes"
      kind="shard"
      state="error"
      onRetry={() => router.invalidate()}
      {...useEntityNav()}
    />
  )
}
