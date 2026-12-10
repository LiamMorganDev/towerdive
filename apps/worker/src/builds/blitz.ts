// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and shape: docs/BUILD_SOURCES.md#blitz.
import {
  type BuildCandidate,
  type BuildSource,
  buildCandidateSchema,
  type Role,
  type ShardSlot,
} from '@towerdive/shared'
import { sleep } from '../profiles/http.ts'
import { getJson, mainRoles } from './http.ts'

// Blitz uses Riot's position names, same as Role.
const POSITIONS: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const SKILLS = ['Q', 'W', 'E', 'R'] as const

type Sample = { games: number; wins: number }
/** One named build tag ("Bruiser", ...); a position returns a few, each a disjoint slice of the games. */
export type BlitzTag = Sample & {
  patch: string
  keystone: (Sample & { keystone_id: number; treeId: number })[]
  /** Single rune stats: `index` 0-2 = rows of the primary tree, 3-4 = rows of the secondary tree. */
  runes: (Sample & { runeId: number; treeId: number; index: number })[]
  shards: Record<'offenseShard' | 'flexShard' | 'defenseShard', (Sample & { shard_id: string })[]>
  summonerSpells: (Sample & { summonerSpellIds: number[] })[]
  startingItems: (Sample & { itemIds: string[] })[]
  coreItems: (Sample & { itemIds: string })[]
  situationalItems: (Sample & { itemId: number })[]
  skillOrders: (Sample & { skillOrder: number[] })[]
}
export type BlitzBuilds = { data: BlitzTag[] }
/** One row of `champion_item_stats`; `item_slot` is "ALL" or "1".."6". */
export type BlitzItemRow = { item_id: number; item_slot: string; num_games: number; num_wins: number; patch: string }
export type BlitzItems = { data: BlitzItemRow[] }

const most = <T extends { games: number }>(xs: T[]): T => {
  const [first, ...rest] = xs
  if (!first) throw new Error('blitz: empty option list')
  return rest.reduce((a, b) => (b.games > a.games ? b : a), first)
}

/** Blitz has no full rune pages, only per-rune stats: build the most-picked page from the most-picked rune per slot. */
function runePage(t: BlitzTag) {
  const key = most(t.keystone)
  const row = (tree: number, index: number, not?: number) =>
    most(t.runes.filter((r) => r.treeId === tree && r.index === index && r.runeId !== not))
  const subTree = most(
    Object.entries(
      t.runes
        .filter((r) => r.treeId !== key.treeId && r.index >= 3)
        .reduce<Record<number, number>>((acc, r) => ({ ...acc, [r.treeId]: (acc[r.treeId] ?? 0) + r.games }), {}),
    ).map(([tree, games]) => ({ tree: Number(tree), games })),
  ).tree
  const sub1 = row(subTree, 3)
  return {
    games: key.games,
    wins: key.wins,
    value: {
      primaryStyle: key.treeId,
      subStyle: subTree,
      perks: [
        key.keystone_id,
        ...[0, 1, 2].map((i) => row(key.treeId, i).runeId),
        sub1.runeId,
        row(subTree, 4, sub1.runeId).runeId,
      ],
      shards: [t.shards.offenseShard, t.shards.flexShard, t.shards.defenseShard].map((s) => Number(most(s).shard_id)),
    },
  }
}

const SHARD_SLOTS = { offenseShard: 'offense', flexShard: 'flex', defenseShard: 'defense' } as const satisfies Record<
  keyof BlitzTag['shards'],
  ShardSlot
>

/** Single rune and shard stats: keystones, minors, and the shard picked in each of the three rows. */
function runeRows(t: BlitzTag) {
  const perks = [
    ...t.keystone.map((k) => ({ ...k, id: k.keystone_id })),
    ...t.runes.map((r) => ({ ...r, id: r.runeId })),
  ].map(({ games, wins, id }) => ({ games, wins, value: { id } as { id: number; shard?: ShardSlot } }))
  const shards = Object.entries(SHARD_SLOTS).flatMap(([row, shard]) =>
    t.shards[row as keyof BlitzTag['shards']].map((s) => ({
      games: s.games,
      wins: s.wins,
      value: { id: Number(s.shard_id), shard },
    })),
  )
  return [...perks, ...shards]
}

/** Basic skills ordered by the level they reach 5 points (max order), most-levelled first if never maxed. */
function maxOrder(levels: number[]) {
  const reached = (skill: number) => {
    let points = 0
    const at = levels.findIndex((s) => s === skill && ++points === 5)
    return at < 0 ? 99 - points : at
  }
  return [1, 2, 3].sort((a, b) => reached(a) - reached(b)).map((s) => SKILLS[s - 1] as 'Q' | 'W' | 'E')
}

/** Sum samples of the same option across tags (a tag is one slice of the position's games). */
function tally<T>(rows: (Sample & { value: T })[], key: (v: T) => string) {
  const out = new Map<string, Sample & { value: T }>()
  for (const r of rows) {
    const o = out.get(key(r.value))
    if (o) {
      o.games += r.games
      o.wins += r.wins
    } else out.set(key(r.value), { ...r })
  }
  return [...out.values()].sort((a, b) => b.games - a.games)
}

export function parseBlitzBuilds(championKey: number, role: Role, res: BlitzBuilds): BuildCandidate | null {
  const tags = res.data
  const [first] = tags
  if (!first) return null
  const flat = <T>(f: (t: BlitzTag) => (Sample & { value: T })[]) => tags.flatMap(f)
  const ids = (a: string[]) => a.map(Number)
  return buildCandidateSchema.parse({
    source: 'blitz',
    championKey,
    role,
    patch: first.patch,
    games: tags.reduce((s, t) => s + t.games, 0),
    wins: tags.reduce((s, t) => s + t.wins, 0),
    runes: tally(tags.map(runePage), (v) => `${v.primaryStyle}/${v.subStyle}/${v.perks}/${v.shards}`),
    spells: tally(
      flat((t) => t.summonerSpells.map((o) => ({ ...o, value: o.summonerSpellIds }))),
      String,
    ),
    starterItems: tally(
      flat((t) => t.startingItems.map((o) => ({ ...o, value: ids(o.itemIds) }))),
      String,
    ),
    coreItems: tally(
      flat((t) => t.coreItems.map((o) => ({ ...o, value: ids(o.itemIds.split(',')) }))),
      String,
    ),
    // shortcut: Blitz lists boots inside the core path (like u.gg), so no separate boots block.
    boots: [],
    situationalItems: tally(
      flat((t) => t.situationalItems.map((o) => ({ ...o, value: o.itemId }))),
      String,
    ),
    runeStats: tally(flat(runeRows), (v) => `${v.id}/${v.shard ?? ''}`),
    skillOrder: tally(
      flat((t) =>
        t.skillOrders.map((o) => ({
          ...o,
          value: { levels: o.skillOrder.map((s) => SKILLS[s - 1]), maxOrder: maxOrder(o.skillOrder) },
        })),
      ),
      (v) => v.maxOrder.join(''),
    ),
  })
}

const SLOTS = [1, 2, 3, 4, 5] as const

/** Item win rates from the overall response (`items`) and the five per-slot responses; rows from another patch are dropped. */
export function parseBlitzItems(patch: string, overall: BlitzItems, slots: BlitzItems[]) {
  const rows = (res: BlitzItems) => res.data.filter((r) => r.patch === patch)
  const sample = <T>(r: BlitzItemRow, value: T) => ({ games: r.num_games, wins: r.num_wins, value })
  return {
    items: rows(overall).map((r) => sample(r, r.item_id)),
    itemSlots: slots.flatMap((res, i) => rows(res).map((r) => sample(r, { slot: SLOTS[i], item: r.item_id }))),
  }
}

export const blitzItemsUrl = (championKey: number, position: Role, slot?: number) =>
  `https://data.v2.iesdev.com/api/v1/query_objects/prod/lol/champion_item_stats?champion_id=${championKey}&individual_position=${position}&queue_id=RANKED_SOLO_5X5&tier=EMERALD%2B${slot ? `&item_slot=${slot}` : ''}`

export const blitzUrl = (championKey: number, position: Role) =>
  `https://data.v2.iesdev.com/api/v1/query_objects/prod/lol/champion_builds_tags?champion_id=${championKey}&queue_id=RANKED_SOLO_5X5&individual_position=${position}`

/** Pause between item requests, so a champion's burst of 6 per role stays polite (the queue limiter counts jobs, not requests). */
const ITEM_PAUSE_MS = 250

export function createBlitz(
  fetchJson: (url: string) => Promise<unknown> = getJson,
  pauseMs = ITEM_PAUSE_MS,
): BuildSource {
  /** Adds item win rates; a failed item request leaves the build as is (the rest of the role is still good). */
  const withItems = async (c: BuildCandidate): Promise<BuildCandidate> => {
    try {
      const overall = (await fetchJson(blitzItemsUrl(c.championKey, c.role))) as BlitzItems
      const slots: BlitzItems[] = []
      for (const slot of SLOTS) {
        await sleep(pauseMs)
        slots.push((await fetchJson(blitzItemsUrl(c.championKey, c.role, slot))) as BlitzItems)
      }
      return buildCandidateSchema.parse({ ...c, ...parseBlitzItems(c.patch, overall, slots) })
    } catch (e) {
      console.warn(`blitz ${c.championKey} ${c.role} items skipped: ${String(e)}`)
      return c
    }
  }
  return {
    id: 'blitz',
    async fetchChampion(championKey) {
      const out: BuildCandidate[] = []
      for (const position of POSITIONS) {
        const res = (await fetchJson(blitzUrl(championKey, position))) as BlitzBuilds
        try {
          const c = parseBlitzBuilds(championKey, position, res)
          if (c) out.push(c)
        } catch (e) {
          // One malformed role must not take the source's main roles down with it.
          console.warn(`blitz ${championKey} ${position} skipped: ${String(e)}`)
        }
      }
      // Thin off-roles come back on the previous patch; the busy roles are on the current one.
      const newest = out
        .map((c) => c.patch)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .at(-1)
      // 6 extra requests per kept role (overall + 5 slots), one at a time across roles too; only main roles, not all five positions.
      const kept: BuildCandidate[] = []
      for (const c of mainRoles(out.filter((c) => c.patch === newest))) kept.push(await withItems(c))
      return kept
    },
  }
}

export const blitz = createBlitz()
