import { type BuildAgg, type CrawledBuildAggregates, comparePatch } from '@towerdive/db'
import { type BuildCandidate, CRAWLER_MIN_GAMES, type Role } from '@towerdive/shared'
import { ROLE_SHARE_MIN } from '../tiers/merge.ts'

/**
 * Item kinds from Data Dragon: legendaries (no upgrade, >= 1600 gold, not boots), boots (Summoner's Rift boots built
 * straight from Boots of Speed: tier-3 boots upgrade from those, so they are not boots picks) and trinkets (never counted).
 */
export type ItemKinds = { legendary: ReadonlySet<number>; boots: ReadonlySet<number>; trinket?: ReadonlySet<number> }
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

/** Most picked first. */
const list = <K, T>(rows: BuildAgg<K>[], value: (r: BuildAgg<K>) => T) =>
  rows.sort((a, b) => b.n - a.n).map((r) => ({ games: r.n, wins: r.wins, value: value(r) }))
const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0)

/** Basic abilities in the order they reach rank 5 (never-maxed ones last, most levelled first). */
function maxOrder(levels: string[]): ('Q' | 'W' | 'E')[] {
  const at = (s: string) => {
    const idx = levels.flatMap((l, i) => (l === s ? [i] : []))
    return idx[4] ?? 100 - idx.length
  }
  return (['Q', 'W', 'E'] as const).slice().sort((a, b) => at(a) - at(b))
}

/**
 * One `riot` candidate per role from a champion's crawled block counts (`crawledBuildAggregates`, which classifies purchases in
 * SQL): the role's newest crawled patch when it has CRAWLER_MIN_GAMES games there, else the one before when that has more. Roles
 * under ROLE_SHARE_MIN of the champion's games on that patch are off-role. A game missing a block's columns (perks, purchases, ...)
 * still counts for the blocks it has; `blockGames` says how many games carried each block, which the merge needs for its
 * per-block threshold.
 */
export function riotBuildCandidates(agg: CrawledBuildAggregates, championKey: number): BuildCandidate[] {
  const games = (rows: BuildAgg<unknown>[], role: Role, patch: string) =>
    rows.filter((r) => r.role === role && r.patch === patch)
  const total = (patch: string) => sum(agg.base.filter((r) => r.patch === patch))
  return [...new Set(agg.base.map((r) => r.role))].flatMap((role) => {
    const patches = agg.base.filter((r) => r.role === role).map((r) => r.patch)
    const [newest, previous] = patches.sort((a, b) => comparePatch(b, a))
    if (!newest) return []
    const [n0, n1] = [sum(games(agg.base, role, newest)), previous ? sum(games(agg.base, role, previous)) : 0]
    const patch = previous && n0 < CRAWLER_MIN_GAMES && n1 > n0 ? previous : newest
    if (sum(games(agg.base, role, patch)) / (total(patch) || 1) < ROLE_SHARE_MIN) return []
    return [build(role, patch)]
  })

  function build(role: Role, patch: string): BuildCandidate {
    const of = <K>(rows: BuildAgg<K>[]) => games(rows, role, patch) as BuildAgg<K>[]
    const [base] = of(agg.base)
    const skills = new Map<
      string,
      { order: ('Q' | 'W' | 'E')[]; n: number; wins: number; levels: BuildAgg<('Q' | 'W' | 'E' | 'R')[]>[] }
    >()
    for (const r of of(agg.skills)) {
      const order = maxOrder(r.key)
      const e = skills.get(order.join('')) ?? { order, n: 0, wins: 0, levels: [] }
      e.n += r.n
      e.wins += r.wins
      e.levels.push(r)
      skills.set(order.join(''), e)
    }
    const [runes, spells, items] = [of(agg.runes), of(agg.spells), of(agg.itemGames)]
    return {
      source: 'riot' as const,
      championKey,
      role,
      patch,
      games: base?.n ?? 0,
      wins: base?.wins ?? 0,
      runes: list(runes, (r) => r.key),
      spells: list(spells, (r) => r.key),
      starterItems: list(of(agg.starters), (r) => r.key),
      coreItems: list(of(agg.cores), (r) => r.key),
      boots: list(of(agg.boots), (r) => r.key),
      situationalItems: list(of(agg.situational), (r) => r.key),
      skillOrder: [...skills.values()]
        .sort((a, b) => b.n - a.n)
        .map((e) => ({
          games: e.n,
          wins: e.wins,
          value: { levels: list(e.levels, (r) => r.key)[0]?.value ?? [], maxOrder: e.order },
        })),
      itemSlots: list(of(agg.slots), (r) => ({ ...r.key, minute: (r.x ?? 0) / 60 / r.n })),
      items: list(of(agg.items), (r) => r.key),
      runeStats: list(of(agg.runeStats), (r) =>
        r.key.shard ? { id: r.key.id, shard: r.key.shard } : { id: r.key.id },
      ),
      history: { all: [], emerald_plus: [] },
      variants: [],
      blockGames: {
        runes: sum(runes),
        runeStats: sum(runes),
        spells: sum(spells),
        skillOrder: sum(of(agg.skills)),
        starterItems: sum(items),
        coreItems: sum(items),
        boots: sum(items),
        situationalItems: sum(items),
        itemSlots: sum(items),
        items: sum(items),
      },
    }
  }
}
