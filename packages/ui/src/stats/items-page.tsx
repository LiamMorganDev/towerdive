import type { ChampionStat, ItemSlotStat, ItemStat, RiotId } from '@towerdive/shared'
import { useMemo, useState } from 'react'
import { Icon } from '../components/icon.tsx'
import { compact, type Navigate, Segmented } from '../tiers/parts.tsx'
import { StatsMessage, StatsShell, TableSkeleton } from './page-shell.tsx'
import { avgWr } from './parts.tsx'
import { type ChampionNames, type StatRow, type StatSort, StatTable, sortStatRows } from './stat-table.tsx'

export type ItemCategory = 'ad' | 'ap' | 'def' | 'boots'
export type ItemsStatic = {
  /** Data Dragon version the item art uses. */
  version: string
  /** Every item: name, shop category (from Data Dragon tags) and total gold, for "Shop order". */
  items: Record<number, { name: string; cat: ItemCategory | null; gold: number }>
  champions: ChampionNames
}
export type ItemsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: ItemStat[]; slots: ItemSlotStat[] }

export type ItemsPageProps = {
  state: ItemsState
  data: ItemsStatic
  /** `slot` is null for any slot. */
  loadChampions: (item: number, slot: number | null) => Promise<ChampionStat[]>
  onRetry?: (() => void) | undefined
  onSearch?: ((id: RiotId) => void) | undefined
  onNavigate?: Navigate | undefined
  /** Reloading: show skeleton rows. */
  pending?: boolean | undefined
}

const CATEGORIES: { value: 'all' | ItemCategory; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ad', label: 'Attack' },
  { value: 'ap', label: 'Ability power' },
  { value: 'def', label: 'Defense' },
  { value: 'boots', label: 'Boots' },
]
const CAT_ORDER: Record<ItemCategory, number> = { ad: 0, ap: 1, def: 2, boots: 3 }
const SLOT_LABELS = [1, 2, 3, 4, 5].map((n) => ({
  value: String(n),
  label: ['1st', '2nd', '3rd', '4th', '5th'][n - 1] ?? '',
}))

export function ItemsPage(props: ItemsPageProps) {
  const { state, data, loadChampions, onRetry, onSearch, onNavigate, pending } = props
  const [cat, setCat] = useState<'all' | ItemCategory>('all')
  const [view, setView] = useState<'any' | 'slot'>('any')
  const [slot, setSlot] = useState('1')
  const [sort, setSort] = useState<StatSort>('games')
  const [q, setQ] = useState('')
  const ready = state.status === 'ready' ? state : null
  const total = useMemo(
    () => (ready ? ready.slots.filter((s) => s.slot === 1).reduce((a, s) => a + s.games, 0) : 0),
    [ready],
  )
  const rows = useMemo(() => {
    if (!ready) return []
    const bySlot = view === 'slot'
    const src: { item: number; games: number; wins: number; minute?: number | null }[] = bySlot
      ? ready.slots.filter((s) => s.slot === Number(slot))
      : ready.items
    // The ▲▼ baseline is the whole slot (or every item), not the category you filtered to.
    const avg = avgWr(src)
    // Every game reaches a 1st item, so that sample is the "all games" an any-slot pick is out of.
    const denom = bySlot ? src.reduce((a, s) => a + s.games, 0) : total || src.reduce((a, s) => a + s.games, 0)
    const needle = q.trim().toLowerCase()
    const out: StatRow[] = []
    for (const s of src) {
      const meta = data.items[s.item]
      const name = meta?.name ?? `Item ${s.item}`
      if (cat !== 'all' && meta?.cat !== cat) continue
      if (needle && !name.toLowerCase().includes(needle)) continue
      out.push({
        key: `${s.item}-${bySlot ? slot : 'any'}`,
        id: s.item,
        variant: bySlot ? slot : null,
        name,
        icon: (
          <Icon
            src={`https://ddragon.leagueoflegends.com/cdn/${data.version}/img/item/${s.item}.png`}
            name={name}
            size={24}
            decorative
          />
        ),
        games: s.games,
        wins: s.wins,
        pick: denom ? (100 * s.games) / denom : 0,
        minute: bySlot ? (s.minute ?? null) : undefined,
        order: (meta?.cat ? CAT_ORDER[meta.cat] : 9) * 1e5 + (meta?.gold ?? 0),
        avg,
      })
    }
    return sortStatRows(out, sort)
  }, [ready, data, view, slot, cat, q, sort, total])
  const sub = `Every champion and role · newest stored patch · Emerald+${total ? ` · ${compact(total)} games` : ''}, merged from lolalytics and Blitz`
  return (
    <StatsShell
      title="Items"
      sub={sub}
      current="items"
      q={q}
      onQ={setQ}
      searchLabel="Find an item"
      onSearch={onSearch}
      onNavigate={onNavigate}
      filters={
        <>
          <Segmented label="Category" value={cat} options={CATEGORIES} onChange={setCat} />
          <Segmented
            label="View"
            value={view}
            options={[
              { value: 'any', label: 'Any slot' },
              { value: 'slot', label: 'By slot' },
            ]}
            onChange={setView}
          />
          {view === 'slot' && <Segmented label="Slot" value={slot} options={SLOT_LABELS} onChange={setSlot} />}
        </>
      }
    >
      {state.status === 'loading' || pending ? (
        <TableSkeleton label="Loading items" />
      ) : state.status === 'error' ? (
        <StatsMessage
          error
          title="Couldn't load item stats"
          body={state.message}
          action={onRetry && { label: 'Try again', onClick: onRetry }}
        />
      ) : state.items.length === 0 ? (
        <StatsMessage title="No item stats yet" body="They arrive with the next build refresh, every 4 hours." />
      ) : (
        <section aria-label="Item win rates" className="overflow-hidden rounded-fc bg-raised seam">
          <StatTable
            rows={rows}
            noun="Item"
            orderLabel="Shop order"
            sort={sort}
            onSort={setSort}
            bought={view === 'slot'}
            loadChampions={(r) => loadChampions(r.id, r.variant ? Number(r.variant) : null)}
            names={data.champions}
            onNavigate={onNavigate}
            empty={q ? `No item matches "${q}".` : 'No items in this filter. Try All.'}
          />
        </section>
      )}
    </StatsShell>
  )
}
