import type { ChampionStat } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Fragment, type ReactNode, useEffect, useState } from 'react'
import { Button } from '../components/button.tsx'
import { LowSampleTag } from '../components/low-sample.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { roleLabel } from '../lib/format.ts'
import { isStatsLow, STATS_LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref, compact, FilterSelect, type Navigate } from '../tiers/parts.tsx'
import { mins, pc, WrVs, wrOf } from './parts.tsx'

export type StatSort = 'games' | 'wr' | 'name' | 'order'
export type StatRow = {
  key: string
  /** Rune or item id, and the shard row or buy slot it was read in (null = any). */
  id: number
  variant: string | null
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
}
export type ChampionLoader = (row: StatRow) => Promise<ChampionStat[]>
export type ChampionNames = Record<number, { id: string; name: string }>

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
  loadChampions,
  names,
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
  loadChampions: ChampionLoader
  names: ChampionNames
  onNavigate?: Navigate | undefined
  empty: string
}) {
  const [open, setOpen] = useState<string | null>(null)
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
              <span className="sr-only">Champions</span>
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
            const isOpen = open === r.key
            const low = isStatsLow(r.games)
            return (
              <Fragment key={r.key}>
                <tr
                  className={cn(
                    'transition-colors duration-150 hover:bg-raised-2 [&>td]:seam-b',
                    low && 'text-fg-faint',
                    isOpen && 'bg-raised-2',
                  )}
                >
                  <td className="w-full max-w-0 py-1.5 pr-2 pl-4 text-left">
                    <span className="flex min-w-0 items-center gap-2">
                      {r.icon}
                      <span className="min-w-0">
                        <b className="block truncate font-semibold" title={r.name}>
                          {r.name}
                        </b>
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
                      {low && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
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
                  <td className="py-1.5 pr-3 pl-2 text-right">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Hide' : 'Show'} champions for ${r.name}`}
                      onClick={() => setOpen(isOpen ? null : r.key)}
                      className="grid size-11 cursor-pointer md:size-7 place-items-center rounded-[4px] text-fg-faint hover:bg-seam hover:text-fg"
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
                    <td colSpan={cols} className="bg-raised-2 px-4 py-2.5 text-left">
                      <Drill row={r} load={loadChampions} names={names} onNavigate={onNavigate} />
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

type DrillState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; champions: ChampionStat[] }

/** "Most built on": the champions that use this row most, loaded when the row opens. */
function Drill({
  row,
  load,
  names,
  onNavigate,
}: {
  row: StatRow
  load: ChampionLoader
  names: ChampionNames
  onNavigate?: Navigate | undefined
}) {
  const [state, setState] = useState<DrillState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch only when the row or a retry changes, not on every render of `load`
  useEffect(() => {
    let stop = false
    setState({ status: 'loading' })
    load(row).then(
      (champions) => !stop && setState({ status: 'ready', champions }),
      () => !stop && setState({ status: 'error' }),
    )
    return () => {
      stop = true
    }
  }, [row.key, attempt])
  return (
    <div aria-live="polite" aria-busy={state.status === 'loading'}>
      <div className="mb-2 text-12 text-fg-faint">Most built on</div>
      {state.status === 'loading' && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <span className="sr-only">Loading champions</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-6 w-24" />
          ))}
        </div>
      )}
      {state.status === 'error' && (
        <p className="flex flex-wrap items-center gap-3 text-13 text-fg-sub">
          Couldn't load champions for {row.name}.
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </p>
      )}
      {state.status === 'ready' &&
        (state.champions.length === 0 ? (
          <p className="text-13 text-fg-faint">No champions build this yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {state.champions.map((c) => {
              const ch = names[c.championKey]
              const name = ch?.name ?? `Champion ${c.championKey}`
              return (
                <li key={`${c.championKey}-${c.role}`} className="flex items-center gap-1.5 text-13">
                  {ch && <ChampionIcon championId={ch.id} name={name} size={24} />}
                  {ch ? (
                    <AppLink href={champHref(ch.id, c.role)} onNavigate={onNavigate} className="hover:underline">
                      {name}
                    </AppLink>
                  ) : (
                    name
                  )}
                  <span className="text-12 text-fg-faint">{roleLabel[c.role]}</span>
                  <b className="font-semibold">
                    {pc(wrOf(c))}
                    <span className="sr-only"> win rate</span>
                  </b>
                </li>
              )
            })}
          </ul>
        ))}
    </div>
  )
}
