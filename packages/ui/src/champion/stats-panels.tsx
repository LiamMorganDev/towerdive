import type { MergedBuild } from '@towerdive/shared'
import { type ReactNode, useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { isStatsLow } from '../lib/sample.ts'
import { itemHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { avgWr, mins, NoData, pc, ShowAll, WrVs, wrOf } from '../stats/parts.tsx'
import { AppLink, compact } from '../tiers/parts.tsx'

export type ItemArt = (id: number, size?: number, decorative?: boolean, tabIndex?: number) => ReactNode

const ORD = ['1st', '2nd', '3rd', '4th', '5th']
const SLOTS = [1, 2, 3, 4, 5]
const TOP_ITEMS = 15
const LOW = <span className="sr-only"> Low sample.</span>

/** Item win rate by buy slot: the top 3 items per slot, each against that slot's average. */
export function SlotsPanel({ b, item }: { b: MergedBuild; item: ItemArt }) {
  const bySlot = SLOTS.map((k) => {
    const rows = b.itemSlots
      .filter((r) => r.value.slot === k)
      .map((r) => ({ item: r.value.item, minute: r.value.minute, games: r.games, wins: r.wins }))
      .sort((x, y) => y.games - x.games)
    return { k, rows, total: rows.reduce((s, r) => s + r.games, 0), avg: avgWr(rows) }
  })
  const none = b.itemSlots.length === 0
  return (
    <Panel title="Items by buy slot" aside={none ? undefined : '1st to 5th completed item'}>
      {none ? (
        <NoData />
      ) : (
        <div className="@container">
          <div className="grid grid-cols-[52px_repeat(3,minmax(0,1fr))] gap-2 px-4 py-2 label-caps text-11 text-fg-faint seam-b @max-[520px]:hidden">
            <span>Slot</span>
            <span className="col-span-3">Top 3 · win rate vs slot average · pick · sample · bought at</span>
          </div>
          <ul>
            {bySlot.map(({ k, rows, total, avg }) => (
              <li
                key={k}
                className="grid grid-cols-[52px_repeat(3,minmax(0,1fr))] items-center gap-2 px-4 py-2.5 not-last:seam-b @max-[520px]:grid-cols-3"
              >
                <span className="label-caps text-13 @max-[520px]:col-span-full">
                  {ORD[k - 1]}
                  <span className="sr-only"> item</span>
                </span>
                {rows.length === 0 && <span className="col-span-3 text-13 text-fg-faint">No data</span>}
                {rows.slice(0, 3).map((r) => (
                  <div
                    key={r.item}
                    className={cn(
                      'flex min-w-0 items-center gap-2 @max-[520px]:flex-col @max-[520px]:items-start @max-[520px]:gap-1',
                      isStatsLow(r.games) && 'text-fg-faint',
                    )}
                  >
                    {item(r.item, 32)}
                    <span className="text-13 leading-tight">
                      <WrVs wins={r.wins} games={r.games} avg={avg} />
                      {isStatsLow(r.games) && LOW}
                      <br />
                      <span className="text-12 text-fg-faint">
                        {pc((100 * r.games) / total, 0)} pick · {compact(r.games)}
                      </span>
                      <br />
                      <span className="text-12 text-fg-faint">Bought {r.minute == null ? '—' : mins(r.minute)}</span>
                    </span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

type SortKey = 'name' | 'pick' | 'wr' | 'games'
const COLS: { key: SortKey; label: string; end?: boolean }[] = [
  { key: 'name', label: 'Item' },
  { key: 'pick', label: 'Bought in' },
  { key: 'wr', label: 'Win', end: true },
  { key: 'games', label: 'Games', end: true },
]
const GRID = 'grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_88px_52px] items-center gap-2.5 px-4'

/** Item win rate in any slot: pick-share bars, win rate ▲▼ against the champion's own; every column sorts. */
export function ItemsPanel({ b, item, name }: { b: MergedBuild; item: ItemArt; name: (id: number) => string }) {
  const [all, setAll] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'pick', dir: -1 })
  // Items come from fewer sources than the build total, so the 1st-slot sample is the fairer "every game".
  const slot1 = b.itemSlots.filter((r) => r.value.slot === 1).reduce((s, r) => s + r.games, 0)
  const denom = slot1 || b.games
  const pick = (r: { games: number }) => (denom ? (100 * r.games) / denom : 0)
  const max = Math.max(...b.items.map(pick), 1)
  // Bought in and Games both follow games; name sorts A–Z, the rest high first on the first click.
  const by: Record<SortKey, (x: MergedBuild['items'][number], y: MergedBuild['items'][number]) => number> = {
    name: (x, y) => name(x.value).localeCompare(name(y.value)),
    pick: (x, y) => x.games - y.games,
    games: (x, y) => x.games - y.games,
    wr: (x, y) => wrOf(x) - wrOf(y) || x.games - y.games,
  }
  const rows = [...b.items].sort((x, y) => sort.dir * by[sort.key](x, y))
  const shown = all ? rows : rows.slice(0, TOP_ITEMS)
  const avg = wrOf(b)
  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'name' ? 1 : -1 }))
  return (
    <Panel title="Item win rates" aside={rows.length ? 'any slot' : undefined}>
      {!rows.length ? (
        <NoData />
      ) : (
        <div>
          <div className={cn(GRID, 'py-2 seam-b')}>
            {COLS.map((c) => {
              const on = sort.key === c.key
              return (
                <span key={c.key} className={cn(c.end && 'text-right')}>
                  <button
                    type="button"
                    onClick={() => toggle(c.key)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1 label-caps text-11 hover:text-fg',
                      on ? 'text-fg' : 'text-fg-faint',
                    )}
                  >
                    {c.label}
                    <span aria-hidden="true">{on ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
                    <span className="sr-only">
                      {on ? `, sorted ${sort.dir === 1 ? 'ascending' : 'descending'}` : ', sort'}
                    </span>
                  </button>
                </span>
              )
            })}
          </div>
          <ul>
            {shown.map((r) => (
              <li key={r.value} className={cn(GRID, 'py-1.5 not-last:seam-b', isStatsLow(r.games) && 'text-fg-faint')}>
                <span className="flex min-w-0 items-center gap-2">
                  {item(r.value, 24, true, -1)}
                  <AppLink
                    href={itemHref(r.value, name(r.value))}
                    className="truncate text-13 font-semibold hover:underline"
                  >
                    {name(r.value)}
                  </AppLink>
                </span>
                <span className="grid grid-cols-[1fr_44px] items-center gap-2">
                  <span aria-hidden="true" className="h-2 overflow-hidden rounded-[3px] bg-seam">
                    <span className="block h-full bg-fg-sub grow-in" style={{ width: `${(100 * pick(r)) / max}%` }} />
                  </span>
                  <span className="text-12 text-fg-sub">{pc(pick(r), 0)}</span>
                </span>
                <span className="text-13">
                  <WrVs wins={r.wins} games={r.games} avg={avg} className="w-full" />
                  {isStatsLow(r.games) && LOW}
                </span>
                <span className="text-right text-12 text-fg-faint tabular-nums">{compact(r.games)}</span>
              </li>
            ))}
          </ul>
          {rows.length > TOP_ITEMS && <ShowAll open={all} total={rows.length} onToggle={() => setAll(!all)} />}
        </div>
      )}
    </Panel>
  )
}
