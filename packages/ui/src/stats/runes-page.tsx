import type { RuneStat } from '@towerdive/shared'
import { useMemo, useState } from 'react'
import { Icon } from '../components/icon.tsx'
import { mergeShards, SHARD, SHARD_ROWS, shardIconPath } from '../lib/shards.ts'
import { runeHref, shardHref } from '../lib/slug.ts'
import { type Navigate, Segmented } from '../tiers/parts.tsx'
import { StatsMessage, StatsShell, TableSkeleton } from './page-shell.tsx'
import { avgWr } from './parts.tsx'
import { type StatRow, type StatSort, StatTable, sortStatRows } from './stat-table.tsx'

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

export function RunesPage(props: RunesPageProps) {
  const { state, data, onRetry, onNavigate, pending } = props
  const [tree, setTree] = useState('All')
  const [sort, setSort] = useState<StatSort>('games')
  const [q, setQ] = useState('')
  const ready = state.status === 'ready' ? state : null
  const rows = useMemo(() => {
    if (!ready) return []
    // One row per shard (it can sit in several slots); the per-slot split stays on the shard page.
    const list = [...ready.runes.filter((r) => !r.shard), ...mergeShards(ready.runes)]
    // Every game takes exactly one keystone, so the keystone games are "all games": the denominator for every pick.
    const total = list.reduce((a, r) => a + (!r.shard && data.runes[r.id]?.row === 0 ? r.games : 0), 0)
    const group = (r: RuneStat) => (r.shard ? 'shards' : `${data.runes[r.id]?.tree}-${data.runes[r.id]?.row}`)
    const avgs = new Map<string, number>()
    for (const g of new Set(list.map(group))) avgs.set(g, avgWr(list.filter((r) => group(r) === g)))
    const needle = q.trim().toLowerCase()
    const out: StatRow[] = []
    for (const r of list) {
      const meta = data.runes[r.id]
      if (!r.shard && !meta) continue // not a rune Data Dragon knows
      const name = r.shard ? (SHARD[r.id] ?? `Shard ${r.id}`) : (meta?.name ?? `Rune ${r.id}`)
      const treeName = r.shard ? 'Shards' : (meta?.tree ?? '')
      if (tree !== 'All' && treeName !== tree) continue
      if (needle && !name.toLowerCase().includes(needle)) continue
      out.push({
        key: `${r.shard ?? 'rune'}-${r.id}`,
        href: r.shard ? shardHref(r.id) : runeHref(r.id, meta?.name),
        name,
        sub: r.shard ? 'Shards' : `${treeName} · ${ROW_NAME[meta?.row ?? 0]}`,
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
        <section
          aria-label="Rune win rates"
          data-enter=""
          className="overflow-hidden rounded-fc bg-raised seam panel-rim"
        >
          <StatTable
            rows={rows}
            noun="Rune"
            orderLabel="Tree order"
            sort={sort}
            onSort={setSort}
            bought={false}
            onNavigate={onNavigate}
            empty={q ? `No rune matches "${q}".` : 'No runes in this filter. Try All.'}
          />
        </section>
      )}
    </StatsShell>
  )
}
