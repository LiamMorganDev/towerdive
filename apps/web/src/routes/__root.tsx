import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { connectUrl, signInUrl } from '@towerdive/client'
import { type AuthProvider, authProviderSchema, platformBySlug, type SearchIndexEntry } from '@towerdive/shared'
import {
  type AccountBackend,
  AccountProvider,
  bannerHash,
  bannerHeadScript,
  cookieThemeBackend,
  DEFAULT_THEME,
  KitArtSource,
  type LoadLiveStatus,
  MaintenanceScreen,
  markHydrated,
  NavSquadsContext,
  PwaProvider,
  profileAfterSignIn,
  RootErrorScreen,
  type SearchEnv,
  SearchEnvContext,
  SiteConfigProvider,
  setDdragonVersion,
  showToast,
  signedInToast,
  ThemeProvider,
  ToastStack,
  themeGround,
  useAccount,
  useMyAccount,
} from '@towerdive/ui'
import { BOOT_CSS, BOOT_HTML } from '@towerdive/ui/boot'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addFavourite,
  deleteAccount,
  disconnectProvider,
  getAccountState,
  getFavouritePresence,
  getMergePreview,
  getMyChampSelect,
  getPublicApiUrl,
  getSettings,
  mergeAccounts,
  patchSettings,
  removeFavourite,
  saveCustomisation,
  setFavouriteOrder,
  setLinkVisibility,
  setPrimaryLink,
  signOut,
  unlinkAccount,
  type WebAccountState,
} from '../server/account.ts'
import { getCsChampions } from '../server/champ-select.ts'
import { getLiveArt, getLiveStatus } from '../server/profile.ts'
import { getSiteConfig } from '../server/site-config.ts'
import { getMySquads } from '../server/squads.ts'
import { getChampionSkins, getDdVersion, getMeSuggestion, getSearchIndex, searchProfiles } from '../server/stats.ts'
import { getThemeCookie } from '../server/theme.ts'
import styles from '../styles.css?url'

/** Spell/rune art for match history and scoreboards, fetched on first use (components/spells-runes.tsx). */
const loadKitArt = () => getLiveArt()
export const Route = createRootRoute({
  head: ({ loaderData }) => ({
    meta: [
      ...(loaderData?.site.sentryDsn
        ? [
            { name: 'sentry-dsn', content: loaderData.site.sentryDsn },
            { name: 'sentry-release', content: loaderData.site.commit ?? '' },
          ]
        : []),
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      // PoC: private/unlisted while scraper adapters are active (docs/DEPLOY.md).
      { name: 'robots', content: 'noindex, nofollow' },
      { title: 'towerdive' },
      {
        name: 'description',
        content:
          'towerdive, the League of Legends companion app: fast, ad-free stats, champion builds, tier lists, and live-game scouting.',
      },
      // The theme's ground colour; theme.tsx updates it on a switch.
      { name: 'theme-color', content: loaderData?.themeColor ?? '#100f1c' },
      // PWA installability & iOS standalone status bar.
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
      { name: 'apple-mobile-web-app-title', content: 'towerdive' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'mask-icon', href: '/safari-pinned-tab.svg', color: '#cba6f7' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
    // Umami (analytics) only when the server has both values.
    scripts: [
      ...(loaderData?.site.umami
        ? [{ src: loaderData.site.umami.src, defer: true, 'data-website-id': loaderData.site.umami.id }]
        : []),
      // A dismissed announcement stays hidden from the first paint.
      ...(loaderData?.site.config?.banner.on
        ? [{ children: bannerHeadScript(bannerHash(loaderData.site.config.banner.text)) }]
        : []),
    ],
  }),
  // Art URLs must use the live Data Dragon patch or new champions/items 404; a failed lookup keeps the pin.
  loader: async () => {
    const [dd, theme, account, publicApiUrl, site] = await Promise.all([
      getDdVersion().catch(() => undefined),
      getThemeCookie(),
      getAccountState().catch((): WebAccountState => ({ status: 'out', down: true })),
      getPublicApiUrl(),
      getSiteConfig(),
    ])
    const navSquads = account.status === 'in' ? await getMySquads().catch(() => null) : null
    return { dd, theme, themeColor: themeGround(theme), account, publicApiUrl, site, navSquads }
  },
  staleTime: Number.POSITIVE_INFINITY,
  component: RootDocument,
  errorComponent: RootError,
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

/** Sign-in leaves for the api (full page) and comes back to the same page; the flags it adds only drive a toast. */
function returnPath() {
  const u = new URL(window.location.href)
  u.searchParams.delete('signedIn')
  u.searchParams.delete('authError')
  return u.pathname + u.search
}

/** Module-level so the navbar's web live check keeps a stable reference across renders. */
const loadLiveStatus: LoadLiveStatus = ({ platform, riotId }) => {
  const slug = Object.entries(platformBySlug).find(([, p]) => p === platform)?.[0] ?? 'euw'
  return getLiveStatus({ data: { platform: slug, riotId: `${riotId.gameName}-${riotId.tagLine}` } }).catch(() => null)
}

function useAccountBackend(state: WebAccountState, publicApiUrl: string): AccountBackend {
  return useMemo(
    () => ({
      surface: 'web',
      initial: state.status === 'in' ? state : { status: 'out', down: state.down, providers: state.providers },
      signIn: (provider) => window.location.assign(signInUrl(publicApiUrl, provider, 'web', returnPath())),
      signOut: () => signOut(),
      addFavourite: (data) => addFavourite({ data }),
      removeFavourite: (data) => removeFavourite({ data }),
      setFavouriteOrder: (data) => setFavouriteOrder({ data }),
      favouritePresence: () => getFavouritePresence(),
      setPrimary: (puuid) => setPrimaryLink({ data: { puuid } }),
      unlink: (puuid) => unlinkAccount({ data: { puuid } }),
      deleteAccount: () => deleteAccount(),
      getSettings: () => getSettings(),
      patchSettings: (data) => patchSettings({ data }),
      connect: (provider) => window.location.assign(connectUrl(publicApiUrl, provider)),
      disconnect: (provider) => disconnectProvider({ data: { provider } }),
      setLinkVisibility: (puuid, v) => setLinkVisibility({ data: { puuid, v } }),
      saveCustomisation: (puuid, patch) => saveCustomisation({ data: { puuid, patch } }),
      mergePreview: (token) => getMergePreview({ data: { token } }),
      merge: (token) => mergeAccounts({ data: { token } }),
      championSkins: (id) => getChampionSkins({ data: { id } }),
      liveStatus: loadLiveStatus,
      myChampSelect: () => getMyChampSelect(),
      csChampions: () => getCsChampions(),
    }),
    [state, publicApiUrl],
  )
}

/**
 * Toasts for the OAuth round trip (?signedIn=<provider> / ?authError=1) and an expired session; then drops the flag.
 * A sign-in that started on Home (it returns to `/`) goes on to My profile when towerdive knows who you are.
 */
function AuthToasts({ expired }: { expired: boolean }) {
  const { account, openSignIn } = useAccount()
  const me = useMyAccount()
  const navigate = useNavigate()
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per page load
  useEffect(() => {
    const u = new URL(window.location.href)
    const signedIn = u.searchParams.get('signedIn')
    const failed = u.searchParams.has('authError')
    const paused = u.searchParams.get('authError') === 'signins_paused'
    if (signedIn && account) {
      const p = authProviderSchema.safeParse(signedIn)
      signedInToast(account, p.success ? (p.data as AuthProvider) : undefined)
    } else if (paused) {
      showToast({ id: 'auth', tone: 'error', title: 'Sign-ins are paused', meta: 'Try again later' })
    } else if (failed) {
      showToast({
        id: 'auth',
        tone: 'error',
        title: "Sign-in didn't finish",
        meta: 'Nothing was changed',
        actions: [{ label: 'Try again', onClick: () => openSignIn() }],
      })
    } else if (expired) {
      showToast({ id: 'auth', title: 'Signed out', meta: 'Sign in again to see your favourites' })
    }
    const profile = signedIn && account ? profileAfterSignIn({ fromHome: u.pathname === '/', me }) : null
    if (profile) navigate({ href: profile, replace: true })
    else if (signedIn || failed) {
      u.searchParams.delete('signedIn')
      u.searchParams.delete('authError')
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash)
    }
  }, [])
  return null
}

function RootDocument() {
  const env = useSearchEnv()
  const { dd, theme, themeColor, account, publicApiUrl, site, navSquads: initialNavSquads } = Route.useLoaderData()
  const [navSquads, setNavSquads] = useState(initialNavSquads)
  useEffect(() => {
    setNavSquads(initialNavSquads)
  }, [initialNavSquads])
  const refreshNavSquads = useCallback(() => {
    void getMySquads().then(setNavSquads, () => {})
  }, [])
  const navSquadsValue = useMemo(
    () => ({ squads: navSquads, refresh: refreshNavSquads }),
    [navSquads, refreshNavSquads],
  )
  const backend = useAccountBackend(account, publicApiUrl)
  const router = useRouter()
  const navigate = useNavigate()
  const config = site.config
  // Maintenance hides the site from everyone but admins (the api and worker keep running).
  const down = !!config?.maintenance.on && !(account.status === 'in' && account.account.isAdmin)
  setDdragonVersion(dd)
  // Children's effects run first, so the first page keeps its server-rendered figures; later pages count up.
  useEffect(markHydrated, [])
  return (
    <html lang="en" data-theme={theme}>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static boot-screen CSS (components/boot.ts) */}
        <style dangerouslySetInnerHTML={{ __html: BOOT_CSS }} />
        <HeadContent />
      </head>
      <body>
        {/* Boot screen: covers the page only while the stylesheet is late (styles.css hides it). */}
        <div
          id="td-boot"
          style={{ background: themeColor }}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static boot-screen markup (components/boot.ts)
          dangerouslySetInnerHTML={{ __html: BOOT_HTML }}
        />
        <RouteProgress />
        <ThemeProvider initial={theme} backend={cookieThemeBackend}>
          <PwaProvider>
            <AccountProvider backend={backend}>
              <SiteConfigProvider config={config}>
                <SearchEnvContext value={env}>
                  <NavSquadsContext value={navSquadsValue}>
                    <KitArtSource value={loadKitArt}>
                      {down && config ? (
                        <MaintenanceScreen
                          message={config.maintenance.message}
                          onRetry={() => router.invalidate()}
                          onNavigate={(href) => navigate({ href })}
                        />
                      ) : (
                        <Outlet />
                      )}
                    </KitArtSource>
                  </NavSquadsContext>
                </SearchEnvContext>
              </SiteConfigProvider>
              <AuthToasts expired={account.status === 'out' && !!account.expired} />
              <ToastStack />
            </AccountProvider>
          </PwaProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}

/** The root itself failed, so RootDocument (and its providers) never rendered: a whole document around the standalone screen. */
function RootError({ error }: { error: unknown }) {
  return (
    <html lang="en" data-theme={DEFAULT_THEME}>
      <head>
        <HeadContent />
      </head>
      <body>
        <RootErrorScreen error={error} env={{ surface: 'web', dev: import.meta.env.DEV }} />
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
