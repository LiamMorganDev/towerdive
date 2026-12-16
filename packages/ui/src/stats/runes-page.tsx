import type { RuneStat } from '@towerdive/shared'
import { useMemo, useState } from 'react'
import { Icon } from '../components/icon.tsx'
import { Panel } from '../components/panel.tsx'
import { mergeShards, SHARD, SHARD_ROWS, shardIconPath } from '../lib/shards.ts'
import { runeHref, shardHref } from '../lib/slug.ts'
import { type Navigate, Segmented } from '../tiers/parts.tsx'
import { StatsMessage, StatsShell } from './page-shell.tsx'
import { avgWr } from './parts.tsx'
import { type StatRow, type StatSort, StatTable, StatTableSkeleton, sortStatRows } from './stat-table.tsx'

export type RunesStatic = {
  /** Keystones and minor runes: name, Data Dragon icon path, tree name, row (0 = keystone) and position in the client. */
  runes: Record<number, { name: string; icon: string; tree: string; row: number; order: number }>
}
export type RunesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; runes: RuneStat[] }

export type RunesPageProps = {
  state: RunesState
  data: RunesStatic
  onRetry?: (() => void) | undefined
  onNavigate?: Navigate | undefined
  pending?: boolean | undefined
}

const CDN = 'https://ddragon.leagueoflegends.com/cdn/img'
const ROW_NAME = ['Keystone', 'Row 1', 'Row 2', 'Row 3']
const TREES = ['Precision', 'Domination', 'Sorcery', 'Resolve', 'Inspiration']
const FILTERS = ['All', ...TREES, 'Shards'].map((t) => ({ value: t, label: t }))
const SORT_LABEL: Record<StatSort, string> = {
  games: 'games',
  wr: 'win rate',
  order: 'tree order',
  name: 'name',
}

/** Build and partition rune stats into Keystones (row 0) and Minor runes & shards, sharing one sort and denominator. */
export function partitionRuneRows(
  runes: RuneStat[],
  data: RunesStatic,
  tree: string,
  q: string,
  sort: StatSort,
): { keystones: StatRow[]; minors: StatRow[] } {
  // One row per shard (it can sit in several slots); the per-slot split stays on the shard page.
  const list = [...runes.filter((r) => !r.shard), ...mergeShards(runes)]
  // Every game takes exactly one keystone, so the keystone games are "all games": the denominator for every pick.
  const total = list.reduce((a, r) => a + (!r.shard && data.runes[r.id]?.row === 0 ? r.games : 0), 0)
  const group = (r: RuneStat) => (r.shard ? 'shards' : `${data.runes[r.id]?.tree}-${data.runes[r.id]?.row}`)
  const avgs = new Map<string, number>()
  for (const g of new Set(list.map(group))) avgs.set(g, avgWr(list.filter((r) => group(r) === g)))
  const needle = q.trim().toLowerCase()
  const keystones: StatRow[] = []
  const minors: StatRow[] = []
  for (const r of list) {
    const meta = data.runes[r.id]
    if (!r.shard && !meta) continue // not a rune Data Dragon knows
    const name = r.shard ? (SHARD[r.id] ?? `Shard ${r.id}`) : (meta?.name ?? `Rune ${r.id}`)
    const treeName = r.shard ? 'Shards' : (meta?.tree ?? '')
    if (tree !== 'All' && treeName !== tree) continue
    if (needle && !name.toLowerCase().includes(needle)) continue
    const isKeystone = !r.shard && meta?.row === 0
    const row: StatRow = {
      key: `${r.shard ?? 'rune'}-${r.id}`,
      href: r.shard ? shardHref(r.id) : runeHref(r.id, meta?.name),
      name,
      sub: r.shard ? 'Shards' : `${treeName} · ${ROW_NAME[meta?.row ?? 0]}`,
      icon: (
        <Icon
          round
          src={`${CDN}/${r.shard ? shardIconPath(r.id) : meta?.icon}`}
          name={name}
          size={isKeystone ? 28 : 24}
          className={isKeystone ? 'bg-ground ring-1 ring-accent/45' : undefined}
          decorative
        />
      ),
      games: r.games,
      wins: r.wins,
      pick: total ? (100 * r.games) / total : 0,
      order: r.shard ? 1e4 + SHARD_ROWS.indexOf(r.shard) * 100 + (r.id % 100) : (meta?.order ?? 0),
      avg: avgs.get(group(r)) ?? 50,
      badge: isKeystone ? 'Keystone' : undefined,
      highlight: isKeystone,
    }
    if (isKeystone) keystones.push(row)
    else minors.push(row)
  }
  return {
    keystones: sortStatRows(keystones, sort),
    minors: sortStatRows(minors, sort),
  }
}

export function RunesPage(props: RunesPageProps) {
  const { state, data, onRetry, onNavigate, pending } = props
  const [tree, setTree] = useState('All')
  const [sort, setSort] = useState<StatSort>('games')
  const [q, setQ] = useState('')
  const ready = state.status === 'ready' ? state : null
  const { keystones, minors } = useMemo(
    () => (ready ? partitionRuneRows(ready.runes, data, tree, q, sort) : { keystones: [], minors: [] }),
    [ready, data, tree, q, sort],
  )
  const showKeystones = tree !== 'Shards' && keystones.length > 0
  const minorTitle = tree === 'Shards' ? 'Stat shards' : 'Minor runes & shards'
  const emptyMsg = q ? `No rune matches "${q}".` : 'No runes in this filter. Try All.'
  return (
    <StatsShell
      title="Runes"
      sub="Every champion and role · newest stored patch · Emerald+ · merged from lolalytics and Blitz"
      current="runes"
      q={q}
      onQ={setQ}
      searchLabel="Find a rune"
      onNavigate={onNavigate}
      filters={<Segmented label="Tree" value={tree} options={FILTERS} onChange={setTree} />}
    >
      {state.status === 'loading' || pending ? (
        <div aria-busy="true" className="flex flex-col gap-4 lg:gap-5">
          <span role="status" className="sr-only">
            Loading runes
          </span>
          {tree !== 'Shards' && (
            <Panel title="Keystones">
              <StatTableSkeleton noun="Rune" bought={false} rows={4} rune />
            </Panel>
          )}
          <Panel title={minorTitle}>
            <StatTableSkeleton noun="Rune" bought={false} rune />
          </Panel>
        </div>
      ) : state.status === 'error' ? (
        <StatsMessage
          error
          title="Couldn't load rune stats"
          body={state.message}
          action={onRetry && { label: 'Try again', onClick: onRetry }}
        />
      ) : state.runes.length === 0 ? (
        <StatsMessage title="No rune stats yet" body="They arrive with the next build refresh, every 4 hours." />
      ) : (
        <div className="flex flex-col gap-4 lg:gap-5">
          {showKeystones && (
            <Panel
              title="Keystones"
              badge={
                <span className="rounded-[3px] bg-accent/16 px-1.5 label-caps text-11 font-bold text-accent">
                  {keystones.length}
                </span>
              }
              aside={`Sorted by ${SORT_LABEL[sort]}`}
            >
              <StatTable
                rows={keystones}
                noun="Rune"
                orderLabel="Tree order"
                sort={sort}
                onSort={setSort}
                bought={false}
                onNavigate={onNavigate}
                empty={emptyMsg}
              />
            </Panel>
          )}
          <Panel title={minorTitle} aside={`${minors.length} ${minors.length === 1 ? 'rune' : 'runes'}`}>
            <StatTable
              rows={minors}
              noun="Rune"
              orderLabel="Tree order"
              sort={sort}
              onSort={setSort}
              bought={false}
              onNavigate={onNavigate}
              empty={emptyMsg}
            />
          </Panel>
        </div>
      )}
    </StatsShell>
  )
}
