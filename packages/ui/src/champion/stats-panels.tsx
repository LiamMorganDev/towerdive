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

/** Item win rate in any slot: a pick-share bar list, win rate ▲▼ against the champion's own. */
export function ItemsPanel({ b, item, name }: { b: MergedBuild; item: ItemArt; name: (id: number) => string }) {
  const [all, setAll] = useState(false)
  const rows = [...b.items].sort((x, y) => y.games - x.games)
  // Items come from fewer sources than the build total, so the 1st-slot sample is the fairer "every game".
  const slot1 = b.itemSlots.filter((r) => r.value.slot === 1).reduce((s, r) => s + r.games, 0)
  const denom = slot1 || b.games
  const picks = rows.map((r) => (denom ? (100 * r.games) / denom : 0))
  const max = Math.max(...picks, 1)
  const shown = all ? rows : rows.slice(0, TOP_ITEMS)
  const avg = wrOf(b)
  return (
    <Panel title="Item win rates" aside={rows.length ? 'any slot' : undefined}>
      {!rows.length ? (
        <NoData />
      ) : (
        <div>
          <div
            aria-hidden="true"
            className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_100px] items-center gap-2.5 px-4 py-2 label-caps text-11 text-fg-faint seam-b"
          >
            <span>Item</span>
            <span>Bought in</span>
            <span className="text-right">Win</span>
          </div>
          <ul>
            {shown.map((r, i) => (
              <li
                key={r.value}
                className={cn(
                  'grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_100px] items-center gap-2.5 px-4 py-1.5 not-last:seam-b',
                  isStatsLow(r.games) && 'text-fg-faint',
                )}
              >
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
                    <span
                      className="block h-full bg-fg-sub grow-in"
                      style={{ width: `${(100 * (picks[i] ?? 0)) / max}%` }}
                    />
                  </span>
                  <span className="text-12 text-fg-sub">
                    <span className="sr-only">Bought in </span>
                    {pc(picks[i] ?? 0, 0)}
                  </span>
                </span>
                <span className="text-13">
                  <WrVs wins={r.wins} games={r.games} avg={avg} className="w-full" />
                  {isStatsLow(r.games) && LOW}
                </span>
              </li>
            ))}
          </ul>
          {rows.length > TOP_ITEMS && <ShowAll open={all} total={rows.length} onToggle={() => setAll(!all)} />}
        </div>
      )}
    </Panel>
  )
}
