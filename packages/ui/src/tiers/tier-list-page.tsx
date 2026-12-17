import type { TierBracket, TierRegion, TierRoleFilter, TierRow, TiersResponse, YouChampion } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Fragment, type ReactNode, useState } from 'react'
import { YouPromo } from '../account/you-promo.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ROLE_ORDER, roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { StatsMessage } from '../stats/page-shell.tsx'
import type { Me } from './me.ts'
import {
  AppLink,
  BRACKET_LABEL,
  champHref,
  compact,
  Delta,
  FilterSelect,
  type Navigate,
  REGION_LABEL,
  Segmented,
  TIER_LOW_SAMPLE,
  TierChip,
  WinRate,
  winPct,
} from './parts.tsx'

export type TierListSort = 'tier' | 'win' | 'games' | 'pick' | 'ban' | 'you'
export type TierListFilters = {
  role: TierRoleFilter
  bracket: TierBracket
  region: TierRegion
  /** Undefined = newest stored. */
  patch?: string | undefined
  sort: TierListSort
}
export type TierListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; res: TiersResponse; names: Record<string, string> }

export type TierListPageProps = {
  state: TierListState
  filters: TierListFilters
  onFilters: (f: Partial<TierListFilters>) => void
  /** Rows reloading for new filters: show skeleton rows. */
  pending?: boolean | undefined
  me: Me | null
  /** The player's own record per champion × role (client-side, needs `me`). */
  you: YouChampion[] | null
  onRetry?: (() => void) | undefined
  onNavigate?: Navigate | undefined
}

const SOURCE: Record<string, string> = { ugg: 'u.gg', opgg: 'op.gg', riot: 'Riot' }
const TIER_ORDER = ['S+', 'S', 'A', 'B', 'C', 'D']
const SORTS: { value: TierListSort; label: string }[] = [
  { value: 'tier', label: 'Tier' },
  { value: 'win', label: 'Win rate' },
  { value: 'pick', label: 'Pick rate' },
  { value: 'ban', label: 'Ban rate' },
  { value: 'games', label: 'Games' },
]
const ROLES: { value: TierRoleFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  ...ROLE_ORDER.map((r) => ({ value: r, label: roleLabel[r] })),
]

const wr = (r: { wins: number; games: number }) => (r.games ? r.wins / r.games : 0)
const low = (r: TierRow) => r.games < TIER_LOW_SAMPLE
const pctOf = (x: number | null) => (x === null ? '–' : `${(100 * x).toFixed(1)}%`)

function sortRows(rows: TierRow[], sort: TierListSort, you: (r: TierRow) => YouChampion | undefined): TierRow[] {
  const by: Record<TierListSort, (a: TierRow, b: TierRow) => number> = {
    tier: (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || wr(b) - wr(a),
    win: (a, b) => wr(b) - wr(a),
    games: (a, b) => b.games - a.games,
    pick: (a, b) => (b.pickRate ?? -1) - (a.pickRate ?? -1),
    ban: (a, b) => (b.banRate ?? -1) - (a.banRate ?? -1),
    you: (a, b) => (you(b)?.games ?? -1) - (you(a)?.games ?? -1) || wr(b) - wr(a),
  }
  return [...rows].sort(by[sort])
}

export function TierListPage(props: TierListPageProps) {
  const { state, filters, onFilters, me, onNavigate } = props
  const res = state.status === 'ready' ? state.res : null
  const patches = res?.meta.patches.length ? res.meta.patches : res?.meta.patch ? [res.meta.patch] : []
  const patch = res?.meta.patch ?? filters.patch
  return (
    <div className="min-h-dvh">
      <TopNav current="tiers" onNavigate={onNavigate} />
      <main className="mx-auto flex min-w-0 max-w-[1440px] flex-col px-4 pt-4 md:px-10 md:pt-6">
        <header data-enter="" className="mb-3">
          <h1 className="font-label text-30 leading-[1.05] font-bold">Tier list</h1>
          <p className="text-12 text-fg-faint">
            {res?.meta.patch ? (
              <>
                Ranked Solo/Duo · patch {res.meta.patch} · {compact(res.meta.games)} games
                {res.meta.sources.length > 0 &&
                  ` · merged from ${res.meta.sources.map((s) => SOURCE[s.source] ?? s.source).join(' + ')}`}
              </>
            ) : (
              'Ranked Solo/Duo · win, pick and ban rate per champion and role'
            )}
          </p>
        </header>
        {!me && <YouPromo className="mb-3" />}
        <div
          data-sticky-filters
          className="sticky top-(--nav-h) z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 bg-ground px-4 py-2 md:-mx-10 md:px-10"
        >
          <Segmented label="Role" value={filters.role} options={ROLES} onChange={(role) => onFilters({ role })} />
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Rank"
              value={filters.bracket}
              options={(Object.keys(BRACKET_LABEL) as TierBracket[]).map((b) => ({
                value: b,
                label: BRACKET_LABEL[b],
              }))}
              onChange={(bracket) => onFilters({ bracket })}
            />
            <FilterSelect
              label="Region"
              value={filters.region}
              options={(Object.keys(REGION_LABEL) as TierRegion[]).map((r) => ({ value: r, label: REGION_LABEL[r] }))}
              onChange={(region) => onFilters({ region })}
            />
            {patch && (
              <FilterSelect
                label="Patch"
                value={patch}
                options={patches.map((p) => ({ value: p, label: p }))}
                onChange={(p) => onFilters({ patch: p })}
              />
            )}
          </div>
        </div>
        <div className="mt-2.5 md:hidden">
          <FilterSelect
            label="Sort"
            value={filters.sort}
            options={me ? [...SORTS, { value: 'you', label: 'You' }] : SORTS}
            onChange={(sort) => onFilters({ sort })}
          />
        </div>
        <div className="mt-2.5 mb-6">
          <Body {...props} />
        </div>
      </main>
    </div>
  )
}

function Body({ state, filters, onFilters, pending, me, you, onRetry, onNavigate }: TierListPageProps) {
  if (state.status === 'loading' || pending) return <Skeletons all={filters.role === 'ALL'} showYou={!!me} />
  if (state.status === 'error')
    return (
      <StatsMessage
        title="Couldn't load the tier list"
        body={state.message}
        action={onRetry && { label: 'Try again', onClick: onRetry }}
        error
      />
    )
  const { res, names } = state
  if (res.meta.notFetched) {
    const what = `${REGION_LABEL[filters.region]} ${BRACKET_LABEL[filters.bracket]}`
    const at = res.meta.nextRunAt
      ? `about ${new Date(res.meta.nextRunAt).toISOString().slice(11, 16)} UTC`
      : 'in the next few minutes'
    const global = filters.region === 'GLOBAL' && filters.bracket === 'EMERALD_PLUS'
    return (
      <StatsMessage
        title={`${what} is still loading in`}
        body={
          global
            ? `The first pull runs ${at}. Check back then.`
            : `First pull runs tonight (${at}). Global has plenty of games in the meantime.`
        }
        action={
          global
            ? undefined
            : { label: 'Show Global', onClick: () => onFilters({ region: 'GLOBAL', bracket: 'EMERALD_PLUS' }) }
        }
      />
    )
  }
  const youOf = (r: TierRow) => you?.find((y) => y.championId === r.championId && y.role === r.role)
  const rows = sortRows(
    filters.role === 'ALL' ? res.rows : res.rows.filter((r) => r.role === filters.role),
    filters.sort,
    youOf,
  )
  const name = (id: string) => names[id] ?? id
  const ctx = { all: filters.role === 'ALL', showYou: !!me, youOf, name, onNavigate }
  return (
    <>
      <DesktopTable rows={rows} sort={filters.sort} onSort={(sort) => onFilters({ sort })} {...ctx} />
      <PhoneList rows={rows} {...ctx} />
    </>
  )
}

type Ctx = {
  all: boolean
  showYou: boolean
  youOf: (r: TierRow) => YouChampion | undefined
  name: (id: string) => string
  onNavigate?: Navigate | undefined
}

function ChampName({ r, ctx, size = 28 }: { r: TierRow; ctx: Ctx; size?: number }) {
  const n = ctx.name(r.championId)
  return (
    <span className="flex min-w-0 items-center gap-2">
      {/* The name beside it links too: keep the icon out of the tab order. */}
      <ChampionIcon
        championId={r.championId}
        name={n}
        size={size}
        link={{ href: champHref(r.championId, r.role), onNavigate: ctx.onNavigate, tabIndex: -1 }}
      />
      <span className="min-w-0">
        <AppLink
          href={champHref(r.championId, r.role)}
          onNavigate={ctx.onNavigate}
          title={n}
          className="block truncate font-semibold hover:underline"
        >
          {n}
        </AppLink>
        {ctx.all && <span className="block text-12 text-fg-faint">{roleLabel[r.role]}</span>}
      </span>
    </span>
  )
}

function YouCell({ r, y }: { r: TierRow; y: YouChampion | undefined }) {
  if (!y?.games) return <span className="text-fg-faint">–</span>
  const diff = Math.round(100 * (wr(y) - wr(r)))
  return (
    <span className="inline-block text-right leading-tight text-fg">
      <span className="inline-flex items-center gap-1.5">
        {winPct(y.wins, y.games, 0)} · {y.games}g
      </span>
      <span className={cn('block text-11', diff > 0 ? 'text-win' : diff < 0 ? 'text-loss' : 'text-fg-faint')}>
        {diff === 0 ? 'Same as avg' : `${diff > 0 ? '▲ +' : '▼ −'}${Math.abs(diff)} vs avg`}
      </span>
    </span>
  )
}

function Counters({ r, ctx }: { r: TierRow; ctx: Ctx }) {
  if (!r.counters.length) return <span className="text-fg-faint">None with enough games</span>
  return (
    <span className="inline-flex gap-2">
      {r.counters.map((c) => (
        <span key={c.championKey} className="grid justify-items-center">
          <ChampionIcon
            championId={c.championId}
            name={ctx.name(c.championId)}
            size={20}
            link={{
              href: champHref(c.championId, r.role),
              name: `vs ${ctx.name(c.championId)}`,
              onNavigate: ctx.onNavigate,
            }}
          />
          <span className={cn('text-11', wr(c) < 0.5 ? 'text-loss' : 'text-win')}>
            <span className="sr-only">{ctx.name(c.championId)}: </span>
            {winPct(c.wins, c.games, 0)}
          </span>
        </span>
      ))}
    </span>
  )
}

const HEAD = 'px-2 py-2 label-caps text-11 font-semibold text-fg-faint whitespace-nowrap seam-b'

function DesktopTable({
  rows,
  sort,
  onSort,
  ...ctx
}: Ctx & { rows: TierRow[]; sort: TierListSort; onSort: (s: TierListSort) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s)
      n.has(k) ? n.delete(k) : n.add(k)
      return n
    })
  const th = (label: string, key: TierListSort | null, className = 'text-right') => (
    <th scope="col" aria-sort={key && key === sort ? 'descending' : undefined} className={cn(HEAD, className)}>
      {key ? (
        <button
          type="button"
          onClick={() => onSort(key)}
          className={cn('cursor-pointer label-caps hover:text-fg', key === sort && 'text-fg')}
        >
          {label}
          {key === sort && <span aria-hidden="true"> ▼</span>}
        </button>
      ) : (
        label
      )}
    </th>
  )
  const cols = ctx.showYou ? 7 : 6
  return (
    <div className="overflow-hidden rounded-fc bg-raised seam max-md:hidden">
      <table className="w-full border-collapse text-14">
        <thead>
          <tr>
            {th('#', null, 'w-16 pl-4 text-left')}
            {th('Champion', null, 'text-left')}
            {th('Tier', 'tier', 'w-16 text-center')}
            {th('Win', 'win', 'w-32')}
            {th('Games', 'games', 'w-28')}
            {ctx.showYou && th('You', 'you', 'w-32')}
            <th className={cn(HEAD, 'w-10')}>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const k = `${r.championKey}-${r.role}`
            const isOpen = open.has(k)
            return (
              <Fragment key={k}>
                <tr
                  onClick={(e) => !(e.target as HTMLElement).closest('a,button') && toggle(k)}
                  className={cn(
                    'cursor-pointer transition-colors duration-150 hover:bg-raised-2 [&>td]:seam-b',
                    low(r) && 'text-fg-faint',
                  )}
                >
                  <td className="py-1.5 pr-2 pl-4 whitespace-nowrap">
                    {i + 1} <Delta value={r.rankDelta} className="text-12" />
                  </td>
                  <td className="max-w-0 px-2 py-1.5">
                    <ChampName r={r} ctx={ctx} />
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <TierChip tier={r.tier} />
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <WinRate wins={r.wins} games={r.games} />
                  </td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">{compact(r.games)}</td>
                  {ctx.showYou && (
                    <td className="bg-accent/[0.04] px-2 py-1.5 text-right">
                      <YouCell r={r} y={ctx.youOf(r)} />
                    </td>
                  )}
                  <td className="py-1.5 pr-3 text-right">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Hide' : 'Show'} pick, ban and counters for ${ctx.name(r.championId)}`}
                      onClick={() => toggle(k)}
                      className="grid size-7 cursor-pointer place-items-center rounded-[4px] text-fg-faint hover:bg-seam hover:text-fg"
                    >
                      <ChevronDown
                        aria-hidden="true"
                        className={cn('size-4 transition-transform duration-200', isOpen && 'rotate-180')}
                      />
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="[&>td]:seam-b">
                    <td colSpan={cols} className="bg-raised-2 px-4 py-2.5">
                      <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-12 text-fg-sub">
                        <Fact label="Pick">
                          <b className="font-semibold text-fg">{pctOf(r.pickRate)}</b>
                        </Fact>
                        <Fact label="Ban">
                          <b className="font-semibold text-fg">{pctOf(r.banRate)}</b>
                        </Fact>
                        <Fact label="Δ patch">
                          <Delta value={r.rankDelta} />
                        </Fact>
                        <Fact label="Counters">
                          <Counters r={r} ctx={ctx} />
                        </Fact>
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function PhoneList({ rows, ...ctx }: Ctx & { rows: TierRow[] }) {
  return (
    <ol className="overflow-hidden rounded-fc bg-raised seam md:hidden">
      {rows.map((r, i) => {
        const y = ctx.youOf(r)
        return (
          <li key={`${r.championKey}-${r.role}`} className={cn('px-3 py-2 not-last:seam-b', low(r) && 'text-fg-faint')}>
            <div className="flex min-w-0 items-center gap-2">
              <span className="w-5 shrink-0 text-12 text-fg-faint">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <ChampName r={r} ctx={{ ...ctx, all: false }} />
              </span>
              <TierChip tier={r.tier} />
            </div>
            <div className="mt-1 ml-[64px] flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-12 text-fg-sub">
              {ctx.all && <span>{roleLabel[r.role]}</span>}
              <span>
                Win <b className="font-semibold text-fg">{winPct(r.wins, r.games)}</b>
              </span>
              <span>Pick {pctOf(r.pickRate)}</span>
              <span>Ban {pctOf(r.banRate)}</span>
              <span className="inline-flex items-center gap-1">{compact(r.games)}g</span>
              <Delta value={r.rankDelta} />
              {ctx.showYou && y?.games ? (
                <span>
                  You <b className="font-semibold text-fg">{winPct(y.wins, y.games, 0)}</b>
                </span>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Same table (desktop) and two-line list (phone) as the loaded page, so nothing jumps when rows land. */
function Skeletons({ all, showYou }: { all: boolean; showYou: boolean }) {
  const rows = Array.from({ length: 12 }, (_, i) => i)
  const name = (
    <span className="flex items-center gap-2">
      <Skeleton className="size-7 shrink-0 rounded-[4px]" />
      <span className="flex flex-col gap-1.5">
        <Skeleton className="h-3.5 w-24" />
        {all && <Skeleton className="h-2.5 w-10" />}
      </span>
    </span>
  )
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading tier list</span>
      <div aria-hidden="true" className="overflow-hidden rounded-fc bg-raised seam max-md:hidden">
        <table className="w-full border-collapse text-14">
          <thead>
            <tr>
              <th className={cn(HEAD, 'w-16 pl-4 text-left')}>#</th>
              <th className={cn(HEAD, 'text-left')}>Champion</th>
              <th className={cn(HEAD, 'w-16 text-center')}>Tier</th>
              <th className={cn(HEAD, 'w-32 text-right')}>Win</th>
              <th className={cn(HEAD, 'w-28 text-right')}>Games</th>
              {showYou && <th className={cn(HEAD, 'w-32 text-right')}>You</th>}
              <th className={cn(HEAD, 'w-10')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i} className="[&>td]:seam-b">
                <td className="py-1.5 pr-2 pl-4">
                  <Skeleton className="h-3 w-5" />
                </td>
                <td className="px-2 py-1.5">{name}</td>
                <td className="px-2 py-1.5">
                  <Skeleton className="mx-auto h-[18px] w-7" />
                </td>
                <td className="px-2 py-1.5">
                  <span className="flex items-center justify-end gap-1.5">
                    <Skeleton className="h-3 w-10" />
                    <Skeleton className="h-1.5 w-11" />
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <Skeleton className="ml-auto h-3 w-10" />
                </td>
                {showYou && (
                  <td className="bg-accent/[0.04] px-2 py-1.5">
                    <Skeleton className="ml-auto h-3 w-12" />
                  </td>
                )}
                <td className="py-1.5 pr-3">
                  <span className="block size-7" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ol aria-hidden="true" className="overflow-hidden rounded-fc bg-raised seam md:hidden">
        {rows.map((i) => (
          <li key={i} className="px-3 py-2 not-last:seam-b">
            <div className="flex items-center gap-2">
              <Skeleton className="h-3 w-4 shrink-0" />
              <span className="ml-1 flex-1">{name}</span>
              <Skeleton className="h-[18px] w-7" />
            </div>
            <div className="mt-1.5 ml-[64px] flex gap-3.5">
              <Skeleton className="h-3 w-14" />
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3 w-8" />
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
