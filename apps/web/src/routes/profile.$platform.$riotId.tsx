import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  type ProfileResponse,
  type ProfileSquad,
  platformBySlug,
  platformSlugSchema,
  type RiotId,
} from '@towerdive/shared'
import {
  type DemoState,
  demoLiveStatus,
  demoStates,
  isProfileTab,
  type LoadLiveStatus,
  ProfilePage,
  type ProfileState,
  type ProfileTab,
  showToast,
  useAccount,
  useDemoProfile,
} from '@towerdive/ui'
import { useEffect, useState } from 'react'
import { adminFullRefreshProfile } from '../server/admin.ts'
import { getLiveStatus, getMatchDetail, getProfile, refreshProfile } from '../server/profile.ts'
import { getProfileSquads } from '../server/squads.ts'

/** "Name-TAG" in the URL; the tag is everything after the last dash. */
function parseSlug(slug: string) {
  const i = slug.lastIndexOf('-')
  return i > 0 ? { gameName: slug.slice(0, i), tagLine: slug.slice(i + 1) } : undefined
}
const toSlug = (id: RiotId) => `${id.gameName}-${id.tagLine}`
/** The synthetic demo profile keeps its own page (and ?state= previews of loading/error/empty/thin/long). */
const isDemo = (platform: string, slug: string, state?: DemoState) =>
  !!state || (platform === 'euw' && slug.toLowerCase() === 'nightlane-euw')
const POLL_MS = 2000
/** Module-level so the profile's live check runs once per view, not on every render. */
const loadLiveStatus: LoadLiveStatus = ({ platform, riotId }) => {
  const slug = Object.entries(platformBySlug).find(([, p]) => p === platform)?.[0] ?? 'euw'
  return getLiveStatus({ data: { platform: slug, riotId: toSlug(riotId) } }).catch(() => null)
}
/** The demo player is always in a game. */
const loadDemoLive: LoadLiveStatus = async () => ({ state: 'ready', live: demoLiveStatus() })

export const Route = createFileRoute('/profile/$platform/$riotId')({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    match?: string | undefined
    state?: DemoState | undefined
    tab?: Exclude<ProfileTab, 'overview'> | undefined
  } => ({
    match: typeof search.match === 'string' && /^[\w:-]{1,80}$/.test(search.match) ? search.match : undefined,
    state: demoStates.find((s) => s === search.state),
    // Overview is the default, so it never shows in the URL.
    tab: isProfileTab(search.tab) && search.tab !== 'overview' ? search.tab : undefined,
  }),
  loaderDeps: ({ search }) => ({ state: search.state }),
  loader: async ({ params, deps }) => {
    const ok = platformSlugSchema.safeParse(params.platform).success && parseSlug(params.riotId)
    if (!ok || isDemo(params.platform, params.riotId, deps.state))
      return { profile: null, squads: [] as ProfileSquad[] }
    const [profile, squads] = await Promise.all([
      getProfile({ data: { platform: params.platform, riotId: params.riotId } }),
      getProfileSquads({ data: { platform: params.platform, riotId: params.riotId } }).catch(() => []),
    ])
    return { profile, squads }
  },
  head: ({ params }) => {
    const id = parseSlug(params.riotId)
    return { meta: [{ title: id ? `${id.gameName}#${id.tagLine} · towerdive` : 'towerdive' }] }
  },
  component: ProfileRoute,
})

function ProfileRoute() {
  const { platform, riotId } = Route.useParams()
  const { state } = Route.useSearch()
  const { profile: initial, squads } = Route.useLoaderData()
  const key = `${platform}/${riotId}/${state}`
  if (isDemo(platform, riotId, state))
    return <DemoProfile key={key} platform={platform} slug={riotId} state={state ?? 'ready'} />
  return <LiveProfile key={key} platform={platform} slug={riotId} initial={initial} squads={squads} />
}

/** The profile tab lives in `?tab=` (deep links, Back); each switch is a history entry. */
function useTab() {
  const { tab, match } = Route.useSearch()
  const navigate = Route.useNavigate()
  return {
    tab: tab ?? 'overview',
    targetMatch: match,
    onTabChange: (t: ProfileTab) =>
      navigate({
        search: (prev) => ({ ...prev, match: undefined, tab: t === 'overview' ? undefined : t }),
        resetScroll: false,
      }),
  } as const
}

function useNavHref() {
  const navigate = useNavigate()
  return (href: string) => navigate({ href })
}

function useSearchNav(platform: string) {
  const navigate = useNavigate()
  return (id: RiotId) =>
    navigate({
      to: '/profile/$platform/$riotId',
      params: { platform: platformSlugSchema.safeParse(platform).success ? platform : 'euw', riotId: toSlug(id) },
    })
}

function DemoProfile({ platform, slug, state }: { platform: string; slug: string; state: DemoState }) {
  const props = useDemoProfile({ initial: state, riotId: parseSlug(slug), onSearch: useSearchNav(platform) })
  return <ProfilePage {...props} {...useTab()} onNavigate={useNavHref()} loadLiveStatus={loadDemoLive} />
}

/** Real data from the api; polls while a refresh is queued, then shows the new copy. */
function LiveProfile({
  platform,
  slug,
  initial,
  squads,
}: {
  platform: string
  slug: string
  initial: ProfileResponse | null
  squads: ProfileSquad[]
}) {
  const onSearch = useSearchNav(platform)
  const id = parseSlug(slug)
  const region = platformSlugSchema.safeParse(platform)
  const [res, setRes] = useState(initial)
  // A revisit shows the router's cached copy, then reloads it in the background: take the fresh one.
  useEffect(() => setRes(initial), [initial])
  const [failed, setFailed] = useState(false)
  const player = { platform, riotId: slug }
  const isAdmin = useAccount().account?.isAdmin === true

  // Fetch when there's nothing yet, then poll while a refresh is queued; each new response re-arms it.
  useEffect(() => {
    if (res && res.refresh !== 'queued') return
    let stop = false
    const t = setTimeout(
      () =>
        getProfile({ data: { platform, riotId: slug } }).then(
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
    refreshProfile({ data: player }).then(
      () => {
        setFailed(false)
        setRes((r) => ({ profile: r?.profile ?? null, refresh: 'queued', owner: r?.owner ?? null }))
      },
      () => setFailed(true),
    )
  // Admins only: renew + 100 games + every game re-fetched; the page then polls like any queued refresh.
  const fullRefresh = () =>
    adminFullRefreshProfile({ data: player }).then(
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
      onNavigate={useNavHref()}
      loadDetail={(m) => getMatchDetail({ data: { ...player, matchId: m.id } })}
      loadLiveStatus={loadLiveStatus}
      owner={res?.owner}
      squads={squads}
    />
  )
}
