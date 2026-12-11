import { createRootRoute, HeadContent, Outlet, Scripts, useNavigate, useRouterState } from '@tanstack/react-router'
import type { SearchIndexEntry } from '@towerdive/shared'
import {
  cookieThemeBackend,
  markHydrated,
  type SearchEnv,
  SearchEnvContext,
  setDdragonVersion,
  ThemeProvider,
  themeGround,
} from '@towerdive/ui'
import { useEffect, useMemo } from 'react'
import { getDdVersion, getMeSuggestion, getSearchIndex, searchProfiles } from '../server/stats.ts'
import { getThemeCookie } from '../server/theme.ts'
import styles from '../styles.css?url'

export const Route = createRootRoute({
  head: ({ loaderData }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      // PoC: private/unlisted while scraper adapters are active (docs/DEPLOY.md).
      { name: 'robots', content: 'noindex, nofollow' },
      { title: 'towerdive' },
      // The theme's ground colour; theme.tsx updates it on a switch.
      { name: 'theme-color', content: loaderData?.themeColor ?? '#11111b' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'mask-icon', href: '/safari-pinned-tab.svg', color: '#cba6f7' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  // Art URLs must use the live Data Dragon patch or new champions/items 404; a failed lookup keeps the pin.
  loader: async () => {
    const [dd, theme] = await Promise.all([getDdVersion().catch(() => undefined), getThemeCookie()])
    return { dd, theme, themeColor: themeGround(theme) }
  },
  staleTime: Number.POSITIVE_INFINITY,
  component: RootDocument,
})

// One fetch of the static search index per page load; a failure is retried on the next try.
let indexLoad: Promise<SearchIndexEntry[]> | null = null
const loadIndex = () =>
  (indexLoad ??= getSearchIndex().catch((e) => {
    indexLoad = null
    throw e
  }))

/** What the universal search needs: in-app routing, the static index and the stored-profile lookup. */
function useSearchEnv(): SearchEnv {
  const navigate = useNavigate()
  return useMemo(
    () => ({
      navigate: (href) => navigate({ href }),
      loadIndex,
      lookup: (platform, q) => searchProfiles({ data: { platform, q } }),
      lookupMe: (platform, gameName, tagLine) => getMeSuggestion({ data: { platform, gameName, tagLine } }),
    }),
    [navigate],
  )
}

function RootDocument() {
  const env = useSearchEnv()
  const { dd, theme } = Route.useLoaderData()
  setDdragonVersion(dd)
  // Children's effects run first, so the first page keeps its server-rendered figures; later pages count up.
  useEffect(markHydrated, [])
  return (
    <html lang="en" data-theme={theme}>
      <head>
        <HeadContent />
      </head>
      <body>
        <RouteProgress />
        <ThemeProvider initial={theme} backend={cookieThemeBackend}>
          <SearchEnvContext value={env}>
            <Outlet />
          </SearchEnvContext>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}

/** Thin accent bar at the top while any route loader runs (page switches, role/filter changes). */
function RouteProgress() {
  const loading = useRouterState({ select: (s) => s.status === 'pending' })
  if (!loading) return null
  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden animate-[fc-appear_200ms_150ms_both]"
    >
      <div className="h-full w-1/3 bg-accent animate-[fc-route-bar_1.1s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none" />
    </div>
  )
}
