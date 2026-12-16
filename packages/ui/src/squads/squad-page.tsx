import {
  isSummonersRiftQueue,
  type MatchDetail,
  type Platform,
  type QueueFilter,
  type RiotId,
  type Role,
  SQUAD_BEST_MIN_GAMES,
  type SquadFilters,
  type SquadInput,
  type SquadMemberStats,
  type SquadPage as SquadPageData,
  type SquadPatch,
  type SquadRecentGame,
  type SquadSeasonFilter,
  type SquadSuggestion,
} from '@towerdive/shared'
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CloudOff,
  LogOut,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useMemo, useState } from 'react'
import { PlayerIcon, profileHref, regionOf } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { CountUp } from '../components/count-up.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { Panel } from '../components/panel.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon, MotifLayer, SPLASH_FOCUS_Y, SplashBand } from '../components/riot-art.tsx'
import { RoleIcon } from '../components/role-icon.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ago, duration, QUEUE_FILTER_ORDER, queueFilterLabel, queueLabel, record, roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { championName, EditLookChip, ThemeChip, useChampions } from '../profile/look.tsx'
import { Scoreboard } from '../profile/match-detail.tsx'
import { TopNav } from '../profile/nav.tsx'
import { isThemeId } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'
import { AppLink, champHref, FilterSelect, type Navigate, NavigateContext, Segmented } from '../tiers/parts.tsx'
import { squadHeroLine } from './hero-line.ts'
import { LineupFilter } from './lineup-filter.tsx'
import { SquadEditor, type SquadEditorDraft, type SquadSaveResult } from './squad-editor.tsx'
import { SquadIcon, SquadTag } from './squad-icon.tsx'
import { hasLook, lookOf, type SquadLook, SquadLookDrawer } from './squad-look-drawer.tsx'

export type SquadPageState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: SquadPageData }

export type LoadSquadMatchDetail = (platform: Platform, riotId: RiotId, matchId: string) => Promise<MatchDetail | null>

export type SquadPageProps = {
  state: SquadPageState
  filters: SquadFilters
  onFiltersChange: (next: SquadFilters) => void
  onRefresh?: (() => void) | undefined
  refreshing?: boolean | undefined
  onRetry?: (() => void) | undefined
  onUpdate?: ((id: string, patch: SquadPatch) => Promise<SquadSaveResult>) | undefined
  onDelete?: ((id: string) => Promise<void>) | undefined
  onLeave?: ((id: string) => Promise<void>) | undefined
  loadSuggestions?:
    | ((params: { squadId?: string | undefined; platform: Platform }) => Promise<SquadSuggestion[]>)
    | undefined
  loadMatchDetail?: LoadSquadMatchDetail | undefined
  onNavigate?: Navigate | undefined
}

const SEASON_OPTIONS: { value: SquadSeasonFilter; label: string }[] = [
  { value: 'all', label: 'This + last' },
  { value: 'this', label: 'This' },
  { value: 'last', label: 'Last' },
]

const PAGE_SIZE = 20

// Region themes paint the hero band with their gradient (styles.css --fc-header-ground); the motif is its own layer at
// the squad's texture strength, faded at the edges (SplashBand / MotifLayer).
const heroStyle = { backgroundImage: 'var(--fc-header-ground)', backgroundSize: 'cover' }

/** Win rate + optional 44×6 bar + W–L. Dims under 10 games, never shows a "Low sample" tag. */
function SquadWinRate({
  wins,
  losses,
  games,
  bar = true,
  hideBarOnPhone = false,
}: {
  wins: number
  losses: number
  games: number
  bar?: boolean | undefined
  hideBarOnPhone?: boolean | undefined
}) {
  const wr = games > 0 ? Math.round((wins / games) * 100) : 0
  const dim = games < 10
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap', dim && 'text-fg-faint')}>
      <span className="text-13 font-semibold">{games > 0 ? `${wr}%` : '–'}</span>
      {bar && (
        <span
          aria-hidden="true"
          className={cn(
            'inline-block h-1.5 w-11 overflow-hidden rounded-[3px] bg-seam',
            hideBarOnPhone && 'max-sm:hidden',
          )}
        >
          <span className="block h-full bg-win grow-in" style={{ width: `${wr}%` }} />
        </span>
      )}
      <span className="text-12 text-fg-faint">{record(wins, losses)}</span>
    </span>
  )
}

/** Public Squad page (Decisions 1–15). */
export function SquadPage({
  state,
  filters,
  onFiltersChange,
  onRefresh,
  refreshing: refreshingProp,
  onRetry,
  onUpdate,
  onDelete,
  onLeave,
  loadSuggestions,
  loadMatchDetail,
  onNavigate,
}: SquadPageProps) {
  const [editing, setEditing] = useState(false)
  const [editingLook, setEditingLook] = useState(false)
  const [draftPreview, setDraftPreview] = useState<SquadEditorDraft | null>(null)
  const [lookDraft, setLookDraft] = useState<SquadLook | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [busyAction, setBusyAction] = useState(false)
  const [showAllPairs, setShowAllPairs] = useState(false)
  const [showAllLineups, setShowAllLineups] = useState(false)
  const [recentShown, setRecentShown] = useState(PAGE_SIZE)

  const patchFilters = (patch: Partial<SquadFilters>) => {
    setRecentShown(PAGE_SIZE)
    onFiltersChange({ ...filters, ...patch })
  }

  const hasActiveFilters =
    filters.with.length > 0 ||
    filters.exact ||
    (filters.min != null && filters.min > 2) ||
    filters.q !== 'ALL' ||
    filters.season !== 'all'

  const autoRolesMap = useMemo(() => {
    if (state.status !== 'ready') return undefined
    const map: Record<string, Role | null> = {}
    for (const m of state.data.members) map[m.riotIdKey] = m.autoRole
    return map
  }, [state])

  const data = state.status === 'ready' ? state.data : null
  const squad = data?.squad ?? null
  const displayName = draftPreview ? draftPreview.name.trim() || squad?.name || '' : squad?.name || ''
  const displayTagline = draftPreview ? draftPreview.tagline.trim() : squad?.tagline || ''
  // The look on show: the Edit look draft while open (live preview), else the saved one.
  const look = lookDraft ?? (squad ? lookOf(squad) : null)
  const firstMemberIcon = squad?.members.find((m) => m.profileIconId != null)?.profileIconId
  const displayIcon =
    look?.icon ??
    (squad?.icon == null
      ? (squad?.effectiveIcon ?? null)
      : firstMemberIcon != null
        ? { type: 'profile' as const, value: String(firstMemberIcon) }
        : null)
  const champions = useChampions()
  const signature = look?.signatureChampions ?? []
  const isOwner = data?.viewerRole === 'owner'
  const themeChip = !isOwner && isThemeId(look?.theme ?? null)

  // The squad's theme repaints the app while here (the draft's while editing); leaving restores it.
  const { setVisit } = useTheme()
  const visit = look?.theme ?? null
  useEffect(() => {
    setVisit(isThemeId(visit) ? visit : null)
  }, [visit, setVisit])
  useEffect(() => () => setVisit(null), [setVisit])

  // Quick splash chips in Edit look: the squad's most-played champions across members.
  const mostPlayed = useMemo(() => {
    const games = new Map<string, number>()
    for (const m of data?.members ?? [])
      for (const c of m.topChamps) games.set(c.championId, (games.get(c.championId) ?? 0) + c.games)
    return [...games.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id)
  }, [data])
  const displayMemberCount = draftPreview ? draftPreview.members.length : (squad?.members.length ?? 0)

  const isRefreshing = Boolean(refreshingProp || data?.refreshing)

  const queueOptions = useMemo(() => {
    if (!data) return []
    const avail = new Set<QueueFilter>(data.availableQueues)
    return QUEUE_FILTER_ORDER.filter((q) => q === 'ALL' || avail.has(q)).map((q) => ({
      value: q,
      label: queueFilterLabel[q],
    }))
  }, [data])

  const bestPair =
    data?.pairs.find((p) => p.best) ??
    (data && data.pairs.length === 1 && data.pairs[0] && data.pairs[0].games >= SQUAD_BEST_MIN_GAMES
      ? data.pairs[0]
      : null)
  const heroLine = data ? squadHeroLine({ totals: data.totals, members: data.members, pairs: data.pairs }) : ''

  const handleConfirmDelete = async () => {
    if (!squad || !onDelete || busyAction) return
    setBusyAction(true)
    try {
      await onDelete(squad.id)
      setConfirmDelete(false)
    } finally {
      setBusyAction(false)
    }
  }

  const handleConfirmLeave = async () => {
    if (!squad || !onLeave || busyAction) return
    setBusyAction(true)
    try {
      await onLeave(squad.id)
      setConfirmLeave(false)
    } finally {
      setBusyAction(false)
    }
  }

  return (
    <NavigateContext value={onNavigate}>
      <div className="flex min-h-dvh flex-col">
        <TopNav current="squads" onNavigate={onNavigate} />
        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1">
          {state.status === 'loading' && <SquadPageSkeleton />}

          {state.status === 'error' && (
            <div role="alert" className="flex flex-col items-start gap-3 px-4 py-10 md:px-10">
              <CloudOff aria-hidden="true" className="size-6 text-fg-faint" />
              <h1 className="font-label text-24 leading-tight font-bold">Couldn't load this squad</h1>
              <p className="max-w-[60ch] text-fg-sub">{state.message}</p>
              {onRetry && (
                <Button variant="outline" onClick={onRetry}>
                  Try again
                </Button>
              )}
            </div>
          )}

          {data && squad && look && (
            <>
              {/* Hero band (Decisions 2–5, 13, 14; look D1 D, D2 B, D3 C, D4 A) */}
              <section
                aria-label={displayName}
                data-enter=""
                data-splash-header=""
                className={cn(
                  'relative isolate min-w-0 px-4 py-5 seam-b md:px-10 md:py-8',
                  isOwner && onUpdate && 'max-md:pb-14',
                  themeChip && 'max-md:pt-11',
                )}
                style={heroStyle}
              >
                {look.splash ? (
                  <SplashBand
                    championId={look.splash.championId}
                    skinNum={look.splash.skinNum}
                    position={`50% ${look.splash.focusY ?? SPLASH_FOCUS_Y}%`}
                    duotone
                    motif={look.textureStrength / 100}
                  />
                ) : (
                  <MotifLayer strength={look.textureStrength / 100} />
                )}
                {themeChip && <ThemeChip theme={look.theme} />}
                {isOwner && onUpdate && <EditLookChip onClick={() => setEditingLook(true)} dot={!hasLook(squad)} />}
                <div className="flex flex-wrap items-start gap-3.5">
                  <SquadIcon icon={displayIcon} name={displayName} size={64} framed />
                  <div className="min-w-[200px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SquadTag tag={look.tag} solid />
                      <h1 className="min-w-0 font-label text-30 leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-40">
                        {displayName}
                      </h1>
                    </div>
                    <div className="mt-1 text-13 text-fg-sub">
                      {regionOf(squad.platform)} · {displayMemberCount} members · by {squad.ownerName}
                      {data.lastRefreshedAt ? ` · updated ${ago(data.lastRefreshedAt, data.asOf)}` : ''}
                    </div>
                    {displayTagline && <p className="mt-1 max-w-[60ch] text-13 text-fg-faint">{displayTagline}</p>}
                  </div>

                  {/* Header actions (Decision 14); room under the visitor theme chip on desktop */}
                  <div className={cn('flex flex-wrap items-center gap-2', themeChip && 'md:pt-7')}>
                    {onRefresh && (
                      <Button size="sm" onClick={onRefresh} disabled={isRefreshing}>
                        <RefreshCw aria-hidden="true" className={cn(isRefreshing && 'animate-spin')} />
                        {isRefreshing ? 'Updating…' : 'Update all'}
                      </Button>
                    )}
                    {(data.viewerRole === 'owner' || data.viewerRole === 'member') && (
                      <DropdownMenu.Root modal={false}>
                        <DropdownMenu.Trigger asChild>
                          <Button variant="outline" size="sm" aria-label="Squad actions" className="px-2">
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            sideOffset={4}
                            className="z-50 min-w-44 rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
                          >
                            {data.viewerRole === 'owner' && onUpdate && (
                              <DropdownMenu.Item
                                onSelect={() => setEditing(true)}
                                className="flex cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-13 text-fg outline-none data-[highlighted]:bg-seam"
                              >
                                <Pencil aria-hidden="true" className="size-4 text-fg-faint" />
                                Edit squad
                              </DropdownMenu.Item>
                            )}
                            {data.viewerRole === 'owner' && onDelete && (
                              <DropdownMenu.Item
                                onSelect={() => setConfirmDelete(true)}
                                className="flex cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-13 text-loss outline-none data-[highlighted]:bg-seam"
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Delete squad
                              </DropdownMenu.Item>
                            )}
                            {data.viewerRole === 'member' && onLeave && (
                              <DropdownMenu.Item
                                onSelect={() => setConfirmLeave(true)}
                                className="flex cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-13 text-loss outline-none data-[highlighted]:bg-seam"
                              >
                                <LogOut aria-hidden="true" className="size-4" />
                                Leave squad
                              </DropdownMenu.Item>
                            )}
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    )}
                  </div>
                </div>

                {/* Cheeky lead line */}
                <p className="mt-2.5 text-16 text-fg">{heroLine}</p>

                {/* 4 Hero Figures (Decision 2C + 3B + 13C), + Signature picks as a 5th (D3 C) */}
                <div
                  className={cn(
                    'mt-3 grid grid-cols-2 gap-4',
                    signature.length > 0 ? 'md:grid-cols-5' : 'md:grid-cols-4',
                  )}
                >
                  <div>
                    <div className="label-caps text-11 text-fg-faint">Games</div>
                    <div className="font-label text-30 leading-[1.05] font-bold">
                      <CountUp value={String(data.totals.games)} ms={600} />
                    </div>
                    {data.totals.remakes > 0 && (
                      <div className="text-12 text-fg-faint">
                        {data.totals.remakes} {data.totals.remakes === 1 ? 'remake' : 'remakes'} excluded
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="label-caps text-11 text-fg-faint">Record</div>
                    <div className="font-label text-30 leading-[1.05] font-bold">
                      {data.totals.games === 0 ? (
                        <span className="text-fg-faint">–</span>
                      ) : (
                        <>
                          <span className="text-win">
                            <CountUp value={String(data.totals.wins)} ms={600} />
                          </span>
                          –
                          <span className="text-loss">
                            <CountUp value={String(data.totals.losses)} ms={600} />
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="label-caps text-11 text-fg-faint">Win rate</div>
                    <div
                      className={cn(
                        'font-label text-30 leading-[1.05] font-bold',
                        data.totals.games < 10 && 'text-fg-faint',
                      )}
                    >
                      {data.totals.winRate == null ? (
                        '–'
                      ) : (
                        <CountUp value={`${Math.round(data.totals.winRate)}%`} ms={600} />
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="label-caps text-11 text-fg-faint">Best pair</div>
                    <div
                      className={cn(
                        'font-label text-30 leading-[1.05] font-bold',
                        (!bestPair || bestPair.games < 10) && 'text-fg-faint',
                      )}
                    >
                      {bestPair ? <CountUp value={`${Math.round(bestPair.winRate)}%`} ms={600} /> : '–'}
                    </div>
                    {bestPair && (
                      <div className="truncate text-12 text-fg-faint">
                        {bestPair.members[0].gameName} + {bestPair.members[1].gameName}
                      </div>
                    )}
                  </div>
                  {signature.length > 0 && (
                    <div>
                      <div className="label-caps text-11 text-fg-faint">Signature picks</div>
                      <ul className="mt-1.5 flex flex-col gap-1">
                        {signature.map((id) => {
                          const name = championName(champions, id)
                          return (
                            <li key={id}>
                              <AppLink
                                href={champHref(id)}
                                onNavigate={onNavigate}
                                className="flex min-w-0 items-center gap-1.5 text-12 text-fg hover:underline max-md:min-h-11"
                              >
                                <ChampionIcon championId={id} name={name} size={20} className="rounded-fc" />
                                <span className="truncate">{name}</span>
                              </AppLink>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Filters in hero after seam (Decisions 4 & 5) */}
                <div
                  className={cn(
                    'mt-3.5 flex flex-wrap items-center gap-2.5 pt-3 seam-t',
                    isOwner && onUpdate && 'md:pr-32',
                  )}
                >
                  <LineupFilter members={squad.members} filters={filters} onChange={patchFilters} />
                  {queueOptions.length > 1 && (
                    <Segmented
                      label="Queue"
                      value={filters.q}
                      options={queueOptions}
                      onChange={(q) => patchFilters({ q })}
                    />
                  )}
                  <FilterSelect
                    label="Season"
                    value={filters.season}
                    options={SEASON_OPTIONS}
                    onChange={(season) => patchFilters({ season })}
                  />
                  {(look.defaultQueue || look.defaultSeason || look.defaultMin) && (
                    <span className="text-11 text-fg-faint">
                      · Default preset: {queueFilterLabel[look.defaultQueue ?? 'ALL']} ·{' '}
                      {look.defaultSeason === 'this'
                        ? 'This season'
                        : look.defaultSeason === 'last'
                          ? 'Last season'
                          : 'This + last'}{' '}
                      ·{' '}
                      {look.defaultMin && look.defaultMin >= squad.members.length
                        ? `All ${squad.members.length}`
                        : `${look.defaultMin ?? 2}+ members`}
                    </span>
                  )}
                </div>
              </section>

              <div className="grid gap-5 px-4 py-4 md:px-10 md:py-6">
                {/* Empty state (Decision 15) vs full content */}
                {data.totals.games === 0 ? (
                  <Panel title="Squad stats">
                    <div className="px-4 py-7 text-center">
                      <h3 className="font-label text-20 font-bold text-fg">
                        {hasActiveFilters ? 'No games match these filters' : 'No games together yet'}
                      </h3>
                      <p className="mx-auto mt-1.5 mb-4 max-w-[46ch] text-14 text-fg-sub">
                        {hasActiveFilters
                          ? 'Try widening the lineup, queue or season filter to see the rest of your games together.'
                          : 'We found nothing with 2+ of you on the same team in this or last season. Go queue, then hit Update all.'}
                      </p>
                      {hasActiveFilters ? (
                        <Button
                          variant="outline"
                          onClick={() =>
                            onFiltersChange({ with: [], exact: false, min: undefined, q: 'ALL', season: 'all' })
                          }
                        >
                          Reset filters
                        </Button>
                      ) : (
                        onRefresh && (
                          <Button onClick={onRefresh} disabled={isRefreshing}>
                            <RefreshCw aria-hidden="true" className={cn(isRefreshing && 'animate-spin')} />
                            {isRefreshing ? 'Updating…' : 'Update all'}
                          </Button>
                        )
                      )}
                    </div>
                  </Panel>
                ) : (
                  /* Decision 1: Sticky roster sidebar at lg+, one scroll below lg */
                  <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5">
                    <aside className="max-lg:hidden lg:sticky lg:top-[calc(var(--nav-h)+1rem)]">
                      <RosterPanel platform={squad.platform} members={data.members} onNavigate={onNavigate} />
                    </aside>

                    <div className="grid min-w-0 gap-4 lg:gap-5">
                      {/* Decision 6 & 7: Pairs ranked list with bars */}
                      <PairsPanel
                        pairs={data.pairs}
                        showAll={showAllPairs}
                        onShowAll={() => setShowAllPairs(true)}
                        onSelectPair={(aSlug, bSlug) =>
                          patchFilters({ with: [aSlug, bSlug], exact: false, min: undefined })
                        }
                      />

                      {/* Decision 8 & 9: Members table */}
                      <MembersTable platform={squad.platform} members={data.members} onNavigate={onNavigate} />

                      {/* Decision 10: Lineups + Modes side by side */}
                      <div className="grid gap-4 md:grid-cols-2">
                        <Panel title="Lineups" aside={`${data.lineups.length} combos`}>
                          {data.lineups.length === 0 ? (
                            <p className="p-4 text-13 text-fg-faint">No lineups recorded.</p>
                          ) : (
                            <>
                              <ul>
                                {(showAllLineups ? data.lineups : data.lineups.slice(0, 6)).map((lu, i) => {
                                  const label = lu.isEveryone
                                    ? 'Everyone'
                                    : lu.members.map((m) => m.gameName).join(' + ')
                                  return (
                                    <li
                                      key={lu.members.map((m) => m.riotIdKey).join(',')}
                                      className={cn(i > 0 && 'seam-t')}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          patchFilters({
                                            with: lu.members.map((m) => m.slug),
                                            exact: true,
                                            min: undefined,
                                          })
                                        }
                                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-raised-2"
                                      >
                                        <span className="flex shrink-0 items-center" aria-hidden="true">
                                          {lu.members.slice(0, 5).map((m, idx) => (
                                            <span
                                              key={m.riotIdKey}
                                              className={cn(
                                                'inline-flex rounded-full ring-2 ring-raised',
                                                idx > 0 && '-ml-1.5',
                                              )}
                                            >
                                              <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={24} />
                                            </span>
                                          ))}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate text-13 font-medium text-fg">
                                          {label}
                                        </span>
                                        <span className="shrink-0 text-12 text-fg-faint max-sm:hidden">
                                          {lu.games} {lu.games === 1 ? 'game' : 'games'}
                                        </span>
                                        <SquadWinRate wins={lu.wins} losses={lu.losses} games={lu.games} />
                                      </button>
                                    </li>
                                  )
                                })}
                              </ul>
                              {!showAllLineups && data.lineups.length > 6 && (
                                <button
                                  type="button"
                                  onClick={() => setShowAllLineups(true)}
                                  className="w-full cursor-pointer bg-raised-2 px-4 py-2.5 text-center text-12 text-fg-sub seam-t transition-colors duration-150 hover:bg-seam/50 hover:text-fg"
                                >
                                  Show all {data.lineups.length} lineups
                                </button>
                              )}
                            </>
                          )}
                        </Panel>

                        <Panel title="Modes" aside="games together">
                          {data.modes.length === 0 ? (
                            <p className="p-4 text-13 text-fg-faint">No mode breakdown yet.</p>
                          ) : (
                            <ul>
                              {data.modes.map((m, i) => (
                                <li
                                  key={m.queue}
                                  className={cn('flex items-center gap-2.5 px-4 py-2.5', i > 0 && 'seam-t')}
                                >
                                  <span className="min-w-0 flex-1 truncate text-13 font-semibold text-fg">
                                    {queueFilterLabel[m.queue]}
                                  </span>
                                  <span className="shrink-0 text-12 text-fg-faint">
                                    {m.games} {m.games === 1 ? 'game' : 'games'}
                                  </span>
                                  <SquadWinRate wins={m.wins} losses={m.losses} games={m.games} />
                                </li>
                              ))}
                            </ul>
                          )}
                        </Panel>
                      </div>

                      {/* Decision 11: Best combos + Toughest enemies side by side */}
                      <div className="grid gap-4 md:grid-cols-2">
                        <Panel title="Best combos">
                          {data.combos.length === 0 ? (
                            <p className="p-4 text-13 text-fg-faint">Not enough games for champion combos yet.</p>
                          ) : (
                            <ul>
                              {data.combos.slice(0, 6).map((c, i) => (
                                <li
                                  key={`${c.champions[0].championId}+${c.champions[1].championId}`}
                                  className={cn('flex items-center gap-2.5 px-4 py-2.5', i > 0 && 'seam-t')}
                                >
                                  <span className="flex shrink-0 items-center gap-0.5">
                                    <ChampionIcon
                                      championId={c.champions[0].championId}
                                      name={c.champions[0].championName}
                                      size={26}
                                    />
                                    <ChampionIcon
                                      championId={c.champions[1].championId}
                                      name={c.champions[1].championName}
                                      size={26}
                                    />
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-13 font-semibold text-fg">
                                    {c.champions[0].championName} + {c.champions[1].championName}
                                  </span>
                                  <SquadWinRate wins={c.wins} losses={c.losses} games={c.games} bar={false} />
                                </li>
                              ))}
                            </ul>
                          )}
                        </Panel>

                        <Panel title="Toughest enemies" aside="faced 3+ times">
                          {data.enemies.length === 0 ? (
                            <p className="p-4 text-13 text-fg-faint">No enemy champion faced 3+ times yet.</p>
                          ) : (
                            <ul>
                              {data.enemies.slice(0, 6).map((e, i) => (
                                <li
                                  key={e.championId}
                                  className={cn('flex items-center gap-2.5 px-4 py-2.5', i > 0 && 'seam-t')}
                                >
                                  <ChampionIcon championId={e.championId} name={e.championName} size={28} />
                                  <span className="min-w-0 flex-1 truncate text-13 font-semibold text-fg">
                                    vs {e.championName}
                                  </span>
                                  <span className="shrink-0 text-12 text-fg-faint">{e.games}</span>
                                  <SquadWinRate wins={e.wins} losses={e.losses} games={e.games} bar={false} />
                                </li>
                              ))}
                            </ul>
                          )}
                        </Panel>
                      </div>

                      {/* Decision 12: Recent games match rows */}
                      <RecentGamesPanel
                        platform={squad.platform}
                        games={data.recent}
                        asOf={data.asOf}
                        shown={recentShown}
                        onShowMore={() => setRecentShown((n) => n + PAGE_SIZE)}
                        loadMatchDetail={loadMatchDetail}
                        onNavigate={onNavigate}
                      />
                    </div>
                  </div>
                )}

                <p className="mt-2 text-center text-12 text-fg-faint">
                  Read from {data.totals.games} stored games together ·{' '}
                  {filters.season === 'this'
                    ? 'this season'
                    : filters.season === 'last'
                      ? 'last season'
                      : 'this + last season'}
                </p>
              </div>
            </>
          )}
        </main>

        {/* Edit drawer (owner only) */}
        {squad && onUpdate && (
          <SquadEditor
            open={editing}
            onClose={() => setEditing(false)}
            mode="edit"
            initial={squad}
            autoRoles={autoRolesMap}
            onDraftChange={setDraftPreview}
            loadSuggestions={loadSuggestions}
            onDelete={onDelete}
            onSave={async (payload) => {
              if (payload.mode !== 'edit') return { ok: false, code: 'bad' }
              return onUpdate(payload.id, payload.patch)
            }}
          />
        )}

        {/* Edit look drawer (owner only, D4 A) */}
        {squad && onUpdate && isOwner && (
          <SquadLookDrawer
            open={editingLook}
            onClose={() => setEditingLook(false)}
            squad={squad}
            mostPlayed={mostPlayed}
            onDraftChange={setLookDraft}
            onSave={(patch) => onUpdate(squad.id, patch)}
          />
        )}

        {/* Delete confirmation (from header ⋯ menu) */}
        {squad && onDelete && (
          <AppDialog
            open={confirmDelete}
            onOpenChange={(o) => !o && setConfirmDelete(false)}
            title={`Delete ${squad.name}?`}
            description="Deleting removes the squad and its link. Members' profiles stay."
          >
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} disabled={busyAction}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleConfirmDelete()} disabled={busyAction}>
                {busyAction ? 'Deleting…' : 'Delete squad'}
              </Button>
            </div>
          </AppDialog>
        )}

        {/* Leave confirmation (member) */}
        {squad && onLeave && (
          <AppDialog
            open={confirmLeave}
            onOpenChange={(o) => !o && setConfirmLeave(false)}
            title={`Leave ${squad.name}?`}
            description="Removes your linked account from this squad. The owner can re-add you later."
          >
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmLeave(false)} disabled={busyAction}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleConfirmLeave()} disabled={busyAction}>
                {busyAction ? 'Leaving…' : 'Leave squad'}
              </Button>
            </div>
          </AppDialog>
        )}
      </div>
    </NavigateContext>
  )
}

function RosterPanel({
  platform,
  members,
  onNavigate,
}: {
  platform: Platform
  members: readonly SquadMemberStats[]
  onNavigate?: Navigate | undefined
}) {
  return (
    <Panel title="Roster" aside={`${members.length} members`}>
      <ul>
        {members.map((m, i) => {
          const shownRole = m.setRole ?? m.autoRole
          return (
            <li key={m.riotIdKey} className={cn(i > 0 && 'seam-t')}>
              <AppLink
                href={profileHref(platform, { gameName: m.gameName, tagLine: m.tagLine })}
                onNavigate={onNavigate}
                className="flex items-center gap-2.5 px-4 py-2.5 transition-colors duration-150 hover:bg-raised-2"
              >
                <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-13">
                    <span className="font-semibold text-fg">{m.gameName}</span>
                    <span className="text-fg-faint">#{m.tagLine}</span>
                  </span>
                  <span className="block label-caps text-11 text-fg-sub">{shownRole ? roleLabel[shownRole] : '–'}</span>
                </span>
                <SquadWinRate wins={m.wins} losses={m.losses} games={m.games} bar={false} />
              </AppLink>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function PairsPanel({
  pairs,
  showAll,
  onShowAll,
  onSelectPair,
}: {
  pairs: SquadPageData['pairs']
  showAll: boolean
  onShowAll: () => void
  onSelectPair: (aSlug: string, bSlug: string) => void
}) {
  const shown = showAll ? pairs : pairs.slice(0, 6)
  const aside = `${pairs.length} ${pairs.length === 1 ? 'pair' : 'pairs'} · best needs 3+ games`

  return (
    <Panel title="Pairs" aside={aside}>
      {pairs.length === 0 ? (
        <p className="p-4 text-13 text-fg-faint">No pair stats yet.</p>
      ) : (
        <>
          <ul>
            {shown.map((pair, i) => {
              const [a, b] = pair.members
              return (
                <li key={`${a.riotIdKey}+${b.riotIdKey}`} className={cn(i > 0 && 'seam-t')}>
                  <button
                    type="button"
                    onClick={() => onSelectPair(a.slug, b.slug)}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-raised-2"
                  >
                    {pair.best ? (
                      <span
                        title="Best pair, 3+ games"
                        className="inline-flex h-[22px] w-[34px] shrink-0 items-center justify-center rounded-[3px] bg-seam text-11 font-semibold text-fg"
                      >
                        Best
                      </span>
                    ) : (
                      <span className="w-[34px] shrink-0 text-center text-12 text-fg-faint">{i + 1}</span>
                    )}
                    <span className="flex shrink-0 items-center" aria-hidden="true">
                      <span className="inline-flex rounded-full ring-2 ring-raised">
                        <PlayerIcon iconId={a.profileIconId} name={a.gameName} size={26} />
                      </span>
                      <span className="-ml-1.5 inline-flex rounded-full ring-2 ring-raised">
                        <PlayerIcon iconId={b.profileIconId} name={b.gameName} size={26} />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-13 font-semibold text-fg">
                      {a.gameName} + {b.gameName}
                    </span>
                    <span className="shrink-0 text-12 text-fg-faint max-sm:hidden">
                      {pair.games} {pair.games === 1 ? 'game' : 'games'}
                    </span>
                    <SquadWinRate wins={pair.wins} losses={pair.losses} games={pair.games} />
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-faint" />
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="bg-raised-2 px-4 py-2 text-12 text-fg-faint seam-t">
            Tap a pair to filter the whole page to it
          </div>
          {!showAll && pairs.length > 6 && (
            <button
              type="button"
              onClick={onShowAll}
              className="w-full cursor-pointer bg-raised-2 px-4 py-2.5 text-center text-12 text-fg-sub seam-t transition-colors duration-150 hover:bg-seam/50 hover:text-fg"
            >
              Show all {pairs.length} pairs
            </button>
          )}
        </>
      )}
    </Panel>
  )
}

function MembersTable({
  platform,
  members,
  onNavigate,
}: {
  platform: Platform
  members: readonly SquadMemberStats[]
  onNavigate?: Navigate | undefined
}) {
  return (
    <Panel title="Members" aside={`${members.length} members · games together`}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-13">
          <thead>
            <tr className="seam-b">
              <th className="px-3 py-2 text-left label-caps text-11 text-fg-faint">Player</th>
              <th className="px-3 py-2 text-left label-caps text-11 text-fg-faint">Role</th>
              <th className="px-3 py-2 text-right label-caps text-11 text-fg-faint">Games</th>
              <th className="px-3 py-2 text-left label-caps text-11 text-fg-faint">Win rate</th>
              <th className="px-3 py-2 text-left label-caps text-11 text-fg-faint max-sm:hidden">KDA</th>
              <th className="px-3 py-2 text-left label-caps text-11 text-fg-faint max-sm:hidden">Champions</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m, i) => {
              const displayRole = m.setRole ?? m.autoRole
              const roleDiffers = m.setRole != null && m.autoRole != null && m.setRole !== m.autoRole
              return (
                <tr key={m.riotIdKey} className={cn(i > 0 && 'seam-t')}>
                  <td className="px-3 py-2">
                    <AppLink
                      href={profileHref(platform, { gameName: m.gameName, tagLine: m.tagLine })}
                      onNavigate={onNavigate}
                      className="inline-flex max-w-[180px] items-center gap-2 hover:text-accent"
                    >
                      <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={26} />
                      <span className="truncate">
                        <span className="font-semibold text-fg">{m.gameName}</span>
                        <span className="text-fg-faint">#{m.tagLine}</span>
                      </span>
                    </AppLink>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="label-caps text-11 text-fg-sub">{displayRole ? roleLabel[displayRole] : '–'}</span>
                    {roleDiffers && m.autoRole && (
                      <span
                        title={`Plays ${roleLabel[m.autoRole]} most in games together`}
                        className="ml-1.5 inline-flex h-[18px] items-center rounded-[3px] bg-warn/14 px-1.5 text-11 font-semibold text-warn"
                      >
                        Plays {roleLabel[m.autoRole]}
                      </span>
                    )}
                  </td>
                  <td className={cn('px-3 py-2 text-right', m.games < 10 && 'text-fg-faint')}>{m.games}</td>
                  <td className="px-3 py-2">
                    <SquadWinRate wins={m.wins} losses={m.losses} games={m.games} hideBarOnPhone />
                  </td>
                  <td className="px-3 py-2 max-sm:hidden">{m.games > 0 ? m.kda.toFixed(1) : '–'}</td>
                  <td className="px-3 py-2 max-sm:hidden">
                    <span className="flex items-center gap-1">
                      {m.topChamps.map((c) => (
                        <ChampionIcon key={c.championId} championId={c.championId} name={c.championName} size={24} />
                      ))}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

const laneColumn: Record<Role, string> = {
  TOP: '@2xl:col-start-1',
  JUNGLE: '@2xl:col-start-2',
  MIDDLE: '@2xl:col-start-3',
  BOTTOM: '@2xl:col-start-4',
  UTILITY: '@2xl:col-start-5',
}

function RecentGamesPanel({
  platform,
  games,
  asOf,
  shown,
  onShowMore,
  loadMatchDetail,
  onNavigate,
}: {
  platform: Platform
  games: readonly SquadRecentGame[]
  asOf: string
  shown: number
  onShowMore: () => void
  loadMatchDetail?: LoadSquadMatchDetail | undefined
  onNavigate?: Navigate | undefined
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [details, setDetails] = useState<Record<string, MatchDetail | null | 'loading'>>({})

  const visible = games.slice(0, shown)
  const remaining = Math.max(0, games.length - visible.length)

  const toggle = (g: SquadRecentGame) => {
    if (openId === g.matchId) {
      setOpenId(null)
      return
    }
    setOpenId(g.matchId)
    if (!loadMatchDetail || details[g.matchId] !== undefined) return
    setDetails((d) => ({ ...d, [g.matchId]: 'loading' }))
    loadMatchDetail(platform, g.firstMemberRiotId, g.matchId).then(
      (res) => setDetails((d) => ({ ...d, [g.matchId]: res })),
      () => setDetails((d) => ({ ...d, [g.matchId]: null })),
    )
  }

  return (
    <Panel title="Recent games together" aside={games.length > 0 ? `${games.length} games` : undefined}>
      {games.length === 0 ? (
        <p className="p-4 text-13 text-fg-faint">No recent games together.</p>
      ) : (
        <>
          <ul className="@container">
            {visible.map((g, i) => {
              const isOpen = openId === g.matchId
              const resultKind = g.remake ? 'REMAKE' : g.win ? 'WIN' : 'LOSS'
              const detail = details[g.matchId]
              const lanes = g.members.map((m) => m.role)
              const alignLanes = !lanes.includes(null) && new Set(lanes).size === lanes.length
              const ranked = g.queue === 'RANKED_SOLO' || g.queue === 'RANKED_FLEX'

              return (
                <li key={g.matchId} className={cn(i > 0 && 'seam-t')}>
                  <button
                    type="button"
                    aria-expanded={loadMatchDetail ? isOpen : undefined}
                    onClick={() => loadMatchDetail && toggle(g)}
                    className={cn(
                      'flex w-full flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 text-left transition-colors duration-150',
                      loadMatchDetail && 'cursor-pointer',
                      resultKind === 'WIN' && 'bg-win/6 hover:bg-win/10',
                      resultKind === 'LOSS' && 'bg-loss/6 hover:bg-loss/10',
                      resultKind === 'REMAKE' && 'hover:bg-raised-2',
                    )}
                  >
                    <div className="flex shrink-0 items-center gap-2">
                      <ResultMark result={resultKind} />
                      <div className="min-w-28 leading-tight">
                        <div
                          className={cn(
                            'label-caps text-12 font-bold',
                            resultKind === 'WIN' && 'text-win',
                            resultKind === 'LOSS' && 'text-loss',
                            resultKind === 'REMAKE' && 'text-fg-faint',
                          )}
                        >
                          {g.remake ? 'Remake' : g.win ? 'Win' : 'Loss'}
                        </div>
                        <div className="whitespace-nowrap label-caps text-11 text-fg-sub">
                          {ranked && 'Ranked '}
                          {queueLabel[g.queue]}
                        </div>
                      </div>
                    </div>

                    <div className="order-last grid min-w-0 basis-full grid-cols-2 gap-x-2 gap-y-3 @md:grid-cols-3 @2xl:grid-cols-5 @4xl:order-none @4xl:flex-1">
                      {g.members.map((m) => (
                        <span
                          key={m.riotIdKey}
                          className={cn('flex min-w-0 items-center gap-2', alignLanes && m.role && laneColumn[m.role])}
                          title={m.gameName}
                        >
                          <ChampionIcon championId={m.championId} name={m.championName} size={32} />
                          <span className="grid min-w-0 gap-0.5 leading-tight">
                            {m.role && (
                              <span className="flex items-center gap-1 label-caps text-11 text-fg-sub">
                                <RoleIcon role={m.role} />
                                {m.role === 'BOTTOM' ? 'Bot' : roleLabel[m.role]}
                              </span>
                            )}
                            <span className="truncate text-14 font-semibold text-fg">{m.gameName}</span>
                            <span className="text-13 text-fg-sub">
                              {m.kills}/{m.deaths}/{m.assists}
                            </span>
                          </span>
                        </span>
                      ))}
                    </div>

                    <div className="ml-auto flex shrink-0 items-center gap-2 text-12 text-fg-faint">
                      <span>
                        {duration(g.durationSec)} · {ago(g.startedAt, asOf)}
                      </span>
                      {loadMatchDetail &&
                        (isOpen ? (
                          <ChevronUp aria-hidden="true" className="size-4" />
                        ) : (
                          <ChevronDown aria-hidden="true" className="size-4" />
                        ))}
                    </div>
                  </button>

                  {isOpen && loadMatchDetail && (
                    <div className="bg-raised-2 seam-t">
                      {detail === 'loading' || detail === undefined ? (
                        <Skeleton className="m-4 h-80" />
                      ) : detail === null ? (
                        <p className="p-4 text-13 text-fg-faint">Match scoreboard isn't stored for this game.</p>
                      ) : (
                        <Scoreboard
                          squad
                          className="p-4"
                          sr={isSummonersRiftQueue(g.queue)}
                          detail={detail}
                          onNavigate={onNavigate}
                          onOpenProfile={(id) => onNavigate?.(profileHref(platform, id))}
                        />
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {remaining > 0 && (
            <button
              type="button"
              onClick={onShowMore}
              className="w-full cursor-pointer bg-raised-2 px-4 py-2.5 text-center text-12 font-medium text-fg-sub seam-t transition-colors duration-150 hover:bg-seam/50 hover:text-fg"
            >
              Show {Math.min(PAGE_SIZE, remaining)} more
            </button>
          )}
        </>
      )}
    </Panel>
  )
}

/** A panel of `rows` avatar + text rows: the loading stand-in for the squad's list panels. */
function RowsPanel({ title, rows }: { title: string; rows: number }) {
  return (
    <Panel title={title} busy>
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
          <li key={i} className="flex items-center gap-2.5 px-4 py-2.5 not-first:seam-t">
            <Skeleton className="size-7 shrink-0 rounded-fc" />
            <span className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-2.5 w-1/4" />
            </span>
            <Skeleton className="h-3.5 w-16" />
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** Loading: the hero band (icon, name, lead line, the four figures, filters) and the roster + panels grid. */
function SquadPageSkeleton() {
  return (
    <div aria-busy="true">
      <section aria-hidden="true" className="px-4 py-5 seam-b md:px-10 md:py-8">
        <div className="flex items-start gap-3.5">
          <Skeleton className="size-16 shrink-0 rounded-fc" />
          <div className="flex-1">
            <Skeleton className="h-[29px] w-56 md:h-[38px] md:w-72" />
            <Skeleton className="mt-2 h-3 w-64 max-w-full" />
          </div>
        </div>
        <Skeleton className="mt-3.5 h-4 w-96 max-w-full" />
        <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
          {['Games', 'Record', 'Win rate', 'Best pair'].map((l) => (
            <div key={l}>
              <div className="label-caps text-11 text-fg-faint">{l}</div>
              <Skeleton className="mt-1 h-7 w-20" />
            </div>
          ))}
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5 pt-3 seam-t">
          <Skeleton className="h-8 w-36 rounded-fc" />
          <Skeleton className="h-8 w-64 rounded-fc" />
          <Skeleton className="h-8 w-32 rounded-fc" />
        </div>
      </section>
      <div className="grid items-start gap-4 px-4 py-4 md:px-10 md:py-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5">
        <div className="max-lg:hidden">
          <RowsPanel title="Roster" rows={5} />
        </div>
        <div className="grid min-w-0 gap-4 lg:gap-5">
          <RowsPanel title="Pairs" rows={4} />
          <RowsPanel title="Members" rows={5} />
          <div className="grid gap-4 md:grid-cols-2">
            <RowsPanel title="Lineups" rows={3} />
            <RowsPanel title="Modes" rows={3} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <RowsPanel title="Best combos" rows={3} />
            <RowsPanel title="Toughest enemies" rows={3} />
          </div>
          <RowsPanel title="Recent games together" rows={5} />
        </div>
      </div>
    </div>
  )
}

// Re-export helper type for callers
export type { SquadInput, SquadPatch }
