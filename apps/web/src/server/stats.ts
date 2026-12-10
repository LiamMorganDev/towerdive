import { createServerFn } from '@tanstack/react-start'
import {
  type ChampionStat,
  type ChampionStatsResponse,
  type ItemSlotStat,
  type ItemStat,
  type RuneStat,
  type ShardSlot,
  shardSlotSchema,
} from '@towerdive/shared'
import type { ItemsStatic, RunesStatic } from '@towerdive/ui'
import { ddStatic, json } from './champion.ts'
import { itemCategory } from './pure.ts'

const api = () => process.env.API_URL ?? 'http://localhost:3000'

async function championNames() {
  const dd = await ddStatic()
  return { dd, champions: Object.fromEntries(dd.champions.map((c) => [Number(c.key), { id: c.id, name: c.name }])) }
}

/** Items page: every item's win rate overall and by buy slot + names, art version and shop categories. */
export const getItemsPage = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ items: ItemStat[]; slots: ItemSlotStat[]; data: ItemsStatic }> => {
    const [res, { dd, champions }] = await Promise.all([
      json<{ items: ItemStat[]; slots: ItemSlotStat[] }>(`${api()}/stats/items`),
      championNames(),
    ])
    const items: ItemsStatic['items'] = {}
    for (const [id, it] of Object.entries(dd.items)) {
      items[Number(id)] = { name: it.name, cat: itemCategory(it), gold: it.gold?.total ?? 0 }
    }
    return { ...res, data: { version: dd.version, items, champions } }
  },
)

/** Runes page: every rune and shard's win rate + names, art and tree positions from Data Dragon. */
export const getRunesPage = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ runes: RuneStat[]; data: RunesStatic }> => {
    const [res, { dd, champions }] = await Promise.all([
      json<{ runes: RuneStat[] }>(`${api()}/stats/runes`),
      championNames(),
    ])
    const runes: RunesStatic['runes'] = {}
    for (const [ti, style] of dd.styles.entries())
      for (const [row, slot] of style.slots.entries())
        for (const [i, r] of slot.runes.entries())
          runes[r.id] = { name: r.name, icon: r.icon, tree: style.name, row, order: ti * 1000 + row * 100 + i }
    return { runes: res.runes, data: { runes, champions } }
  },
)

const int = (v: unknown, max = 1e9) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('bad id')
  return n
}

/** Drill-down: the champions that build an item (optionally in one buy slot) most. */
export const getItemChampions = createServerFn({ method: 'GET' })
  .validator((d: { item: number; slot: number | null }) => ({
    item: int(d.item),
    slot: d.slot === null ? null : int(d.slot, 5),
  }))
  .handler(async ({ data }): Promise<ChampionStat[]> => {
    const q = data.slot ? `?slot=${data.slot}` : ''
    return (await json<ChampionStatsResponse>(`${api()}/stats/items/${data.item}/champions${q}`)).champions
  })

/** Drill-down: the champions that run a rune (optionally in one shard row) most. */
export const getRuneChampions = createServerFn({ method: 'GET' })
  .validator((d: { id: number; shard: ShardSlot | null }) => ({
    id: int(d.id),
    shard: d.shard === null ? null : shardSlotSchema.parse(d.shard),
  }))
  .handler(async ({ data }): Promise<ChampionStat[]> => {
    const q = data.shard ? `?shard=${data.shard}` : ''
    return (await json<ChampionStatsResponse>(`${api()}/stats/runes/${data.id}/champions${q}`)).champions
  })
