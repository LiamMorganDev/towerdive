import { createFileRoute } from '@tanstack/react-router'
import type { SearchIndexEntry } from '@towerdive/shared'
import { HomePage } from '@towerdive/ui'
import { getSearchIndex } from '../server/stats.ts'

const SPLASH = 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash'

export const Route = createFileRoute('/')({
  // The splash champion is picked here, once per visit, so the server HTML and hydration show the same one.
  // Data Dragon down: no index and a plain ground; the search then loads the index on first focus.
  // One index fetch (and one splash pick) per page load: client navs back to `/` reuse it instead of refetching ~50KB.
  staleTime: Number.POSITIVE_INFINITY,
  loader: async () => {
    const index: SearchIndexEntry[] = await getSearchIndex().catch(() => [])
    const champions = index.filter((e) => e.type === 'champion')
    return { index, splash: champions[Math.floor(Math.random() * champions.length)]?.id ?? null }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: 'towerdive' }],
    // Preload the splash: it is the page's largest image.
    links: [
      { rel: 'preconnect', href: 'https://ddragon.leagueoflegends.com' },
      ...(loaderData?.splash
        ? [
            {
              rel: 'preload',
              as: 'image',
              href: `${SPLASH}/${loaderData.splash}_0.jpg`,
              fetchPriority: 'high',
            } as const,
          ]
        : []),
    ],
  }),
  component: Home,
})

function Home() {
  const { index, splash } = Route.useLoaderData()
  return <HomePage index={index} splash={splash} />
}
