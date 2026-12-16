import { type ChampionPoolEntry, RANKED_QUEUES, type RankedQueue, type Role } from '@towerdive/shared'
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { games, queueLabel, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref, compact, Segmented } from '../tiers/parts.tsx'
import {
  type ChampionView,
  championRows,
  gamesByQueue,
  type QueuePick,
  type RolePick,
  type SortDir,
  type SortKey,
  sortRows,
  totals,
} from './champion-stats.ts'

const QUEUE_OPTIONS: { value: QueuePick; label: string }[] = [
  { value: 'ALL', label: 'All ranked' },
  ...RANKED_QUEUES.map((q) => ({ value: q, label: queueLabel[q] })),
]
const ROLE_BUTTONS: { value: RolePick; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'TOP', label: 'Top' },
  { value: 'JUNGLE', label: 'Jng' },
  { value: 'MIDDLE', label: 'Mid' },
  { value: 'BOTTOM', label: 'Bot' },
  { value: 'UTILITY', label: 'Sup' },
]
const COLUMNS: { key: SortKey | `m${2 | 3 | 4 | 5}`; label: string }[] = [
  { key: 'games', label: 'Games' },
  { key: 'wr', label: 'Win rate' },
  { key: 'kda', label: 'KDA' },
  { key: 'cs', label: 'CS' },
  { key: 'csm', label: 'CS/min' },
  { key: 'damage', label: 'Damage' },
  { key: 'gold', label: 'Gold' },
  { key: 'm2', label: 'Double' },
  { key: 'm3', label: 'Triple' },
  { key: 'm4', label: 'Quadra' },
  { key: 'm5', label: 'Penta' },
]
const MULTI = { m2: 'doubleKills', m3: 'tripleKills', m4: 'quadraKills', m5: 'pentaKills' } as const

const pct = (n: number) => `${Math.round(n * 100)}%`
const Dash = () => <span className="text-fg-faint">—</span>
const one = (n: number | null) => (n === null ? <Dash /> : n.toFixed(1))
const avgCompact = (n: number | null) => (n === null ? <Dash /> : compact(Math.round(n)))

/**
 * Profile Champions tab (SPEC §3.1): the player's own full-season ranked stats per champion, filtered by role and
 * ranked queue, sortable. Facts about their own games only (SPEC §5): no score, rating or comparison with others.
 */
export function ChampionsTab({ pool }: { pool: ChampionPoolEntry[] }) {
  const [queue, setQueue] = useState<QueuePick>('ALL')
  const [role, setRole] = useState<RolePick>('ALL')
  const [sort, setSort] = useState<SortKey>('games')
  const [dir, setDir] = useState<SortDir>('desc')
  const all = championRows(pool, queue, role)
  const rows = sortRows(all, sort, dir)
  const top = sortRows(all, 'games', 'desc').slice(0, 3)
  // Every row under the threshold: dimming them all would mark nothing, so none dim.
  const allLow = all.length > 0 && all.every((r) => isLowSample(r.games))
  const flip = useFlip<HTMLDivElement>(rows.map((r) => r.championId).join())
  const onSort = (k: SortKey) => {
    setDir(k === sort && dir === 'desc' ? 'asc' : 'desc')
    setSort(k)
  }

  if (pool.length === 0)
    return (
      <EmptyPanel>
        <p className="text-fg">No champions played this season yet.</p>
        <p className="mt-1.5 text-13 text-fg-faint">Ranked games show up here after the next refresh.</p>
      </EmptyPanel>
    )

  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <RoleButtons value={role} onChange={setRole} />
        <Segmented value={queue} onChange={setQueue} label="Ranked queue" options={QUEUE_OPTIONS} />
      </div>
      {rows.length === 0 ? (
        <EmptyFilter pool={pool} queue={queue} role={role} setQueue={setQueue} setRole={setRole} />
      ) : (
        <div ref={flip}>
          <ul aria-label="Most played" className="mb-3.5 grid gap-3 sm:grid-cols-3">
            {top.map((r) => (
              <HeroTile key={r.championId} r={r} />
            ))}
          </ul>
          <ChampionTable rows={rows} sort={sort} dir={dir} onSort={onSort} allLow={allLow} />
          <ChampionCards rows={rows} allLow={allLow} />
        </div>
      )}
    </div>
  )
}

/** Rows slide to their new place (~180ms) when the order changes; off under reduced motion. Plain FLIP via WAAPI. */
function useFlip<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null)
  const last = useRef(new Map<string, number>())
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure only when the row order changes
  useLayoutEffect(() => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])]
    const now = new Map(items.map((el) => [`${el.dataset.flip}`, el.offsetTop]))
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      for (const el of items) {
        const dy = (last.current.get(`${el.dataset.flip}`) ?? el.offsetTop) - el.offsetTop
        if (dy)
          el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
            duration: 180,
            easing: 'ease-out',
          })
      }
    last.current = now
  }, [order])
  return ref
}

function RoleButtons({ value, onChange }: { value: RolePick; onChange: (r: RolePick) => void }) {
  return (
    <fieldset className="m-0 flex gap-1 border-0 p-0">
      <legend className="sr-only">Role</legend>
      {ROLE_BUTTONS.map((b) => (
        <button
          key={b.value}
          type="button"
          aria-pressed={value === b.value}
          aria-label={b.value === 'ALL' ? 'All roles' : roleLabel[b.value as Role]}
          onClick={() => onChange(b.value)}
          className="h-8 min-w-9 cursor-pointer rounded-fc px-1.5 seam label-caps text-11 text-fg-faint transition-colors duration-150 hover:text-fg aria-pressed:bg-seam aria-pressed:text-fg max-sm:h-9"
        >
          {b.label}
        </button>
      ))}
    </fieldset>
  )
}

function EmptyPanel({ children }: { children: ReactNode }) {
  return (
    <section
      aria-label="Champions"
      className="rounded-fc bg-raised px-4 py-7 text-center text-fg-sub seam"
      role="status"
    >
      {children}
    </section>
  )
}

/** Empty queue (decision 11): a jump to the ranked queue with the most games; empty role: back to all roles. */
function EmptyFilter({
  pool,
  queue,
  role,
  setQueue,
  setRole,
}: {
  pool: ChampionPoolEntry[]
  queue: QueuePick
  role: RolePick
  setQueue: (q: QueuePick) => void
  setRole: (r: RolePick) => void
}) {
  const where = queue === 'ALL' ? 'ranked' : queueLabel[queue]
  const queueEmpty = queue !== 'ALL' && !pool.some((e) => e.queue === queue)
  if (!queueEmpty)
    return (
      <EmptyPanel>
        <p className="text-fg">
          No {role === 'ALL' ? '' : `${roleLabel[role]} `}
          {where} games this season.
        </p>
        <Button className="mt-3" onClick={() => setRole('ALL')}>
          See all roles
        </Button>
      </EmptyPanel>
    )
  const [best, n] = Object.entries(gamesByQueue(pool)).sort((a, b) => b[1] - a[1])[0] as [RankedQueue, number]
  return (
    <EmptyPanel>
      <p className="text-fg">No {where} games this season.</p>
      <Button className="mt-3" onClick={() => setQueue(best)}>
        See {queueLabel[best]} ({games(n)})
      </Button>
    </EmptyPanel>
  )
}

function HeroTile({ r }: { r: ChampionView }) {
  return (
    <li data-flip={`hero-${r.championId}`} className="flex items-center gap-3 rounded-fc bg-raised p-3.5 seam">
      <ChampionIcon championId={r.championId} name={r.championName} size={48} />
      <span className="min-w-0 leading-tight">
        <span className="block truncate font-label text-17 font-bold">{r.championName}</span>
        <span className="block text-13">
          {games(r.games)} · <b className="font-semibold">{pct(r.wr)}</b>
        </span>
        <span className="block text-12 text-fg-faint">
          {r.kda === null ? 'KDA —' : `${r.kda.toFixed(2)} KDA · ${r.csm === null ? '—' : r.csm.toFixed(1)} CS/min`}
        </span>
      </span>
    </li>
  )
}

/** Split W/L bar (decision 3): wins on the win segment, losses on the loss segment, % under it. */
function WinLoss({ r }: { r: ChampionView }) {
  const losses = r.games - r.wins
  return (
    <span className="inline-block min-w-[110px] text-left">
      <span
        role="img"
        aria-label={`${r.wins} wins ${losses} losses`}
        className="flex h-[18px] overflow-hidden rounded-[3px] text-11 leading-[18px] font-semibold text-accent-ink"
      >
        {/* 18–82% keeps both counts readable; a 0 side is dropped so the bar is one colour. */}
        {r.wins > 0 && (
          <span
            className={cn('bg-win/70 pl-[5px]', losses === 0 && 'flex-1')}
            style={losses > 0 ? { width: `${Math.min(Math.max(r.wr * 100, 18), 82)}%` } : undefined}
          >
            {r.wins}W
          </span>
        )}
        {losses > 0 && <span className="flex-1 bg-loss/70 pr-[5px] text-right">{losses}L</span>}
      </span>
      <span className={cn('mt-0.5 block text-12', r.wr < 0.5 && 'text-fg-sub')}>{pct(r.wr)}</span>
    </span>
  )
}

function Kda({ r }: { r: ChampionView }) {
  if (r.kda === null) return <Dash />
  return (
    <>
      <span className="block font-semibold">{r.kda.toFixed(2)} KDA</span>
      <span className="block text-12 text-fg-faint">
        {r.avgKills?.toFixed(1)} / <span className="text-loss">{r.avgDeaths?.toFixed(1)}</span> /{' '}
        {r.avgAssists?.toFixed(1)}
      </span>
    </>
  )
}

function cell(key: (typeof COLUMNS)[number]['key'], r: ChampionView): ReactNode {
  switch (key) {
    case 'games':
      return r.games
    case 'wr':
      return <WinLoss r={r} />
    case 'kda':
      return <Kda r={r} />
    case 'cs':
      return r.avgCs === null ? <Dash /> : Math.round(r.avgCs)
    case 'csm':
      return one(r.csm)
    case 'damage':
      return avgCompact(r.avgDamage)
    case 'gold':
      return avgCompact(r.avgGold)
    default: {
      if (!r.statGames) return <Dash />
      const n = r[MULTI[key]]
      return n ? n : <span className="text-fg-faint">0</span>
    }
  }
}

const TH = 'h-9 px-2.5 label-caps text-11 font-semibold text-fg-faint whitespace-nowrap text-right bg-raised-2 seam-b'
const TD = 'px-2.5 py-2 text-right whitespace-nowrap align-middle seam-b'
const TINT = 'bg-accent/7'

function ChampionTable({
  rows,
  sort,
  dir,
  onSort,
  allLow,
}: {
  rows: ChampionView[]
  sort: SortKey
  dir: SortDir
  onSort: (k: SortKey) => void
  allLow: boolean
}) {
  const t = totals(rows)
  const sortable = (k: string): k is SortKey => !k.startsWith('m')
  return (
    <section aria-label="Champion stats" className="overflow-hidden rounded-fc bg-raised seam max-sm:hidden">
      {/* Wide stats scroll sideways inside the panel; the page never does. */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-13">
          <thead>
            <tr>
              <th scope="col" className={cn(TH, 'pl-4 text-left')}>
                Champion
              </th>
              {COLUMNS.map((c) => {
                const on = c.key === sort
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={
                      sortable(c.key) ? (on ? (dir === 'desc' ? 'descending' : 'ascending') : 'none') : undefined
                    }
                    className={cn(TH, on && cn(TINT, 'text-fg'), c.key === 'm5' && 'pr-4')}
                  >
                    {sortable(c.key) ? (
                      <button
                        type="button"
                        onClick={() => onSort(c.key as SortKey)}
                        className="cursor-pointer label-caps hover:text-fg"
                      >
                        {c.label}
                        {on && (
                          <span aria-hidden="true" className="ml-[3px] text-accent">
                            {dir === 'desc' ? '▼' : '▲'}
                          </span>
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const low = !allLow && isLowSample(r.games)
              return (
                // Low sample dims the main figures to 62% (still ~5:1); faint sub-text keeps its own colour (AA).
                <tr key={r.championId} data-flip={r.championId}>
                  <td className={cn(TD, 'pl-4 text-left')}>
                    <span className="flex items-center gap-2.5">
                      <span className="inline-block w-[18px] text-12 text-fg-faint">{i + 1}</span>
                      <ChampionIcon
                        championId={r.championId}
                        name={r.championName}
                        size={28}
                        link={{ href: champHref(r.championId, r.role), tabIndex: -1 }}
                      />
                      <span className="leading-tight">
                        <AppLink href={champHref(r.championId, r.role)} className="block font-medium hover:underline">
                          {r.championName}
                        </AppLink>
                        <span className="flex items-center gap-1.5 text-12 text-fg-faint">{roleLabel[r.role]}</span>
                      </span>
                    </span>
                  </td>
                  {COLUMNS.map((c) => (
                    <td
                      key={c.key}
                      className={cn(TD, c.key === sort && TINT, low && 'text-fg/62', c.key === 'm5' && 'pr-4')}
                    >
                      {cell(c.key, r)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={cn(TD, 'border-b-0 pl-4 text-left font-semibold')}>
                Total
              </th>
              {COLUMNS.map((c) => (
                <td key={c.key} className={cn(TD, 'border-b-0', c.key === sort && TINT)}>
                  {c.key === 'games' ? t.games : c.key === 'wr' ? pct(t.wr) : c.key === 'kda' ? one2(t.kda) : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
const one2 = (n: number | null) => (n === null ? <Dash /> : n.toFixed(2))

/** Phone (decision 7): one card per champion with a 4-stat strip. */
function ChampionCards({ rows, allLow }: { rows: ChampionView[]; allLow: boolean }) {
  return (
    <ul aria-label="Champion stats" className="grid gap-2 sm:hidden">
      {rows.map((r) => {
        return (
          <li
            key={r.championId}
            data-flip={`card-${r.championId}`}
            className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-fc bg-raised px-3 py-2.5 seam"
          >
            <ChampionIcon
              championId={r.championId}
              name={r.championName}
              size={40}
              link={{ href: champHref(r.championId, r.role), tabIndex: -1 }}
            />
            <span className="min-w-0 leading-tight">
              <AppLink href={champHref(r.championId, r.role)} className="block truncate font-semibold hover:underline">
                {r.championName}
              </AppLink>
              <span className="flex flex-wrap items-center gap-x-1.5 text-12 text-fg-faint">
                {roleLabel[r.role]} · {games(r.games)}
              </span>
            </span>
            <span className="text-right">
              <WinLoss r={r} />
            </span>
            <dl className="col-span-3 grid grid-cols-4 gap-1.5 pt-2 text-12 seam-t">
              {(
                [
                  ['KDA', r.kda === null ? <Dash key="d" /> : r.kda.toFixed(2)],
                  ['CS/min', one(r.csm)],
                  ['Damage', avgCompact(r.avgDamage)],
                  ['Pentas', r.statGames ? r.pentaKills : <Dash key="d" />],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="label-caps text-11 text-fg-faint">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        )
      })}
    </ul>
  )
}

const noop = () => {}

/** Loading: the real filter row (inert), three hero tiles, then the stats table (cards on phone) in skeleton. */
export function ChampionsTabSkeleton() {
  const rows = Array.from({ length: 8 }, (_, i) => `row-${i}`)
  const bar = <Skeleton className="ml-auto h-3 w-8" />
  return (
    <div aria-busy="true">
      <div inert className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <RoleButtons value="ALL" onChange={noop} />
        <Segmented value="ALL" onChange={noop} label="Ranked queue" options={QUEUE_OPTIONS} />
      </div>
      <ul aria-hidden="true" className="mb-3.5 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-3 rounded-fc bg-raised p-3.5 seam">
            <Skeleton className="size-12 shrink-0 rounded-[4px]" />
            <span className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-2.5 w-32" />
            </span>
          </li>
        ))}
      </ul>
      <section aria-label="Champions" className="overflow-hidden rounded-fc bg-raised seam max-sm:hidden">
        <div className="overflow-x-auto">
          <table aria-hidden="true" className="w-full border-collapse text-13">
            <thead>
              <tr>
                <th className={cn(TH, 'pl-4 text-left')}>Champion</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className={cn(TH, c.key === 'm5' && 'pr-4')}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((k) => (
                <tr key={k}>
                  <td className={cn(TD, 'pl-4 text-left')}>
                    <span className="flex items-center gap-2.5">
                      <Skeleton className="h-3 w-[18px]" />
                      <Skeleton className="size-7 shrink-0 rounded-[4px]" />
                      <span className="flex flex-col gap-1.5">
                        <Skeleton className="h-3.5 w-20" />
                        <Skeleton className="h-2.5 w-10" />
                      </span>
                    </span>
                  </td>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className={cn(TD, c.key === 'm5' && 'pr-4')}>
                      {c.key === 'wr' ? (
                        <span className="inline-block min-w-[110px]">
                          <Skeleton className="h-[18px] w-full" />
                          <Skeleton className="mt-1 h-2.5 w-8" />
                        </span>
                      ) : (
                        bar
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ul aria-hidden="true" className="grid gap-2 sm:hidden">
        {rows.map((k) => (
          <li
            key={k}
            className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-fc bg-raised px-3 py-2.5 seam"
          >
            <Skeleton className="size-10 rounded-[4px]" />
            <span className="flex flex-col gap-1.5">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-2.5 w-24" />
            </span>
            <Skeleton className="h-[18px] w-[110px]" />
            <span className="col-span-3 grid grid-cols-4 gap-1.5 pt-2 seam-t">
              {[0, 1, 2, 3].map((j) => (
                <span key={j} className="flex flex-col gap-1.5">
                  <Skeleton className="h-2.5 w-10" />
                  <Skeleton className="h-3 w-8" />
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
