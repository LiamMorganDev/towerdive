import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type ErrorComponentProps,
  notFound,
  Outlet,
  redirect,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { isTauri } from '@tauri-apps/api/core'
import { createClient, createSquadsClient, parseEntityId, SquadError } from '@towerdive/client'
import {
  DEFAULT_BRACKET,
  DEFAULT_REGION,
  type MySquads,
  mostPlayedBuild,
  type ProfileResponse,
  type ProfileSquad,
  patchSchema,
  platformBySlug,
  platformSlugSchema,
  type RiotId,
  type Role,
  roleSchema,
  type SearchIndexEntry,
  type SquadPage as SquadPageData,
  tierBracketSchema,
  tierRegionSchema,
  tierRoleFilterSchema,
  type VsResponse,
  type YouChampion,
  type YouMatchup,
} from '@towerdive/shared'
import {
  ChampionIcon,
  ChampionPage,
  ChampionsPage,
  classifyError,
  copyCard,
  type DemoState,
  DesktopNavContext,
  demoLiveStatus,
  demoStates,
  EntityMessagePage,
  type ErrorEnv,
  ErrorScreen,
  GameSummaryPage,
  HomePage,
  HomeTitleOverlay,
  ItemPage,
  ItemsPage,
  isProfileTab,
  type LiveDemoState,
  LiveView,
  type LoadLiveStatus,
  liveDemoStates,
  liveHref,
  lpText,
  MaintenanceScreen,
  MatchupsPanel,
  markHydrated,
  meParam,
  NavSquadsContext,
  ProfilePage,
  type ProfileState,
  type ProfileTab,
  parseChampionsFilters,
  parseSquadSearch,
  queueName,
  RootErrorScreen,
  RunePage,
  RunesPage,
  type SavePng,
  type SearchEnv,
  SearchEnvContext,
  SettingsPage,
  ShardPage,
  SquadPage,
  type SquadPageState,
  SquadsHub,
  type SquadsHubState,
  setDdragonVersion,
  setEntityNamesLoader,
  showToast,
  squadDefaults,
  type TierListFilters,
  TierListPage,
  type TierListSort,
  toSquadFilters,
  toSquadSearch,
  useAccount,
  useDemoProfile,
  useMe,
  useNavSquads,
  useSettingsSections,
  useSiteConfig,
  usesSquadDefaults,
  VsPage,
} from '@towerdive/ui'
import {
  AdminApiProvider,
  SettingsView as AdminSettingsView,
  AdminShell,
  AuditView,
  CrawlerView,
  OverviewView,
  ReleasesView,
  SentryView,
  SquadDetailView,
  type SquadsQuery,
  SquadsView,
  SystemView,
  sectionOf,
  UserDetailView,
  type UsersQuery,
  UsersView,
  VisitorsView,
} from '@towerdive/ui/admin'
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import pkg from '../package.json' with { type: 'json' }
import { adminApi, loadAdminVersions, loadAdminVisitors } from './admin.tsx'
import { getDesktopToken } from './auth.tsx'
import { ChampSelectRoute, useAutoOpenChampSelect } from './champ-select.tsx'
import { useGameSummary, useGameSummaryData } from './game-summary.ts'
import { ImportProvider } from './import.tsx'
import { reportError } from './instrument.ts'
import { openExternal, useRefreshSiteConfig } from './site-config.tsx'
import { useTrayBridge, useTrayOpen } from './tray.tsx'

// The webview calls the api and Data Dragon directly (CORS on the api allows the desktop origins).
const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'
const api = createClient({ apiUrl })
/** Spell/rune art for match history and scoreboards, fetched on first use (main.tsx provides it). */
export const loadKitArt = () => api.getLiveArt()
const squadsApi = createSquadsClient({ apiUrl })

// ─── Shared bits (mirror apps/web/src/routes) ───

const useNav = () => {
  const navigate = useNavigate()
  return { onNavigate: (href: string) => navigate({ href }) }
}
const roleSearch = (search: Record<string, unknown>): { role?: Role | undefined } => {
  const r = roleSchema.safeParse(String(search.role ?? '').toUpperCase())
  return { role: r.success ? r.data : undefined }
}
const ERROR_ENV: ErrorEnv = { surface: 'desktop', version: pkg.version, dev: import.meta.env.DEV }

/** Full-page error / offline screen (404 when `kind` is set), inside the root's providers with the navbar. */
function RouteError({ error, kind }: Partial<ErrorComponentProps> & { kind?: 'notFound' }) {
  const router = useRouter()
  return (
    <ErrorScreen
      kind={kind ?? classifyError(error)}
      error={error}
      onRetry={() => router.invalidate()}
      onNavigate={(href) => router.navigate({ href })}
      canGoBack={() => router.history.canGoBack()}
      onBack={() => router.history.back()}
      env={ERROR_ENV}
    />
  )
}

const apiDown = (error: unknown) =>
  `The stats server didn't answer (${error instanceof Error ? error.message : String(error)}). Nothing is lost; try again in a minute.`

/** Runs `load(me)` when there's a "me" (`useMe`: League client or primary linked account); `null` until it answers. */
function useYou<T>(load: (me: string) => Promise<T>, deps: unknown[]): T | null {
  const me = useMe()
  const [you, setYou] = useState<T | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are the caller's inputs to `load`
  useEffect(() => {
    setYou(null)
    const m = meParam(me)
    if (!m) return
    let stop = false
    load(m).then(
      (r) => !stop && setYou(r),
      () => {},
    )
    return () => {
      stop = true
    }
  }, [me, ...deps])
  return you
}

// ─── Root ───

let indexLoad: Promise<SearchIndexEntry[]> | null = null
const loadIndex = () =>
  (indexLoad ??= api.getSearchIndex().catch((e) => {
    indexLoad = null
    throw e
  }))

const rootRoute = createRootRoute({
  // Art URLs must use the live Data Dragon patch; a failed lookup keeps the pin.
  loader: () => api.getDdVersion().catch(() => undefined),
  staleTime: Number.POSITIVE_INFINITY,
  component: Root,
  // The root failed, so its providers and navbar didn't render: the standalone screen (keep window chrome reachable).
  errorComponent: ({ error }) => (
    <>
      <HomeTitleOverlay minimal />
      <RootErrorScreen error={error} env={ERROR_ENV} />
    </>
  ),
})

function Root() {
  const navigate = useNavigate()
  const env = useMemo<SearchEnv>(
    () => ({
      navigate: (href) => navigate({ href }),
      loadIndex,
      lookup: (platform, q) => api.searchProfiles(platform, q),
      lookupMe: (platform, gameName, tagLine) => api.getMeSuggestion(platform, gameName, tagLine),
    }),
    [navigate],
  )
  const ddVersion = rootRoute.useLoaderData()
  setDdragonVersion(ddVersion)
  useTrayBridge(api, ddVersion)
  useTrayOpen((href) => navigate({ href }))
  useAutoOpenLive()
  useAutoOpenChampSelect()
  useGameSummaryData(api)
  useAutoOpenGameSummary()
  // Same as the web root: the first page shows its figures as-is, later pages count up.
  useEffect(markHydrated, [])
  const loading = useRouterState({ select: (s) => s.status === 'pending' })
  const config = useSiteConfig()
  const { account } = useAccount()
  const refreshConfig = useRefreshSiteConfig()
  const [navSquads, setNavSquads] = useState<MySquads | null>(null)
  const refreshNavSquads = useCallback(() => {
    void getDesktopToken().then((tok) => {
      if (!tok) {
        setNavSquads(null)
        return
      }
      void squadsApi.getMySquads(tok).then(setNavSquads, () => setNavSquads(null))
    })
  }, [])
  useEffect(() => {
    if (!account) {
      setNavSquads(null)
      return
    }
    refreshNavSquads()
  }, [account, refreshNavSquads])
  const navSquadsValue = useMemo(
    () => ({ squads: navSquads, refresh: refreshNavSquads }),
    [navSquads, refreshNavSquads],
  )
  // Maintenance hides the app's pages from everyone but admins (the api and worker keep running).
  const down = !!config?.maintenance.on && !account?.isAdmin
  return (
    <>
      {loading && (
        <div
          role="progressbar"
          aria-label="Loading page"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden animate-[fc-appear_200ms_150ms_both]"
        >
          <div className="h-full w-1/3 bg-accent animate-[fc-route-bar_1.1s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none" />
        </div>
      )}
      <SearchEnvContext value={env}>
        <NavSquadsContext value={navSquadsValue}>
          <ImportProvider api={api}>
            {down && config ? (
              <MaintenanceScreen
                message={config.maintenance.message}
                onRetry={refreshConfig}
                onNavigate={(href) => navigate({ href })}
              />
            ) : (
              <Outlet />
            )}
          </ImportProvider>
        </NavSquadsContext>
      </SearchEnvContext>
    </>
  )
}

/**
 * Your game loads in (LCU phase → InProgress) with auto-open on: jump to your live game from Home or your own profile.
 * Anywhere else the navbar's "You're in game" banner offers it instead (SPEC §3.1 Live game). Either way the game is
 * checked now: a found game refreshes every player's profile (worker), so the live page has current records.
 */
function useAutoOpenLive() {
  const nav = use(DesktopNavContext)
  const navigate = useNavigate()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const lcu = nav?.lcu
  const phase = (lcu?.state === 'connected' ? lcu.phase : null) ?? null
  const account = lcu?.state === 'connected' ? lcu.account : null
  const prev = useRef<string | null>(null) // opening the app mid-game counts as the game starting
  useEffect(() => {
    const started = phase === 'InProgress' && prev.current !== 'InProgress'
    prev.current = phase
    if (!started || !account?.platform) return
    const own = toSlug(account).toLowerCase()
    const here = decodeURIComponent(path).toLowerCase()
    if (nav?.autoOpenLive && (here === '/' || (here.startsWith('/profile/') && here.endsWith(`/${own}`))))
      navigate({ href: liveHref(account.platform, account) })
    else api.getLiveGame({ platform: platformSlugOf(account.platform), riotId: toSlug(account) }).catch(() => undefined)
  }, [phase, account, nav?.autoOpenLive, path, navigate])
}

/** True on Home, your own profile or your own live game: the pages that may jump to your game on their own. */
function isOwnPage(path: string, account: RiotId) {
  const own = toSlug(account).toLowerCase()
  const here = decodeURIComponent(path).toLowerCase()
  return here === '/' || ((here.startsWith('/profile/') || here.startsWith('/live/')) && here.endsWith(`/${own}`))
}

/**
 * A game ended with auto-open on: open its summary from Home, your profile or your live game. Anywhere else (or with
 * auto-open off) a toast offers it (SPEC §3.2 End-game summary).
 */
function useAutoOpenGameSummary() {
  const nav = use(DesktopNavContext)
  const navigate = useNavigate()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const { ended, record, art, debrief } = useGameSummary()
  const seen = useRef(ended)
  const [toastFor, setToastFor] = useState(0) // the ended game whose toast is due
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires once per ended game, read the rest as of then
  useEffect(() => {
    if (ended === seen.current || !record) return
    seen.current = ended
    if (path === '/game/summary') return
    if (nav?.autoOpenSummary && isOwnPage(path, record.account)) navigate({ to: '/game/summary' })
    else setToastFor(ended)
  }, [ended])
  // The toast names the champion, so it waits for the art (up to 2s, then goes without it).
  // biome-ignore lint/correctness/useExhaustiveDependencies: record/debrief read as of the toast
  useEffect(() => {
    if (!toastFor || toastFor !== ended || !record) return
    const show = () => {
      setToastFor(0)
      const { eog } = record
      const cardPlayer =
        debrief.status === 'ready' ? (debrief.detail.participants.find((p) => p.isPlayer) ?? null) : null
      showToast({
        id: 'game-over',
        title: `Game over · ${eog.win ? 'Win' : 'Loss'}${art ? ` on ${art.name}` : ''}`,
        meta: [
          queueName(eog),
          `${Math.floor(eog.durationSec / 60)}:${String(eog.durationSec % 60).padStart(2, '0')}`,
          lpText(eog.lpDelta),
        ]
          .filter(Boolean)
          .join(' · '),
        leading: art ? <ChampionIcon championId={art.id} name={art.name} size={36} /> : undefined,
        actionsBelow: true,
        actions: [
          { label: 'See summary', onClick: () => navigate({ to: '/game/summary' }) },
          { label: 'Copy card', onClick: () => void copyCard(record, art, cardPlayer) },
        ],
      })
    }
    if (art) return show()
    const t = setTimeout(show, 2000)
    return () => clearTimeout(t)
  }, [toastFor, art, ended])
}

/** Save PNG: the native Save-as dialog, then a write to the chosen path (the only path fs may write). */
const savePng: SavePng = async (png, fileName) => {
  const [{ save }, { writeFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ])
  const path = await save({ defaultPath: fileName, filters: [{ name: 'PNG image', extensions: ['png'] }] })
  if (!path) return false
  await writeFile(path, new Uint8Array(await png.arrayBuffer()))
  return true
}

// ─── Game summary ───

const gameSummaryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/game/summary',
  component: function GameSummaryRoute() {
    const { record, art, debrief } = useGameSummary()
    const { onNavigate } = useNav()
    const onOpenProfile = useSearchNav(record?.account.platform ? platformSlugOf(record.account.platform) : 'euw')
    return (
      <GameSummaryPage
        record={record}
        art={art}
        debrief={debrief}
        onSave={isTauri() ? savePng : undefined}
        onNavigate={onNavigate}
        onOpenProfile={onOpenProfile}
      />
    )
  },
})

// ─── Home ───

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  staleTime: Number.POSITIVE_INFINITY,
  loader: async () => {
    const [index, splash] = await Promise.all([
      loadIndex().catch((): SearchIndexEntry[] => []),
      api.getHomeSplash().catch(() => null),
    ])
    return { index, splash }
  },
  component: function Home() {
    const { index, splash } = homeRoute.useLoaderData()
    return <HomePage index={index} splash={splash} />
  },
})

// ─── Champion + vs ───

const championRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/champions/$champion',
  validateSearch: (search: Record<string, unknown>): { role?: Role | undefined; build?: string | undefined } => ({
    ...roleSearch(search),
    build: typeof search.build === 'string' && search.build.trim() ? search.build.trim() : undefined,
  }),
  loaderDeps: ({ search }) => ({ role: search.role }),
  loader: async ({ params, deps }) => {
    const page = await api.getChampionPage(params.champion)
    if (!page) throw notFound()
    const role = deps.role ?? mostPlayedBuild(page.builds)?.role ?? 'TOP'
    // Matchups are extra: the build page still renders when the stats api is down.
    const matchups = await api.getMatchups({ championKey: page.data.champion.key, role }).catch(() => null)
    return { ...page, role, matchups }
  },
  component: ChampionRoute,
})

function ChampionRoute() {
  const { data, builds, role, matchups, patches, patchStarts } = championRoute.useLoaderData()
  const { build } = championRoute.useSearch()
  const navigate = useNavigate({ from: championRoute.fullPath })
  const key = data.champion.key
  const you = useYou<YouMatchup[] | null>(
    (me) => api.getMatchups({ championKey: key, role, me }).then((r) => r.res.you),
    [key, role],
  )
  const { onNavigate } = useNav()
  return (
    <ChampionPage
      data={data}
      builds={builds}
      patches={patches}
      patchStarts={patchStarts}
      role={role}
      initialBuild={build}
      onRole={(r) => navigate({ search: { role: r }, replace: true })}
      onNavigate={onNavigate}
      matchups={
        matchups && (
          <MatchupsPanel
            champion={{ id: data.champion.id, name: data.champion.name }}
            role={role}
            rows={matchups.res.rows}
            you={you}
            names={matchups.names}
            onNavigate={onNavigate}
          />
        )
      }
    />
  )
}

const vsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/champions/$champion/vs/$opponent',
  validateSearch: roleSearch,
  loaderDeps: ({ search }) => ({ role: search.role }),
  loader: async ({ params, deps }) => {
    const page = await api.getVs({ champion: params.champion, opponent: params.opponent, role: deps.role })
    if (!page) throw notFound()
    return page
  },
  component: VsRoute,
})

function VsRoute() {
  const { vs, a, b } = vsRoute.useLoaderData()
  const { champion, opponent } = vsRoute.useParams()
  const navigate = useNavigate({ from: vsRoute.fullPath })
  const role = vs.role ?? undefined
  const you = useYou<VsResponse['you']>(
    (me) => api.getVs({ champion, opponent, role, me }).then((r) => r?.vs.you ?? { games: 0, wins: 0, matches: [] }),
    [champion, opponent, role],
  )
  return (
    <VsPage
      a={a}
      b={b}
      vs={vs}
      me={useMe()}
      you={you}
      onRole={(r) => navigate({ search: { role: r }, replace: true })}
      {...useNav()}
    />
  )
}

// ─── Champions ───

const championsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/champions',
  // Role and sort are client-side; the data is the tier list's default scope (newest patch).
  validateSearch: (s: Record<string, unknown>) => parseChampionsFilters(s),
  loader: () => api.getTierList({ bracket: DEFAULT_BRACKET, region: DEFAULT_REGION }),
  component: function ChampionsRoute() {
    const data = championsRoute.useLoaderData()
    const filters = championsRoute.useSearch()
    const navigate = useNavigate({ from: championsRoute.fullPath })
    return (
      <ChampionsPage
        state={{ status: 'ready', res: data.res, names: data.names }}
        filters={filters}
        onFilters={(f) => navigate({ search: { ...filters, ...f }, replace: true })}
        {...useNav()}
      />
    )
  },
  errorComponent: function ChampionsError({ error }: ErrorComponentProps) {
    const router = useRouter()
    const filters = championsRoute.useSearch()
    const navigate = useNavigate({ from: championsRoute.fullPath })
    return (
      <ChampionsPage
        state={{ status: 'error', message: apiDown(error) }}
        filters={filters}
        onFilters={(f) => navigate({ search: { ...filters, ...f }, replace: true })}
        onRetry={() => router.invalidate()}
        {...useNav()}
      />
    )
  },
})

// ─── Tier list ───

const SORTS: TierListSort[] = ['tier', 'win', 'games', 'pick', 'ban', 'you']
const parseTiers = (s: Record<string, unknown>): TierListFilters => {
  const up = (v: unknown) => String(v ?? '').toUpperCase()
  return {
    role: tierRoleFilterSchema.catch('TOP').parse(up(s.role)),
    bracket: tierBracketSchema.catch(DEFAULT_BRACKET).parse(up(s.rank)),
    region: tierRegionSchema.catch(DEFAULT_REGION).parse(up(s.region)),
    patch: patchSchema.safeParse(String(s.patch ?? '')).data,
    sort: SORTS.find((x) => x === s.sort) ?? 'tier',
  }
}
const tierSearch = (f: TierListFilters) => ({
  role: f.role,
  rank: f.bracket,
  region: f.region,
  patch: f.patch,
  sort: f.sort,
})

const tierListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/tier-list',
  validateSearch: (s: Record<string, unknown>) => tierSearch(parseTiers(s)),
  loaderDeps: ({ search }) => ({ rank: search.rank, region: search.region, patch: search.patch }),
  loader: ({ deps }) => {
    const f = parseTiers(deps)
    return api.getTierList({ bracket: f.bracket, region: f.region, patch: f.patch })
  },
  component: TierListRoute,
  errorComponent: TierListError,
})

function TierListRoute() {
  const data = tierListRoute.useLoaderData()
  const filters = parseTiers(tierListRoute.useSearch())
  const navigate = useNavigate({ from: tierListRoute.fullPath })
  const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/tier-list' })
  const me = useMe()
  const { bracket, region, patch } = filters
  const you = useYou<YouChampion[] | null>(
    (m) => api.getTierList({ bracket, region, patch, me: m }).then((r) => r.res.you),
    [bracket, region, patch],
  )
  return (
    <TierListPage
      state={{ status: 'ready', res: data.res, names: data.names }}
      filters={filters}
      // A new rank/region keeps the patch only if the user picked one; "You" sort needs me.
      onFilters={(f) => {
        const n = { ...filters, ...f }
        navigate({ search: tierSearch({ ...n, sort: n.sort === 'you' && !me ? 'tier' : n.sort }) })
      }}
      pending={pending}
      me={me}
      you={you}
      {...useNav()}
    />
  )
}

function TierListError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const filters = parseTiers(tierListRoute.useSearch())
  const navigate = useNavigate({ from: tierListRoute.fullPath })
  return (
    <TierListPage
      state={{ status: 'error', message: apiDown(error) }}
      filters={filters}
      onFilters={(f) => navigate({ search: tierSearch({ ...filters, ...f }) })}
      me={useMe()}
      you={null}
      onRetry={() => router.invalidate()}
      {...useNav()}
    />
  )
}

// ─── Items + runes ───

const itemsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/items',
  loader: () => api.getItemsPage(),
  component: function ItemsRoute() {
    const { items, slots, data } = itemsRoute.useLoaderData()
    const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/items' })
    return <ItemsPage state={{ status: 'ready', items, slots }} data={data} pending={pending} {...useNav()} />
  },
  errorComponent: function ItemsError({ error }: ErrorComponentProps) {
    const router = useRouter()
    return (
      <ItemsPage
        state={{ status: 'error', message: apiDown(error) }}
        data={{ version: '', items: {} }}
        onRetry={() => router.invalidate()}
        {...useNav()}
      />
    )
  },
})

const runesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/runes',
  loader: () => api.getRunesPage(),
  component: function RunesRoute() {
    const { runes, data } = runesRoute.useLoaderData()
    const pending = useRouterState({ select: (s) => s.status === 'pending' && s.location.pathname === '/runes' })
    return <RunesPage state={{ status: 'ready', runes }} data={data} pending={pending} {...useNav()} />
  },
  errorComponent: function RunesError({ error }: ErrorComponentProps) {
    const router = useRouter()
    return (
      <RunesPage
        state={{ status: 'error', message: apiDown(error) }}
        data={{ runes: {} }}
        onRetry={() => router.invalidate()}
        {...useNav()}
      />
    )
  },
})

/** Not-found + error pages for the item / rune / shard detail routes. */
const entityMessages = (current: 'items' | 'runes', kind: 'item' | 'rune' | 'shard') => ({
  notFoundComponent: () => <EntityMessagePage current={current} kind={kind} state="not-found" {...useNav()} />,
  errorComponent: function EntityError() {
    const router = useRouter()
    return (
      <EntityMessagePage
        current={current}
        kind={kind}
        state="error"
        onRetry={() => router.invalidate()}
        {...useNav()}
      />
    )
  },
})

const itemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/items/$id',
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    const page = id && (await api.getItemPage(id))
    if (!page) throw notFound()
    // "3031" and a stale slug both land on the canonical "3031-infinity-edge".
    if (params.id !== page.slug) throw redirect({ to: '/items/$id', params: { id: page.slug }, replace: true })
    return page
  },
  component: () => <ItemPage data={itemRoute.useLoaderData()} {...useNav()} />,
  ...entityMessages('items', 'item'),
})

const runeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/runes/$id',
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    const page = id && (await api.getRunePage(id))
    if (!page) throw notFound()
    if (params.id !== page.slug) throw redirect({ to: '/runes/$id', params: { id: page.slug }, replace: true })
    return page
  },
  component: () => <RunePage data={runeRoute.useLoaderData()} {...useNav()} />,
  ...entityMessages('runes', 'rune'),
})

const shardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/runes/shards/$id',
  loader: async ({ params }) => {
    const id = parseEntityId(params.id)
    const page = id && (await api.getShardPage(id))
    if (!page) throw notFound()
    return page
  },
  component: () => <ShardPage data={shardRoute.useLoaderData()} {...useNav()} />,
  ...entityMessages('runes', 'shard'),
})

// ─── Profile ───

/** "Name-TAG" in the URL; the tag is everything after the last dash. */
function parseSlug(slug: string) {
  const i = slug.lastIndexOf('-')
  return i > 0 ? { gameName: slug.slice(0, i), tagLine: slug.slice(i + 1) } : undefined
}
const toSlug = (id: RiotId) => `${id.gameName}-${id.tagLine}`
const platformSlugOf = (p: string) => Object.entries(platformBySlug).find(([, x]) => x === p)?.[0] ?? 'euw'
/** The synthetic demo profile keeps its own page (and ?state= previews of loading/error/empty/thin/long). */
const isDemo = (platform: string, slug: string, state?: DemoState) =>
  !!state || (platform === 'euw' && slug.toLowerCase() === 'nightlane-euw')
const POLL_MS = 2000

const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/$platform/$riotId',
  validateSearch: (
    search: Record<string, unknown>,
  ): { state?: DemoState | undefined; tab?: Exclude<ProfileTab, 'overview'> | undefined } => ({
    state: demoStates.find((s) => s === search.state),
    // Overview is the default, so it never shows in the URL.
    tab: isProfileTab(search.tab) && search.tab !== 'overview' ? search.tab : undefined,
  }),
  loaderDeps: ({ search }) => ({ state: search.state }),
  loader: ({ params, deps }) => {
    const ok = platformSlugSchema.safeParse(params.platform).success && parseSlug(params.riotId)
    if (!ok || isDemo(params.platform, params.riotId, deps.state)) return null
    return api.getProfile({ platform: params.platform, riotId: params.riotId })
  },
  component: ProfileRoute,
})

function ProfileRoute() {
  const { platform, riotId } = profileRoute.useParams()
  const { state } = profileRoute.useSearch()
  const initial = profileRoute.useLoaderData()
  const key = `${platform}/${riotId}/${state}`
  if (isDemo(platform, riotId, state))
    return <DemoProfile key={key} platform={platform} slug={riotId} state={state ?? 'ready'} />
  return <LiveProfile key={key} platform={platform} slug={riotId} initial={initial} />
}

/** The profile tab lives in `?tab=` (deep links, Back); each switch is a history entry. */
function useTab() {
  const { tab } = profileRoute.useSearch()
  const navigate = profileRoute.useNavigate()
  return {
    tab: tab ?? 'overview',
    onTabChange: (t: ProfileTab) =>
      navigate({ search: (prev) => ({ ...prev, tab: t === 'overview' ? undefined : t }), resetScroll: false }),
  } as const
}

function useSearchNav(platform: string) {
  const navigate = useNavigate()
  return (id: RiotId) =>
    navigate({
      to: '/profile/$platform/$riotId',
      params: { platform: platformSlugSchema.safeParse(platform).success ? platform : 'euw', riotId: toSlug(id) },
    })
}

/** Is this player in a game? One cached check per profile view; never throws. */
const loadLiveStatus: LoadLiveStatus = ({ platform, riotId }) => {
  return api.getLiveStatus({ platform: platformSlugOf(platform), riotId: toSlug(riotId) })
}
/** The demo player is always in a game. */
const loadDemoLive: LoadLiveStatus = async () => ({ state: 'ready', live: demoLiveStatus() })

function DemoProfile({ platform, slug, state }: { platform: string; slug: string; state: DemoState }) {
  const props = useDemoProfile({ initial: state, riotId: parseSlug(slug), onSearch: useSearchNav(platform) })
  return <ProfilePage {...props} {...useTab()} {...useNav()} loadLiveStatus={loadDemoLive} />
}

/** Real data from the api; polls while a refresh is queued, then shows the new copy. */
function LiveProfile({ platform, slug, initial }: { platform: string; slug: string; initial: ProfileResponse | null }) {
  const onSearch = useSearchNav(platform)
  const id = parseSlug(slug)
  const region = platformSlugSchema.safeParse(platform)
  const [res, setRes] = useState(initial)
  // A revisit shows the router's cached copy, then reloads it in the background: take the fresh one.
  useEffect(() => setRes(initial), [initial])
  const [failed, setFailed] = useState(false)
  const [squads, setSquads] = useState<ProfileSquad[]>([])
  const player = { platform, riotId: slug }
  const isAdmin = useAccount().account?.isAdmin === true

  useEffect(() => {
    let stop = false
    squadsApi.getProfileSquads(platform, slug).then((list) => {
      if (!stop) setSquads(list)
    })
    return () => {
      stop = true
    }
  }, [platform, slug])

  useEffect(() => {
    if (res && res.refresh !== 'queued') return
    let stop = false
    const t = setTimeout(
      () =>
        api.getProfile({ platform, riotId: slug }).then(
          (r) => {
            if (stop) return
            setRes(r)
            setFailed(false)
          },
          () => {
            if (!stop) setFailed(true)
          },
        ),
      res ? POLL_MS : 0,
    )
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [res, platform, slug])

  const retry = () =>
    api.refreshProfile(player).then(
      () => {
        setFailed(false)
        setRes((r) => ({ profile: r?.profile ?? null, refresh: 'queued', owner: r?.owner ?? null }))
      },
      () => setFailed(true),
    )
  // Admins only: renew + 100 games + every game re-fetched; the page then polls like any queued refresh.
  const fullRefresh = () =>
    adminApi.fullRefreshProfile(platform, slug).then(
      () => {
        setRes((r) => ({ profile: r?.profile ?? null, refresh: 'queued', owner: r?.owner ?? null }))
        showToast({ id: 'full-refresh', title: 'Full refresh queued', meta: 'Newest 100 games, fetched again' })
      },
      () => showToast({ id: 'full-refresh', tone: 'error', title: "Couldn't queue the full refresh" }),
    )
  const name = id ? `${id.gameName}#${id.tagLine}` : slug
  const where = platform.toUpperCase()
  const state: ProfileState =
    !id || !region.success
      ? { status: 'error', message: `"${slug}" isn't a Riot ID on a known region. Search for one as Name#TAG.` }
      : res?.profile
        ? { status: 'ready', profile: res.profile }
        : res?.refresh === 'not_found'
          ? {
              status: 'error',
              riotId: id,
              message: `No player called ${name} on ${where}. Check the spelling and region.`,
            }
          : failed || res?.refresh === 'failed'
            ? {
                status: 'error',
                riotId: id,
                message: "op.gg, u.gg and Riot's API didn't answer. Nothing is lost; try again in a minute.",
              }
            : { status: 'loading' }

  return (
    <ProfilePage
      {...useTab()}
      state={state}
      updating={!!res?.profile && res.refresh === 'queued'}
      onUpdate={retry}
      onFullRefresh={isAdmin ? fullRefresh : undefined}
      onRetry={retry}
      onSearch={onSearch}
      loadDetail={(m) => api.getMatchDetail({ ...player, matchId: m.id })}
      loadLiveStatus={loadLiveStatus}
      {...useNav()}
      owner={res?.owner}
      squads={squads}
    />
  )
}

// ─── Live game ───

const liveRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/live/$platform/$riotId',
  validateSearch: (search: Record<string, unknown>): { state?: LiveDemoState | undefined } => ({
    state: liveDemoStates.find((s) => s === search.state),
  }),
  component: function LiveRoute() {
    const { platform, riotId } = liveRoute.useParams()
    const { state } = liveRoute.useSearch()
    return (
      <LiveView
        key={`${platform}/${riotId}/${state}`}
        platform={platform}
        slug={riotId}
        demo={state}
        loadGame={(d) => api.getLiveGame(d)}
        loadArt={() => api.getLiveArt()}
        {...useNav()}
      />
    )
  },
})

// ─── Champ select companion ───

const champSelectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/champ-select',
  component: () => <ChampSelectRoute api={api} />,
})

// ─── Squads ───

const squadsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/squads',
  validateSearch: (search: Record<string, unknown>): { new?: 1 | undefined } => ({
    new: search.new === '1' || search.new === 1 || search.new === true ? 1 : undefined,
  }),
  component: function SquadsRoute() {
    const search = squadsRoute.useSearch()
    const { account } = useAccount()
    const { refresh: refreshNavSquads } = useNavSquads()
    const [state, setState] = useState<SquadsHubState>({ status: 'loading' })
    const [reloadKey, setReloadKey] = useState(0)

    // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey intentionally retriggers fetch
    useEffect(() => {
      if (!account) {
        setState({ status: 'signedout' })
        return
      }
      let stop = false
      setState({ status: 'loading' })
      getDesktopToken().then((tok) => {
        if (stop) return
        if (!tok) {
          setState({ status: 'signedout' })
          return
        }
        squadsApi.getMySquads(tok).then(
          (data) => !stop && setState({ status: 'ready', data }),
          (e) => !stop && setState({ status: 'error', message: apiDown(e) }),
        )
      })
      return () => {
        stop = true
      }
    }, [account, reloadKey])

    return (
      <SquadsHub
        state={state}
        initialCreate={search.new === 1}
        onRetry={() => setReloadKey((k) => k + 1)}
        onCreate={async (input) => {
          const tok = await getDesktopToken()
          if (!tok) return { ok: false, code: 'signed_out' }
          try {
            const squad = await squadsApi.createSquad(tok, input)
            refreshNavSquads?.()
            return { ok: true, squad }
          } catch (e) {
            if (e instanceof SquadError) return { ok: false, code: e.code, field: e.field }
            return { ok: false, code: 'error' }
          }
        }}
        loadSuggestions={async (params) => {
          const tok = await getDesktopToken()
          if (!tok) return []
          return squadsApi.getSquadSuggestions(tok, params).catch(() => [])
        }}
        {...useNav()}
      />
    )
  },
})

const squadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/squad/$slug',
  validateSearch: parseSquadSearch,
  component: function SquadRoute() {
    const { slug } = squadRoute.useParams()
    const search = squadRoute.useSearch()
    const navigate = useNavigate()
    const routeNavigate = useNavigate({ from: squadRoute.fullPath })
    const navProps = useNav()
    const { refresh: refreshNavSquads } = useNavSquads()

    const [notFoundErr, setNotFoundErr] = useState(false)
    const [data, setData] = useState<SquadPageData | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const [reloadKey, setReloadKey] = useState(0)

    const load = useCallback(async () => {
      const tok = await getDesktopToken()
      const first = await squadsApi.getSquadPage(slug, toSquadFilters(search), tok || undefined)
      // The owner's default queue/season/lineup size apply when the URL leaves them out (explicit params win).
      const d = squadDefaults(first?.squad)
      if (first && usesSquadDefaults(search, d))
        return squadsApi.getSquadPage(slug, toSquadFilters(search, d), tok || undefined)
      return first
    }, [slug, search])

    // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey intentionally retriggers fetch
    useEffect(() => {
      let stop = false
      setError(null)
      setNotFoundErr(false)
      load().then(
        (res) => {
          if (stop) return
          if (!res) {
            setNotFoundErr(true)
            setData(null)
          } else {
            setData(res)
            setRefreshing(res.refreshing)
          }
        },
        (e) => {
          if (!stop) setError(apiDown(e))
        },
      )
      return () => {
        stop = true
      }
    }, [load, reloadKey])

    useEffect(() => {
      if (!refreshing || !data) return
      let stop = false
      const t = setTimeout(() => {
        load().then(
          (res) => {
            if (stop) return
            if (res) {
              setData(res)
              setRefreshing(res.refreshing)
            } else {
              setRefreshing(false)
            }
          },
          () => {
            if (!stop) setRefreshing(false)
          },
        )
      }, 2500)
      return () => {
        stop = true
        clearTimeout(t)
      }
    }, [refreshing, data, load])

    if (notFoundErr) return <RouteError kind="notFound" />

    const defaults = squadDefaults(data?.squad)
    const filters = toSquadFilters(search, defaults)

    const state: SquadPageState = error
      ? { status: 'error', message: error }
      : data
        ? { status: 'ready', data }
        : { status: 'loading' }

    return (
      <SquadPage
        state={state}
        filters={filters}
        onFiltersChange={(next) => void routeNavigate({ search: toSquadSearch(next, defaults), resetScroll: false })}
        onRefresh={() => {
          setRefreshing(true)
          squadsApi.refreshSquad(slug).then(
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
        }}
        refreshing={refreshing}
        onRetry={() => setReloadKey((k) => k + 1)}
        onUpdate={async (id, patch) => {
          const tok = await getDesktopToken()
          if (!tok) return { ok: false, code: 'signed_out' }
          try {
            const squad = await squadsApi.updateSquad(tok, id, patch)
            refreshNavSquads?.()
            if (squad.slug !== slug) {
              await navigate({ to: '/squad/$slug', params: { slug: squad.slug }, search, replace: true })
            } else {
              setReloadKey((k) => k + 1)
            }
            return { ok: true, squad }
          } catch (e) {
            if (e instanceof SquadError) return { ok: false, code: e.code, field: e.field }
            return { ok: false, code: 'error' }
          }
        }}
        onDelete={async (id) => {
          const tok = await getDesktopToken()
          if (!tok) return
          await squadsApi.deleteSquad(tok, id)
          refreshNavSquads?.()
          showToast({ id: 'squad-delete', title: 'Squad deleted' })
          await navigate({ to: '/squads' })
        }}
        onLeave={async (id) => {
          const tok = await getDesktopToken()
          if (!tok) return
          await squadsApi.leaveSquad(tok, id)
          refreshNavSquads?.()
          showToast({ id: 'squad-leave', title: 'Left squad' })
          setReloadKey((k) => k + 1)
        }}
        loadSuggestions={async (params) => {
          const tok = await getDesktopToken()
          if (!tok) return []
          return squadsApi.getSquadSuggestions(tok, params).catch(() => [])
        }}
        loadMatchDetail={(platform, riotId, matchId) =>
          api.getMatchDetail({ platform: platformSlugOf(platform), riotId: toSlug(riotId), matchId })
        }
        {...navProps}
      />
    )
  },
})

// ─── Settings ───

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: function SettingsRoute() {
    return <SettingsPage sections={useSettingsSections()} {...useNav()} />
  },
})

// ─── Admin (mirrors apps/web/src/routes/admin*.tsx) ───

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  staleTime: 5 * 60_000,
  loader: loadAdminVersions,
  component: function AdminLayout() {
    const { versions } = adminRoute.useLoaderData()
    const path = useRouterState({ select: (s) => s.location.pathname })
    return (
      <AdminApiProvider value={adminApi}>
        <AdminShell current={sectionOf(path)} versions={versions} {...useNav()}>
          <Outlet />
        </AdminShell>
      </AdminApiProvider>
    )
  },
})

const adminIndexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/',
  component: () => <OverviewView {...useNav()} />,
})

const ADMIN_USER_SORTS = ['active', 'name', 'links', 'favs', 'sessions'] as const
const adminUsersRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/users',
  // The list's search, sort and page live in the URL so Back from a user lands on the same page of results.
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    q?: string | undefined
    sort?: (typeof ADMIN_USER_SORTS)[number] | undefined
    dir?: 'asc' | 'desc' | undefined
    page?: number | undefined
  } => {
    const page = Number(s.page)
    return {
      q: typeof s.q === 'string' && s.q.trim() ? s.q.trim().slice(0, 100) : undefined,
      sort: ADMIN_USER_SORTS.find((k) => k === s.sort),
      dir: s.dir === 'asc' || s.dir === 'desc' ? s.dir : undefined,
      page: Number.isInteger(page) && page > 1 && page <= 10_000 ? page : undefined,
    }
  },
  component: function AdminUsers() {
    const search = adminUsersRoute.useSearch()
    const navigate = useNavigate()
    const query: UsersQuery = {
      ...(search.q && { q: search.q }),
      ...(search.sort && { sort: search.sort }),
      ...(search.dir && { dir: search.dir }),
      ...(search.page && { page: search.page }),
    }
    return (
      <UsersView
        query={query}
        onQuery={(n) =>
          navigate({
            to: '/admin/users',
            search: {
              q: n.q || undefined,
              sort: n.sort && n.sort !== 'joined' ? n.sort : undefined,
              dir: n.dir,
              page: n.page && n.page > 1 ? n.page : undefined,
            },
            replace: true,
          })
        }
        {...useNav()}
      />
    )
  },
})

const adminUserRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/users/$id',
  component: function AdminUser() {
    const { id } = adminUserRoute.useParams()
    return <UserDetailView key={id} id={id} {...useNav()} />
  },
})

const adminSquadsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/squads',
  validateSearch: (s: Record<string, unknown>): { q?: string | undefined } => ({
    q: typeof s.q === 'string' && s.q.trim() ? s.q.trim().slice(0, 100) : undefined,
  }),
  component: function AdminSquads() {
    const search = adminSquadsRoute.useSearch()
    const navigate = useNavigate()
    const query: SquadsQuery = search.q ? { q: search.q } : {}
    return (
      <SquadsView
        query={query}
        onQuery={(n) => navigate({ to: '/admin/squads', search: { q: n.q || undefined }, replace: true })}
        {...useNav()}
      />
    )
  },
})

const adminSquadRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/squads/$id',
  component: function AdminSquad() {
    const { id } = adminSquadRoute.useParams()
    return <SquadDetailView key={id} id={id} {...useNav()} />
  },
})

const adminSystemRoute = createRoute({ getParentRoute: () => adminRoute, path: '/system', component: SystemView })
const adminCrawlerRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/crawler',
  validateSearch: (s: Record<string, unknown>): { host?: string | undefined } => ({
    host: typeof s.host === 'string' && s.host ? s.host.slice(0, 20) : undefined,
  }),
  component: function AdminCrawler() {
    const { host } = adminCrawlerRoute.useSearch()
    const navigate = useNavigate()
    return (
      <CrawlerView host={host} onHost={(h) => navigate({ to: '/admin/crawler', search: { host: h }, replace: true })} />
    )
  },
})
const adminSettingsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/settings',
  component: AdminSettingsView,
})
const adminReleasesRoute = createRoute({ getParentRoute: () => adminRoute, path: '/releases', component: ReleasesView })
const adminAuditRoute = createRoute({ getParentRoute: () => adminRoute, path: '/audit', component: AuditView })
const adminSentryRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/sentry',
  component: () => <SentryView openExternal={openExternal} />,
})
const adminVisitorsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: '/visitors',
  loader: loadAdminVisitors,
  component: function AdminVisitors() {
    return <VisitorsView src={adminVisitorsRoute.useLoaderData()} />
  },
})

const routeTree = rootRoute.addChildren([
  adminRoute.addChildren([
    adminIndexRoute,
    adminUsersRoute,
    adminUserRoute,
    adminSquadsRoute,
    adminSquadRoute,
    adminSystemRoute,
    adminCrawlerRoute,
    adminSentryRoute,
    adminSettingsRoute,
    adminReleasesRoute,
    adminAuditRoute,
    adminVisitorsRoute,
  ]),
  homeRoute,
  championsRoute,
  championRoute,
  vsRoute,
  tierListRoute,
  itemsRoute,
  itemRoute,
  runesRoute,
  runeRoute,
  shardRoute,
  profileRoute,
  squadsRoute,
  squadRoute,
  settingsRoute,
  liveRoute,
  champSelectRoute,
  gameSummaryRoute,
])

// Match-row item icons name themselves from these (tip + link).
setEntityNamesLoader(() => api.getEntityNames())

/** Hash history: Tauri production serves static files, so paths live after `#`. */
export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  scrollRestoration: true,
  defaultOnCatch: reportError,
  defaultErrorComponent: RouteError,
  defaultNotFoundComponent: () => <RouteError kind="notFound" />,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
