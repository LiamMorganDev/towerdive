import { createFileRoute, notFound, redirect, useRouter } from '@tanstack/react-router'
import { EntityMessagePage, ItemPage } from '@towerdive/ui'
import { parseEntityId } from '../server/pure.ts'
import { getItemPage } from '../server/stats.ts'
import { useEntityNav } from './-entity-nav.ts'

// `items_` keeps this out of /items' layout: both are plain pages, not nested.
export const Route = createFileRoute('/items_/$id')({
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    if (!id) throw notFound()
    const page = await getItemPage({ data: { id } })
    if (!page) throw notFound()
    // "3031" and a stale slug both land on the canonical "3031-infinity-edge".
    if (params.id !== page.slug) throw redirect({ to: '/items/$id', params: { id: page.slug }, replace: true })
    return page
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · towerdive` : 'Item · towerdive' }] }),
  component: ItemRoute,
  notFoundComponent: () => <EntityMessagePage current="items" kind="item" state="not-found" {...useEntityNav()} />,
  errorComponent: ItemError,
})

function ItemRoute() {
  return <ItemPage data={Route.useLoaderData()} {...useEntityNav()} />
}

function ItemError() {
  const router = useRouter()
  return (
    <EntityMessagePage
      current="items"
      kind="item"
      state="error"
      onRetry={() => router.invalidate()}
      {...useEntityNav()}
    />
  )
}
