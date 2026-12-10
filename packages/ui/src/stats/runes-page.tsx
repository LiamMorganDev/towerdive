import type { ChampionStat, RiotId, RuneStat, ShardSlot } from '@towerdive/shared'
import { useMemo, useState } from 'react'
import { Icon } from '../components/icon.tsx'
import { SHARD, SHARD_ROWS, shardIconPath } from '../lib/shards.ts'
import { type Navigate, Segmented } from '../tiers/parts.tsx'
import { StatsMessage, StatsShell, TableSkeleton } from './page-shell.tsx'
import { avgWr } from './parts.tsx'
import { type ChampionNames, type StatRow, type StatSort, StatTable, sortStatRows } from './stat-table.tsx'

export type RunesStatic = {
  /** Keystones and minor runes: name, Data Dragon icon path, tree name, row (0 = keystone) and position in the client. */
  runes: Record<number, { name: string; icon: string; tree: string; row: number; order: number }>
  champions: ChampionNames
}
export type RunesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; runes: RuneStat[] }

export type RunesPageProps = {
  state: RunesState
  data: RunesStatic
  /** `shard` is null for a rune that is not a shard. */
  loadChampions: (id: number, shard: ShardSlot | null) => Promise<ChampionStat[]>
  onRetry?: (() => void) | undefined
  onSearch?: ((id: RiotId) => void) | undefined
  onNavigate?: Navigate | undefined
  pending?: boolean | undefined
}

const CDN = 'https://ddragon.leagueoflegends.com/cdn/img'
const ROW_NAME = ['Keystone', 'Row 1', 'Row 2', 'Row 3']
const TREES = ['Precision', 'Domination', 'Sorcery', 'Resolve', 'Inspiration']
const FILTERS = ['All', ...TREES, 'Shards'].map((t) => ({ value: t, label: t }))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function RunesPage(props: RunesPageProps) {
  const { state, data, loadChampions, onRetry, onSearch, onNavigate, pending } = props
  const [tree, setTree] = useState('All')
  const [sort, setSort] = useState<StatSort>('games')
  const [q, setQ] = useState('')
  const ready = state.status === 'ready' ? state : null
  const rows = useMemo(() => {
    if (!ready) return []
    // Every game takes exactly one keystone, so the keystone games are "all games": the denominator for every pick.
    const total = ready.runes.reduce((a, r) => a + (!r.shard && data.runes[r.id]?.row === 0 ? r.games : 0), 0)
    const group = (r: RuneStat) => (r.shard ? `shard-${r.shard}` : `${data.runes[r.id]?.tree}-${data.runes[r.id]?.row}`)
    const avgs = new Map<string, number>()
    for (const g of new Set(ready.runes.map(group))) avgs.set(g, avgWr(ready.runes.filter((r) => group(r) === g)))
    const needle = q.trim().toLowerCase()
    const out: StatRow[] = []
    for (const r of ready.runes) {
      const meta = data.runes[r.id]
      if (!r.shard && !meta) continue // not a rune Data Dragon knows
      const name = r.shard ? (SHARD[r.id] ?? `Shard ${r.id}`) : (meta?.name ?? `Rune ${r.id}`)
      const treeName = r.shard ? 'Shards' : (meta?.tree ?? '')
      if (tree !== 'All' && treeName !== tree) continue
      if (needle && !name.toLowerCase().includes(needle)) continue
      out.push({
        key: `${r.shard ?? 'rune'}-${r.id}`,
        id: r.id,
        variant: r.shard,
        name,
        sub: r.shard ? `Shards · ${cap(r.shard)}` : `${treeName} · ${ROW_NAME[meta?.row ?? 0]}`,
        icon: (
          <Icon round src={`${CDN}/${r.shard ? shardIconPath(r.id) : meta?.icon}`} name={name} size={24} decorative />
        ),
        games: r.games,
        wins: r.wins,
        pick: total ? (100 * r.games) / total : 0,
        order: r.shard ? 1e4 + SHARD_ROWS.indexOf(r.shard) * 100 + (r.id % 100) : (meta?.order ?? 0),
        avg: avgs.get(group(r)) ?? 50,
      })
    }
    return sortStatRows(out, sort)
  }, [ready, data, tree, q, sort])
  return (
    <StatsShell
      title="Runes"
      sub="Every champion and role · newest stored patch · Emerald+ · merged from lolalytics and Blitz"
      current="runes"
      q={q}
      onQ={setQ}
      searchLabel="Find a rune"
      onSearch={onSearch}
      onNavigate={onNavigate}
      filters={<Segmented label="Tree" value={tree} options={FILTERS} onChange={setTree} />}
    >
      {state.status === 'loading' || pending ? (
        <TableSkeleton label="Loading runes" />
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
        <section aria-label="Rune win rates" className="overflow-hidden rounded-fc bg-raised seam">
          <StatTable
            rows={rows}
            noun="Rune"
            orderLabel="Tree order"
            sort={sort}
            onSort={setSort}
            bought={false}
            loadChampions={(r) => loadChampions(r.id, (r.variant as ShardSlot | null) ?? null)}
            names={data.champions}
            onNavigate={onNavigate}
            empty={q ? `No rune matches "${q}".` : 'No runes in this filter. Try All.'}
          />
        </section>
      )}
    </StatsShell>
  )
}
