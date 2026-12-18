import { EMPTY_CUSTOMISATION, type Profile, type ProfileOwner, type ProfileSquad, type RiotId } from '@towerdive/shared'
import { CloudOff } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { favouriteKey, useAccount } from '../account/account-context.tsx'
import { Button } from '../components/button.tsx'
import { Indicator, useIndicator } from '../components/indicator.tsx'
import { useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { InGameButton, type LoadLiveStatus } from '../live/in-game-button.tsx'
import { ProfileSquadsPanel } from '../squads/profile-squads-panel.tsx'
import { isThemeId } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'
import { type Navigate, NavigateContext } from '../tiers/parts.tsx'
import { ChampionPool, ChampionPoolSkeleton } from './champion-pool.tsx'
import { championRows } from './champion-stats.ts'
import { ChampionsTab, ChampionsTabSkeleton } from './champions-tab.tsx'
import { CustomiseDrawer } from './customise-drawer.tsx'
import { useCustomiseDraft } from './customise-form.tsx'
import { DuoPartnersPanel, DuoPartnersSkeleton } from './duo-partners-panel.tsx'
import { Encounters, EncountersSkeleton } from './encounters.tsx'
import { InsightsSkeleton, InsightsTab } from './insights-style.tsx'
import { type LoadMatchDetail, MatchHistory, MatchHistorySkeleton } from './match-history.tsx'
import { TopNav } from './nav.tsx'
import { ProfileHeader, ProfileHeaderBlank, ProfileHeaderSkeleton } from './profile-header.tsx'
import { RankCard, RankCardSkeleton } from './rank-card.tsx'
import { RankedTabSkeleton } from './ranked-parts.tsx'
import { RankedTab } from './ranked-tab.tsx'

export type ProfileState =
  | { status: 'loading' }
  | { status: 'error'; riotId?: RiotId; message: string }
  | { status: 'ready'; profile: Profile }

/** `?tab=` on the profile route (web + desktop). */
export const PROFILE_TABS = ['overview', 'ranked', 'champions', 'insights', 'encounters'] as const
export type ProfileTab = (typeof PROFILE_TABS)[number]
export const isProfileTab = (v: unknown): v is ProfileTab => PROFILE_TABS.includes(v as ProfileTab)

export type ProfilePageProps = {
  state: ProfileState
  /** Controlled tab (the route's `?tab=`); omitted = the page keeps its own, starting on Overview. */
  tab?: ProfileTab | undefined
  onTabChange?: ((tab: ProfileTab) => void) | undefined
  onSearch?: ((id: RiotId) => void) | undefined
  onUpdate?: (() => void) | undefined
  updating?: boolean | undefined
  /** Admins only (`ProfileHeader`). */
  onFullRefresh?: (() => void) | undefined
  onRetry?: (() => void) | undefined
  targetMatch?: string | undefined
  loadDetail?: LoadMatchDetail | undefined
  onNavigate?: Navigate | undefined
  /** Is this player in a game? Checked once per view through the api (cached); omit to hide the Live game button. */
  loadLiveStatus?: LoadLiveStatus | undefined
  /** The towerdive owner's look (`ProfileResponse.owner`): null = not linked to a user, or its Look is off. */
  owner?: ProfileOwner | null | undefined
  /** Squads this player belongs to (Decision 23). Hidden when empty. */
  squads?: readonly ProfileSquad[] | undefined
}

/** The profile tab bar: the mauve underline slides to the active tab. */
function TabBar({ children }: { children: ReactNode }) {
  const { ref, box } = useIndicator<HTMLDivElement>('[data-state=active]')
  return (
    <Tabs.List
      ref={ref}
      aria-label="Profile sections"
      data-slide={box ? '' : undefined}
      className="group relative flex max-sm:w-full sm:gap-6"
    >
      {children}
      <Indicator box={box} className="bottom-0 -mb-px h-0.5 bg-accent" />
    </Tabs.List>
  )
}

export function ProfilePage({
  state,
  onSearch,
  onUpdate,
  updating,
  onFullRefresh,
  onRetry,
  loadDetail,
  targetMatch,
  onNavigate,
  loadLiveStatus,
  owner,
  squads,
  tab: tabProp,
  onTabChange,
}: ProfilePageProps) {
  const [ownTab, setOwnTab] = useState<ProfileTab>('overview')
  const tab = tabProp ?? ownTab
  const setTab = (t: ProfileTab) => {
    setOwnTab(t)
    onTabChange?.(t)
  }
  // "Show all" in the side panel: the Champions tab, from the top.
  const showAllChampions = () => {
    setTab('champions')
    window.scrollTo({ top: 0 })
  }
  const { account, isFavourite, toggleFavourite } = useAccount()
  const me = useMyAccount()
  const [inGame, setInGame] = useState(false)
  const profile = state.status === 'ready' ? state.profile : null
  // Owner: signed in and this page matches one of the account's links (by puuid or platform+Riot ID, since LCU puuids
  // differ from op.gg/Riot-API encrypted puuids). They see "Edit look" even with Look off.
  const link =
    profile && account?.linked.find((l) => l.puuid === profile.puuid || favouriteKey(l) === favouriteKey(profile))
  // Own profile (for hiding Favourite): any linked account or the connected League client.
  const ownProfile = !!profile && (!!link || (!!me && favouriteKey(me) === favouriteKey(profile)))
  // Each linked account has its own look.
  const saved = link ? link.customisation : undefined
  const [editing, setEditing] = useState(false)
  const look = useCustomiseDraft(link ? link.puuid : undefined, saved ?? EMPTY_CUSTOMISATION, () => setEditing(false))
  // What the header shows: the live draft while editing; the owner's saved look (fresher than the api's copy) when
  // Look is on; otherwise what the api sent.
  const shown: ProfileOwner | null =
    link && saved
      ? editing
        ? { ...look.draft, alts: owner?.alts ?? [] }
        : link.showLook
          ? { ...saved, alts: owner?.alts ?? [] }
          : null
      : (owner ?? null)
  // The visited profile's theme repaints the app (over the saved theme and desktop auto-match); leaving restores it.
  const { setVisit } = useTheme()
  const visit = shown?.theme
  useEffect(() => {
    setVisit(isThemeId(visit) ? visit : null)
  }, [visit, setVisit])
  useEffect(() => () => setVisit(null), [setVisit])
  const mostPlayed = profile
    ? championRows(profile.championPool, 'ALL', 'ALL')
        .sort((a, b) => b.games - a.games)
        .slice(0, 5)
        .map((c) => c.championId)
    : []
  return (
    // Panels deep in the tabs (pool, insights, encounters) link champions without threading onNavigate down.
    <NavigateContext value={onNavigate}>
      <div className="min-h-dvh">
        <TopNav onNavigate={onNavigate} />
        <main className="mx-auto min-w-0 max-w-[1440px]">
          {state.status === 'loading' && <ProfileHeaderSkeleton />}
          {state.status === 'error' && <ProfileHeaderBlank name={state.riotId?.gameName} tag={state.riotId?.tagLine} />}
          {state.status === 'ready' && (
            <ProfileHeader
              profile={state.profile}
              onUpdate={onUpdate}
              updating={updating}
              onFullRefresh={onFullRefresh}
              owner={shown}
              themeChip={!link}
              editLook={
                link
                  ? {
                      onClick: () => {
                        look.reset()
                        setEditing(true)
                      },
                      dot: !saved?.savedAt,
                    }
                  : undefined
              }
              favourite={
                state.profile.synthetic || ownProfile
                  ? undefined
                  : {
                      on: isFavourite(state.profile.platform, state.profile.riotId),
                      onToggle: () =>
                        void toggleFavourite({ platform: state.profile.platform, riotId: state.profile.riotId }),
                    }
              }
              live={
                loadLiveStatus && {
                  inGame,
                  node: (
                    <InGameButton
                      platform={state.profile.platform}
                      riotId={state.profile.riotId}
                      load={loadLiveStatus}
                      onNavigate={onNavigate}
                      onInGame={setInGame}
                    />
                  ),
                }
              }
            />
          )}

          <Tabs.Root value={tab} onValueChange={(v) => isProfileTab(v) && setTab(v)}>
            <div className="flex items-center gap-6 px-4 seam-b md:px-10">
              <TabBar>
                <Tab value="overview" icon="o" short="Overview">
                  Overview
                </Tab>
                <Tab value="ranked" icon="r" short="Ranked">
                  Ranked
                </Tab>
                <Tab value="champions" icon="c" short="Champs">
                  Champions
                </Tab>
                <Tab value="insights" icon="i" short="Insights">
                  Insights
                </Tab>
                <Tab value="encounters" icon="e" short="Players" className="sm:flex sm:items-center sm:gap-1.5">
                  Encounters
                  {state.status === 'ready' && (
                    <span className="rounded-[3px] bg-seam px-[5px] font-sans text-11 font-semibold tracking-normal text-fg-sub max-sm:hidden">
                      <span className="sr-only">(</span>
                      {state.profile.encounters.total}
                      <span className="sr-only"> players)</span>
                    </span>
                  )}
                </Tab>
              </TabBar>
            </div>
            <Tabs.Content value="overview" className="focus-visible:outline-none">
              {state.status === 'loading' && (
                <Body
                  rank={<RankCardSkeleton />}
                  duos={<DuoPartnersSkeleton />}
                  main={<MatchHistorySkeleton />}
                  pool={<ChampionPoolSkeleton />}
                />
              )}
              {state.status === 'error' && <ErrorPanel message={state.message} onRetry={onRetry} />}
              {state.status === 'ready' && (
                <Body
                  rank={<RankCard rank={state.profile.rank} flexRank={state.profile.flexRank} />}
                  squads={
                    squads && squads.length > 0 ? (
                      <ProfileSquadsPanel squads={squads} onNavigate={onNavigate} />
                    ) : undefined
                  }
                  duos={<DuoPartnersPanel duos={state.profile.duos} onOpenProfile={onSearch} />}
                  main={
                    <MatchHistory
                      key={targetMatch}
                      targetMatch={targetMatch}
                      matches={state.profile.matches}
                      record={state.profile.historyRecord}
                      asOf={state.profile.asOf}
                      loadDetail={loadDetail}
                      onOpenProfile={onSearch}
                      onNavigate={onNavigate}
                    />
                  }
                  pool={<ChampionPool pool={state.profile.championPool} onShowAll={showAllChampions} />}
                />
              )}
            </Tabs.Content>
            <Tabs.Content value="ranked" className="px-4 py-4 focus-visible:outline-none md:px-10 md:py-6">
              {state.status === 'loading' && <RankedTabSkeleton />}
              {state.status === 'error' && <ErrorPanel message={state.message} onRetry={onRetry} />}
              {state.status === 'ready' && (
                <RankedTab profile={state.profile} loadDetail={loadDetail} onOpenProfile={onSearch} />
              )}
            </Tabs.Content>
            <Tabs.Content value="champions" className="px-4 py-4 focus-visible:outline-none md:px-10 md:py-6">
              {state.status === 'loading' && <ChampionsTabSkeleton />}
              {state.status === 'error' && <ErrorPanel message={state.message} onRetry={onRetry} />}
              {state.status === 'ready' && <ChampionsTab pool={state.profile.championPool} />}
            </Tabs.Content>
            <Tabs.Content value="insights" className="px-4 py-4 focus-visible:outline-none md:px-10 md:py-6">
              <div className="flex flex-col gap-4 lg:gap-5">
                {state.status === 'loading' && <InsightsSkeleton />}
                {state.status === 'error' && <ErrorPanel message={state.message} onRetry={onRetry} />}
                {state.status === 'ready' && <InsightsTab profile={state.profile} />}
              </div>
            </Tabs.Content>
            <Tabs.Content value="encounters" className="px-4 py-4 focus-visible:outline-none md:px-10 md:py-6">
              <div className="flex flex-col gap-4">
                {state.status === 'loading' && <EncountersSkeleton />}
                {state.status === 'error' && <ErrorPanel message={state.message} onRetry={onRetry} />}
                {state.status === 'ready' && (
                  <Encounters
                    encounters={state.profile.encounters}
                    asOf={state.profile.asOf}
                    onOpenProfile={onSearch}
                  />
                )}
              </div>
            </Tabs.Content>
          </Tabs.Root>
        </main>
        {link && account && (
          <CustomiseDrawer
            open={editing}
            onClose={() => setEditing(false)}
            look={look}
            mostPlayed={mostPlayed}
            links={account.linked}
          />
        )}
      </div>
    </NavigateContext>
  )
}

/** Phone tab icons (approved Ranked mock 2026-12-16, decision 1 C): 18px strokes over an 11px label. */
const TAB_ICON = {
  o: <path d="M3 12h18M3 6h18M3 18h12" />,
  r: <path d="M4 18l5-6 4 3 7-9" />,
  c: (
    <>
      <circle cx="12" cy="9" r="4" />
      <path d="M5 20c1.5-4 12.5-4 14 0" />
    </>
  ),
  i: <path d="M12 3v18M5 9v12M19 13v8" />,
  e: (
    <>
      <circle cx="8" cy="9" r="3" />
      <circle cx="16" cy="9" r="3" />
      <path d="M3 19c1-3 9-3 10 0M11 19c1-3 9-3 10 0" />
    </>
  ),
}

/** Text tab from sm; below it one of 5 equal columns, icon over a short label. */
function Tab({
  value,
  icon,
  short,
  className,
  children,
}: {
  value: string
  icon: keyof typeof TAB_ICON
  short: string
  className?: string
  children: ReactNode
}) {
  return (
    <Tabs.Trigger
      value={value}
      className={cn(
        className,
        'relative -mb-px h-12 label-caps text-13 text-fg-faint transition-colors duration-150 hover:text-fg-sub data-[state=active]:text-accent data-[state=active]:after:absolute data-[state=active]:after:inset-x-0 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-accent group-data-[slide]:after:hidden',
        'max-sm:flex max-sm:h-14 max-sm:min-w-0 max-sm:flex-1 max-sm:flex-col max-sm:items-center max-sm:justify-center max-sm:gap-[3px] max-sm:text-11 max-sm:tracking-[0.06em]',
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-[18px] sm:hidden"
      >
        {TAB_ICON[icon]}
      </svg>
      <span className="sm:hidden">{short}</span>
      <span className="contents max-sm:hidden">{children}</span>
    </Tabs.Trigger>
  )
}

/**
 * Sidebar (rank, squads, duo partners, champions) beside the match history, op.gg-style; sticky only when it fits. Below lg the page reads rank,
 * squads, duo partners, then history; the full champion list is the Champions tab.
 */
function Body({
  rank,
  squads,
  duos,
  main,
  pool,
}: {
  rank: ReactNode
  squads?: ReactNode
  duos?: ReactNode
  main: ReactNode
  pool: ReactNode
}) {
  // Sticky only while the sidebar fits under the navbar; taller, it scrolls with the page so every panel stays reachable.
  const side = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(true)
  useEffect(() => {
    const el = side.current
    if (!el) return
    const check = () => setFits(el.offsetHeight + (parseFloat(getComputedStyle(el).top) || 0) <= window.innerHeight)
    const ro = new ResizeObserver(check)
    ro.observe(el)
    window.addEventListener('resize', check)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [])
  return (
    <div className="grid items-start gap-4 px-4 py-4 md:px-10 md:py-6 lg:grid-cols-[minmax(300px,340px)_minmax(0,1fr)] lg:gap-5">
      <div
        ref={side}
        className={cn('flex flex-col gap-4 lg:top-[calc(var(--nav-h)+1rem)] lg:gap-5', fits && 'lg:sticky')}
      >
        {rank}
        {squads}
        {duos}
        <div className="max-lg:hidden">{pool}</div>
      </div>
      <div className="min-w-0">{main}</div>
    </div>
  )
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry?: (() => void) | undefined }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 px-4 py-10 md:px-10">
      <CloudOff aria-hidden="true" className="size-6 text-fg-faint" />
      <h2 className="font-label text-24 leading-tight font-bold">Couldn't load this profile</h2>
      <p className="max-w-[60ch] text-fg-sub">{message}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
