import { type CrawledBuildRow, comparePatch } from '@towerdive/db'
import { type BuildCandidate, CRAWLER_MIN_GAMES, type Role } from '@towerdive/shared'
import { ROLE_SHARE_MIN } from '../tiers/merge.ts'

/**
 * Item kinds from Data Dragon: legendaries (no upgrade, >= 1600 gold, not boots), boots (Summoner's Rift boots built
 * straight from Boots of Speed: tier-3 boots upgrade from those, so they are not boots picks) and trinkets (never counted).
 */
export type ItemKinds = { legendary: ReadonlySet<number>; boots: ReadonlySet<number>; trinket?: ReadonlySet<number> }
/** Starting items = bought before this game second; core = the first CORE_SIZE legendaries in order; the rest are situational. */
const STARTER_BEFORE_SEC = 90
const CORE_SIZE = 3
const MAX_SLOTS = 5

const DD = 'https://ddragon.leagueoflegends.com'
let cache: { at: number; kinds: Promise<ItemKinds> } | undefined

/** Item kinds from the latest Data Dragon patch, cached for an hour per process. */
export function itemKinds(): Promise<ItemKinds> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.kinds
  const kinds = (async () => {
    const [version] = (await (await fetch(`${DD}/api/versions.json`)).json()) as string[]
    const res = await fetch(`${DD}/cdn/${version}/data/en_US/item.json`)
    if (!res.ok) throw new Error(`ddragon item.json → ${res.status}`)
    const { data } = (await res.json()) as {
      data: Record<
        string,
        { into?: string[]; from?: string[]; tags?: string[]; maps?: Record<string, boolean>; gold: { total: number } }
      >
    }
    const idsOf = (pick: (i: (typeof data)[string]) => boolean) =>
      new Set(
        Object.entries(data)
          .filter(([, i]) => pick(i))
          .map(([id]) => Number(id)),
      )
    return {
      boots: idsOf((i) => !!i.tags?.includes('Boots') && i.maps?.['11'] === true && !!i.from?.includes('1001')),
      legendary: idsOf((i) => !i.into?.length && !i.tags?.includes('Boots') && i.gold.total >= 1600),
      trinket: idsOf((i) => !!i.tags?.includes('Trinket')),
    }
  })()
  cache = { at: Date.now(), kinds }
  kinds.catch(() => (cache = undefined))
  return kinds
}

/** Counts of one kind of option: how many games chose it and won. */
class Tally<V> {
  readonly m = new Map<string, { games: number; wins: number; value: V; x: number }>()
  add(key: string, value: V, win: boolean, x = 0) {
    const e = this.m.get(key) ?? { games: 0, wins: 0, value, x: 0 }
    e.games++
    e.x += x
    if (win) e.wins++
    this.m.set(key, e)
  }
  /** Most picked first. */
  list<T = V>(value: (e: { games: number; value: V; x: number }) => T = (e) => e.value as unknown as T) {
    return [...this.m.values()]
      .sort((a, b) => b.games - a.games)
      .map((e) => ({ games: e.games, wins: e.wins, value: value(e) }))
  }
}
const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b)

/** Basic abilities in the order they reach rank 5 (never-maxed ones last, most levelled first). */
function maxOrder(levels: string[]): ('Q' | 'W' | 'E')[] {
  const at = (s: string) => {
    const idx = levels.flatMap((l, i) => (l === s ? [i] : []))
    return idx[4] ?? 100 - idx.length
  }
  return (['Q', 'W', 'E'] as const).slice().sort((a, b) => at(a) - at(b))
}

/**
 * One `riot` candidate per role from a champion's crawled rows: the role's newest crawled patch when it has
 * CRAWLER_MIN_GAMES rows there, else the one before when that has more. Roles under ROLE_SHARE_MIN of the champion's games on that patch are off-role.
 * A row missing a block's columns (perks, purchases, ...) still counts for the blocks it has; `blockGames` says how many
 * games carried each block, which the merge needs for its per-block threshold.
 */
export function riotBuildCandidates(rows: CrawledBuildRow[], championKey: number, kinds: ItemKinds): BuildCandidate[] {
  const perPatch = (rs: CrawledBuildRow[]) => Map.groupBy(rs, (r) => r.patch)
  const total = perPatch(rows)
  return [...Map.groupBy(rows, (r) => r.role)].flatMap(([role, roleRows]) => {
    const counts = perPatch(roleRows)
    const [newest, previous] = [...counts.keys()].sort((a, b) => comparePatch(b, a))
    if (!newest) return []
    const [n0, n1] = [counts.get(newest)?.length ?? 0, previous ? (counts.get(previous)?.length ?? 0) : 0]
    const patch = previous && n0 < CRAWLER_MIN_GAMES && n1 > n0 ? previous : newest
    const rs = counts.get(patch) ?? []
    if (rs.length / (total.get(patch)?.length ?? 1) < ROLE_SHARE_MIN) return []
    return [build(role, patch, rs)]
  })

  function build(role: Role, patch: string, rs: CrawledBuildRow[]): BuildCandidate {
    const runes = new Tally<{ primaryStyle: number; subStyle: number; perks: number[]; shards: number[] }>()
    const runeStats = new Tally<{ id: number; shard?: 'offense' | 'flex' | 'defense' }>()
    const spells = new Tally<number[]>()
    const skills = new Tally<('Q' | 'W' | 'E')[]>()
    const levelsOf = new Map<string, Tally<('Q' | 'W' | 'E' | 'R')[]>>() // per max order: its most common level-up sequence
    const starters = new Tally<number[]>()
    const cores = new Tally<number[]>()
    const boots = new Tally<number>()
    const situational = new Tally<number>()
    const slots = new Tally<{ slot: number; item: number }>()
    const items = new Tally<number>()
    const n = { runes: 0, spells: 0, skills: 0, items: 0 }
    for (const r of rs) {
      const { win } = r
      if (r.spells?.length === 2) {
        spells.add(sorted(r.spells).join(), r.spells, win)
        n.spells++
      }
      if (r.primaryStyle != null && r.subStyle != null && r.perks?.length === 6 && r.shards?.length === 3) {
        const page = { primaryStyle: r.primaryStyle, subStyle: r.subStyle, perks: r.perks, shards: r.shards }
        runes.add(`${r.primaryStyle}/${r.subStyle}/${sorted(r.perks)}/${r.shards}`, page, win)
        for (const id of r.perks) runeStats.add(String(id), { id }, win)
        r.shards.forEach((id, i) => {
          const shard = (['offense', 'flex', 'defense'] as const)[i] ?? 'offense' // 3 shards, checked above
          runeStats.add(`${id}/${shard}`, { id, shard }, win)
        })
        n.runes++
      }
      const lv = r.skillOrder as ('Q' | 'W' | 'E' | 'R')[] | null
      if (lv?.length) {
        const order = maxOrder(lv)
        const key = order.join('')
        skills.add(key, order, win)
        const t = levelsOf.get(key) ?? new Tally()
        t.add(lv.join(''), lv, win)
        levelsOf.set(key, t)
        n.skills++
      }
      if (r.itemPurchases?.length) {
        n.items++
        const buys = r.itemPurchases
        const starter = [
          ...new Set(
            buys.filter((b) => b.atSec < STARTER_BEFORE_SEC && !kinds.trinket?.has(b.itemId)).map((b) => b.itemId),
          ),
        ]
        if (starter.length) starters.add(sorted(starter).join(), sorted(starter), win)
        const done = buys.filter(
          (b, i) => kinds.legendary.has(b.itemId) && buys.findIndex((x) => x.itemId === b.itemId) === i,
        )
        if (done.length) {
          const core = done.slice(0, CORE_SIZE).map((b) => b.itemId)
          cores.add(core.join(), core, win)
        }
        for (const b of done.slice(CORE_SIZE)) situational.add(String(b.itemId), b.itemId, win)
        done.slice(0, MAX_SLOTS).forEach((b, i) => {
          slots.add(`${i + 1}/${b.itemId}`, { slot: i + 1, item: b.itemId }, win, b.atSec / 60)
        })
        const pair = buys.find((b) => kinds.boots.has(b.itemId))
        if (pair) boots.add(String(pair.itemId), pair.itemId, win)
        for (const id of new Set([...done.map((b) => b.itemId), ...(pair ? [pair.itemId] : [])])) {
          items.add(String(id), id, win)
        }
      }
    }
    return {
      source: 'riot' as const,
      championKey,
      role,
      patch,
      games: rs.length,
      wins: rs.filter((r) => r.win).length,
      runes: runes.list(),
      spells: spells.list(),
      starterItems: starters.list(),
      coreItems: cores.list(),
      boots: boots.list(),
      situationalItems: situational.list(),
      skillOrder: skills.list((e) => ({
        levels: levelsOf.get(e.value.join(''))?.list()[0]?.value ?? [],
        maxOrder: e.value,
      })),
      itemSlots: slots.list((e) => ({ ...e.value, minute: e.x / e.games })),
      items: items.list(),
      runeStats: runeStats.list(),
      history: { all: [], emerald_plus: [] },
      variants: [],
      blockGames: {
        runes: n.runes,
        runeStats: n.runes,
        spells: n.spells,
        skillOrder: n.skills,
        starterItems: n.items,
        coreItems: n.items,
        boots: n.items,
        situationalItems: n.items,
        itemSlots: n.items,
        items: n.items,
      },
    }
  }
}
