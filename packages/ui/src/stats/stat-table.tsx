import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Skeleton } from '../components/skeleton.tsx'
import { isStatsLow } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, compact, FilterSelect, type Navigate } from '../tiers/parts.tsx'
import { mins, pc, WrVs, wrOf } from './parts.tsx'

export type StatSort = 'games' | 'wr' | 'name' | 'order'
export type StatRow = {
  key: string
  /** The entity's stats page: the whole row opens it. */
  href: string
  name: string
  icon: ReactNode
  /** Faint line under the name (a rune's tree and row). */
  sub?: string | undefined
  games: number
  wins: number
  /** Share of its group's games, in percent. */
  pick: number
  /** Average buy minute (by-slot item views); undefined = the table has no Bought at column. */
  minute?: number | null | undefined
  /** Position in the game's own order (tree / shop). */
  order: number
  /** The win rate ▲▼ compares against. */
  avg: number
  /** Optional accent pill beside the name (e.g. "Keystone"). */
  badge?: string | undefined
  /** Subtle accent row tint + left stripe for elevated rows (keystones). */
  highlight?: boolean | undefined
}

const HEAD = 'px-2 py-2 label-caps text-11 font-semibold text-fg-faint whitespace-nowrap seam-b'
const SORT_OPTIONS = (order: string) => [
  { value: 'games' as const, label: 'Games' },
  { value: 'wr' as const, label: 'Win rate' },
  { value: 'order' as const, label: order },
  { value: 'name' as const, label: 'Name' },
]

export function sortStatRows(rows: StatRow[], sort: StatSort): StatRow[] {
  const by: Record<StatSort, (a: StatRow, b: StatRow) => number> = {
    games: (a, b) => b.games - a.games,
    wr: (a, b) => wrOf(b) - wrOf(a) || b.games - a.games,
    name: (a, b) => a.name.localeCompare(b.name),
    order: (a, b) => a.order - b.order,
  }
  return [...rows].sort(by[sort])
}

/** Tier-list style stat table: sortable headers, ▲▼ vs the average, Low sample tag + dim, rows that open to champions. */
export function StatTable({
  rows,
  noun,
  orderLabel,
  sort,
  onSort,
  bought,
  onNavigate,
  empty,
}: {
  rows: StatRow[]
  /** "Item" or "Rune": the name column header. */
  noun: string
  orderLabel: string
  sort: StatSort
  onSort: (s: StatSort) => void
  /** Show the Bought at column. */
  bought: boolean
  onNavigate?: Navigate | undefined
  empty: string
}) {
  const cols = bought ? 6 : 5
  const th = (label: string, key: StatSort | null, className = 'text-right') => (
    <th
      scope="col"
      aria-sort={key && key === sort ? (key === 'name' || key === 'order' ? 'ascending' : 'descending') : undefined}
      className={cn(HEAD, className)}
    >
      {key ? (
        <button
          type="button"
          onClick={() => onSort(key)}
          className={cn('cursor-pointer label-caps hover:text-fg', key === sort && 'text-fg')}
        >
          {label}
          {key === sort && <span aria-hidden="true"> {key === 'name' || key === 'order' ? '▲' : '▼'}</span>}
        </button>
      ) : (
        label
      )}
    </th>
  )
  return (
    <div className="@container">
      <div className={cn('hidden items-center justify-between gap-2 px-4 py-2', '@max-[560px]:flex')}>
        <FilterSelect label="Sort" value={sort} options={SORT_OPTIONS(orderLabel)} onChange={onSort} />
      </div>
      <table className="w-full border-collapse text-14">
        <thead>
          <tr>
            {th(noun, 'name', 'text-left pl-4')}
            {th('Win', 'wr')}
            {th('Pick', null)}
            {th('Sample', 'games', 'text-right @max-[560px]:hidden')}
            {bought && th('Bought at', null, 'text-right @max-[560px]:hidden')}
            <th className={cn(HEAD, 'w-10')}>
              <span className="sr-only">Open page</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={cols} className="p-4 text-13 text-fg-faint">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r) => {
            const low = isStatsLow(r.games)
            return (
              // The row is one link: the name's ::after covers it (position: relative on the row).
              <tr
                key={r.key}
                className={cn(
                  'relative transition-colors duration-150 [&>td]:seam-b',
                  r.highlight ? 'bg-accent/4 hover:bg-accent/8' : 'hover:bg-raised-2',
                  low && 'text-fg-faint',
                )}
              >
                <td
                  className={cn(
                    'w-full max-w-0 py-1.5 pr-2 text-left',
                    r.highlight ? 'border-l-2 border-l-accent pl-3.5' : 'pl-4',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {r.icon}
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <AppLink
                          href={r.href}
                          onNavigate={onNavigate}
                          title={r.name}
                          className="block truncate rounded-[3px] font-semibold outline-none after:absolute after:inset-0 hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
                        >
                          {r.name}
                        </AppLink>
                        {r.badge && (
                          <span className="shrink-0 rounded-[3px] bg-accent/16 px-1.5 label-caps text-11 font-bold text-accent">
                            {r.badge}
                          </span>
                        )}
                      </span>
                      {r.sub && <span className="block truncate text-12 font-normal text-fg-faint">{r.sub}</span>}
                      <small className={cn('hidden truncate text-12 text-fg-faint', '@max-[560px]:block')}>
                        {compact(r.games)} games
                      </small>
                      {bought && (
                        <small className={cn('hidden truncate text-12 text-fg-faint', '@max-[560px]:block')}>
                          Bought {r.minute == null ? '—' : mins(r.minute)}
                        </small>
                      )}
                    </span>
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">
                  <WrVs
                    wins={r.wins}
                    games={r.games}
                    avg={r.avg}
                    className="@max-[560px]:flex-col @max-[560px]:items-end @max-[560px]:gap-0 @max-[560px]:leading-tight"
                    vsClassName="@max-[560px]:min-w-0"
                  />
                </td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">{pc(r.pick)}</td>
                <td className={cn('px-2 py-1.5 text-right whitespace-nowrap', '@max-[560px]:hidden')}>
                  {compact(r.games)}
                </td>
                {bought && (
                  <td className={cn('px-2 py-1.5 text-right whitespace-nowrap', '@max-[560px]:hidden')}>
                    {r.minute == null ? (
                      <span className="text-fg-faint" title="Only lolalytics reports buy times">
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">Not reported</span>
                      </span>
                    ) : (
                      mins(r.minute)
                    )}
                  </td>
                )}
                <td className="py-1.5 pr-3 pl-2 text-right text-fg-faint">
                  <ChevronRight aria-hidden="true" className="ml-auto size-4" />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Loading: StatTable's header and row shape (icon, name, win + vs, pick, sample) in skeleton. */
export function StatTableSkeleton({
  noun,
  bought,
  rows = 10,
  rune = false,
}: {
  noun: string
  bought: boolean
  rows?: number
  /** Rune rows: round icons and a tree · row line under the name. */
  rune?: boolean
}) {
  const narrow = '@max-[560px]:hidden'
  return (
    <div aria-hidden="true" className="@container">
      <div inert className="hidden items-center justify-between gap-2 px-4 py-2 @max-[560px]:flex">
        <FilterSelect label="Sort" value="games" options={SORT_OPTIONS('Order')} onChange={() => {}} />
      </div>
      <table className="w-full border-collapse text-14">
        <thead>
          <tr>
            <th className={cn(HEAD, 'pl-4 text-left')}>{noun}</th>
            <th className={cn(HEAD, 'text-right')}>Win</th>
            <th className={cn(HEAD, 'text-right')}>Pick</th>
            <th className={cn(HEAD, 'text-right', narrow)}>Sample</th>
            {bought && <th className={cn(HEAD, 'text-right', narrow)}>Bought at</th>}
            <th className={cn(HEAD, 'w-10')} />
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
            <tr key={i} className="[&>td]:seam-b">
              <td className="w-full max-w-0 py-1.5 pr-2 pl-4">
                <span className="flex items-center gap-2">
                  <Skeleton className={cn('size-6 shrink-0', rune && 'rounded-full')} />
                  <span className="flex min-w-0 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-32 max-w-full" />
                    {rune && <Skeleton className="h-2.5 w-24 max-w-full" />}
                    <Skeleton className="hidden h-2.5 w-16 @max-[560px]:block" />
                  </span>
                </span>
              </td>
              <td className="px-2 py-1.5">
                <span className="flex items-center justify-end gap-1.5 @max-[560px]:flex-col @max-[560px]:items-end">
                  <Skeleton className="h-3.5 w-11" />
                  <Skeleton className="h-3 w-10" />
                </span>
              </td>
              <td className="px-2 py-1.5">
                <Skeleton className="ml-auto h-3.5 w-10" />
              </td>
              <td className={cn('px-2 py-1.5', narrow)}>
                <Skeleton className="ml-auto h-3.5 w-12" />
              </td>
              {bought && (
                <td className={cn('px-2 py-1.5', narrow)}>
                  <Skeleton className="ml-auto h-3.5 w-10" />
                </td>
              )}
              <td className="py-1.5 pr-3 pl-2">
                <span className="block h-7" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
