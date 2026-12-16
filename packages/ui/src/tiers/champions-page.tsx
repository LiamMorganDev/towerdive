import { type TierRoleFilter, type TierRow, tierRoleFilterSchema } from '@towerdive/shared'
import { useState } from 'react'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ROLE_ORDER, roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { StatsMessage } from '../stats/page-shell.tsx'
import {
  AppLink,
  BRACKET_LABEL,
  champHref,
  type Navigate,
  REGION_LABEL,
  Segmented,
  TierChip,
  winPct,
} from './parts.tsx'
import type { TierListState } from './tier-list-page.tsx'

export type ChampionsSort = 'tier' | 'win' | 'az'
export type ChampionsFilters = { role: TierRoleFilter; sort: ChampionsSort }

/** `?role=&sort=` → filters; anything missing or invalid falls back to All · Tier. */
export const parseChampionsFilters = (s: Record<string, unknown>): ChampionsFilters => ({
  role: tierRoleFilterSchema.catch('ALL').parse(String(s.role ?? '').toUpperCase()),
  sort: SORTS.find((x) => x.value === s.sort)?.value ?? 'tier',
})

export type ChampionsPageProps = {
  /** The tier list (every role) plus Data Dragon names; every champion in `names` gets a card under "All". */
  state: TierListState
  filters: ChampionsFilters
  onFilters: (f: Partial<ChampionsFilters>) => void
  pending?: boolean | undefined
  onRetry?: (() => void) | undefined
  onNavigate?: Navigate | undefined
}

const ROLES: { value: TierRoleFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  ...ROLE_ORDER.map((r) => ({ value: r, label: roleLabel[r] })),
]
const SORTS: { value: ChampionsSort; label: string }[] = [
  { value: 'tier', label: 'Tier' },
  { value: 'win', label: 'Win' },
  { value: 'az', label: 'A–Z' },
]
const TIER_ORDER = ['S+', 'S', 'A', 'B', 'C', 'D']

export type ChampionCard = { id: string; name: string; row: TierRow | null }

const wr = (r: TierRow | null) => (r?.games ? r.wins / r.games : -1)

/** One card per champion: under "All" each champion's most-played role (none stored = no stats, sorted last); under a role only champions with a row there. */
export function championCards(
  rows: TierRow[],
  names: Record<string, string>,
  f: ChampionsFilters,
  q: string,
): ChampionCard[] {
  const best = new Map<string, TierRow>()
  for (const r of rows) {
    if (f.role !== 'ALL' && r.role !== f.role) continue
    const had = best.get(r.championId)
    if (!had || r.games > had.games) best.set(r.championId, r)
  }
  const ids = f.role === 'ALL' ? Object.keys(names) : [...best.keys()]
  const needle = q.trim().toLowerCase()
  const cards = ids
    .map((id) => ({ id, name: names[id] ?? id, row: best.get(id) ?? null }))
    .filter((c) => !needle || c.name.toLowerCase().includes(needle))
  const az = (a: ChampionCard, b: ChampionCard) => a.name.localeCompare(b.name)
  const tier = (c: ChampionCard) => (c.row ? TIER_ORDER.indexOf(c.row.tier) : TIER_ORDER.length)
  const by: Record<ChampionsSort, (a: ChampionCard, b: ChampionCard) => number> = {
    az,
    tier: (a, b) => tier(a) - tier(b) || wr(b.row) - wr(a.row) || az(a, b),
    win: (a, b) => wr(b.row) - wr(a.row) || az(a, b),
  }
  return cards.sort(by[f.sort])
}

export function ChampionsPage(props: ChampionsPageProps) {
  const { state, filters, onFilters, onNavigate } = props
  const [q, setQ] = useState('')
  const meta = state.status === 'ready' ? state.res.meta : null
  return (
    <div className="min-h-dvh">
      <TopNav current="champions" onNavigate={onNavigate} />
      <main className="mx-auto flex min-w-0 max-w-[1440px] flex-col px-4 pt-4 md:px-10 md:pt-6">
        <header data-enter="">
          <h1 className="font-label text-30 leading-[1.05] font-bold">Champions</h1>
          <p className="mt-0.5 text-12 text-fg-faint">
            {meta?.patch
              ? `Ranked Solo/Duo · ${REGION_LABEL[meta.region]} ${BRACKET_LABEL[meta.bracket]} · patch ${meta.patch} · ${filters.role === 'ALL' ? 'each champion in its main role' : roleLabel[filters.role]}`
              : 'Every champion, with its tier and win rate'}
          </p>
        </header>
        <div
          data-sticky-filters
          className="sticky top-(--nav-h) z-10 -mx-4 mt-2.5 flex flex-wrap items-center gap-2 bg-ground px-4 py-2 md:-mx-10 md:px-10"
        >
          <Segmented label="Role" value={filters.role} options={ROLES} onChange={(role) => onFilters({ role })} />
          <Segmented label="Sort" value={filters.sort} options={SORTS} onChange={(sort) => onFilters({ sort })} />
          <label className="contents">
            <span className="sr-only">Filter champions</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter champions"
              className="h-8 w-[200px] rounded-fc bg-raised px-2.5 text-14 text-fg seam placeholder:text-fg-faint hover:border-seam-strong sm:ml-auto max-sm:w-full"
            />
          </label>
        </div>
        <div className="mt-2.5 mb-6">
          <Body {...props} q={q} />
        </div>
      </main>
    </div>
  )
}

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 md:gap-3'

function Body({ state, filters, pending, onRetry, onNavigate, q }: ChampionsPageProps & { q: string }) {
  if (state.status === 'loading' || pending)
    return (
      <div role="status" aria-busy="true" className={GRID}>
        <span className="sr-only">Loading champions</span>
        {Array.from({ length: 24 }, (_, i) => `tile-${i}`).map((k) => (
          <div
            key={k}
            aria-hidden="true"
            className="flex flex-col items-center gap-1 rounded-fc bg-raised px-1 py-2.5 seam"
          >
            <Skeleton className="size-14 rounded-[4px]" />
            <Skeleton className="mt-1 h-3.5 w-16" />
            <Skeleton className="mt-1 h-3 w-10" />
          </div>
        ))}
      </div>
    )
  if (state.status === 'error')
    return (
      <StatsMessage
        title="Couldn't load champions"
        body={state.message}
        action={onRetry && { label: 'Try again', onClick: onRetry }}
        error
      />
    )
  const cards = championCards(state.res.rows, state.names, filters, q)
  if (!cards.length)
    return (
      <StatsMessage
        title="No champions match"
        body={q ? `Nothing matches "${q}".` : 'No stored games for this role yet.'}
      />
    )
  return (
    <ul className={GRID}>
      {cards.map((c) => (
        <li key={c.id}>
          <AppLink
            href={champHref(c.id, c.row?.role)}
            onNavigate={onNavigate}
            className="relative flex h-full flex-col items-center gap-1 rounded-fc bg-raised px-1 py-2.5 seam transition-colors duration-150 hover:border-seam-strong"
          >
            <ChampionIcon championId={c.id} name={c.name} size={56} />
            {c.row && <TierChip tier={c.row.tier} className="absolute top-1.5 right-1.5 min-w-6" />}
            <span className="w-full truncate text-center text-13 font-semibold" title={c.name}>
              {c.name}
            </span>
            <span
              className={cn(
                'text-12',
                !c.row?.games ? 'text-fg-faint' : c.row.wins / c.row.games >= 0.5 ? 'text-win' : 'text-loss',
              )}
            >
              {c.row?.games ? winPct(c.row.wins, c.row.games) : 'No games'}
            </span>
          </AppLink>
        </li>
      ))}
    </ul>
  )
}
