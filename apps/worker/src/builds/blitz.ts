// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and shape: docs/BUILD_SOURCES.md#blitz.
import {
  type BuildCandidate,
  type BuildSource,
  type BuildVariant,
  buildCandidateSchema,
  type OtpPlayer,
  type Role,
  type ShardSlot,
} from '@towerdive/shared'
import { sleep } from '../profiles/http.ts'
import { getJson, mainRoles } from './http.ts'

// Blitz uses Riot's position names, same as Role.
const POSITIONS: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const SKILLS = ['Q', 'W', 'E', 'R'] as const

type Sample = { games: number; wins: number }
export type BlitzOtpPlayer = {
  name: string
  tag: string
  region: string
  rank_tier?: string
  rank_division?: string
  lp?: number
  overall_games?: number
  overall_wr?: number
  games?: number
  wins?: number
  score?: number
}
/** One named build tag ("Bruiser", ...); a position returns a few, each a disjoint slice of the games. */
export type BlitzTag = Sample & {
  patch: string
  name_tags?: string[]
  pick_rate?: number
  otp_players?: BlitzOtpPlayer[]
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
        .reduce<Record<number, number>>((acc, r) => {
          acc[r.treeId] = (acc[r.treeId] ?? 0) + r.games
          return acc
        }, {}),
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

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'build'

const REGION_SHORT: Record<string, string> = {
  KR: 'KR',
  EUW1: 'EUW',
  EUN1: 'EUNE',
  NA1: 'NA',
  BR1: 'BR',
  LA1: 'LAN',
  LA2: 'LAS',
  OC1: 'OCE',
  JP1: 'JP',
  TR1: 'TR',
  RU: 'RU',
  VN2: 'VN',
  SG2: 'SG',
  TW2: 'TW',
  ME1: 'ME',
}

function topOtpPlayer(t: BlitzTag): OtpPlayer | undefined {
  const players = t.otp_players
  if (!players?.length) return undefined
  const best = [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]
  if (!best?.name) return undefined
  const games = best.overall_games ?? best.games ?? t.games
  const wins =
    best.overall_wr != null && best.overall_games != null
      ? Math.round(best.overall_wr * best.overall_games)
      : (best.wins ?? Math.round((t.wins / Math.max(1, t.games)) * games))
  return {
    name: best.name,
    tag: best.tag ?? '',
    region: REGION_SHORT[best.region] ?? best.region,
    rankTier: best.rank_tier ?? '',
    rankDivision: best.rank_division ?? '',
    lp: Math.max(0, Math.round(best.lp ?? 0)),
    games,
    wins: Math.min(games, Math.max(0, wins)),
  }
}

/** Convert one Blitz tag slice into a cohesive BuildVariant; returns null if the tag has no usable build data. */
export function parseBlitzVariant(
  t: BlitzTag,
  kind: 'standard' | 'otp',
  idx: number,
  totalGames: number,
): BuildVariant | null {
  let runes: BuildVariant['runes'] = null
  try {
    runes = runePage(t).value
  } catch {
    runes = null
  }
  const topSpell = t.summonerSpells.length ? most(t.summonerSpells).summonerSpellIds : null
  const spells = topSpell && topSpell.length === 2 ? topSpell : null
  const starterItems = t.startingItems.length ? most(t.startingItems).itemIds.map(Number) : []
  const coreItems = t.coreItems.length ? most(t.coreItems).itemIds.split(',').map(Number).filter(Boolean) : []
  const situationalItems = [...t.situationalItems]
    .sort((a, b) => b.games - a.games)
    .map((o) => o.itemId)
    .slice(0, 8)
  const topSkill = t.skillOrders.length ? most(t.skillOrders).skillOrder : null
  const skillOrder = topSkill?.length
    ? {
        levels: topSkill.map((s) => SKILLS[s - 1]).filter((x): x is 'Q' | 'W' | 'E' | 'R' => !!x),
        maxOrder: maxOrder(topSkill),
      }
    : null
  if (!runes && !coreItems.length && !spells) return null

  const tagName = t.name_tags?.filter(Boolean).join(' / ')
  const otpPlayer = kind === 'otp' ? topOtpPlayer(t) : undefined
  const name =
    kind === 'otp'
      ? otpPlayer
        ? `${otpPlayer.name}${otpPlayer.tag ? ` #${otpPlayer.tag}` : ''}`
        : tagName
          ? `${tagName} OTP`
          : `OTP #${idx + 1}`
      : tagName || `Build #${idx + 1}`
  const id = kind === 'otp' ? `otp-${idx + 1}-${slug(name)}` : `${slug(name)}${idx > 0 ? `-${idx + 1}` : ''}`
  const pickRate =
    t.pick_rate != null ? Math.min(1, Math.max(0, t.pick_rate)) : totalGames > 0 ? Math.min(1, t.games / totalGames) : 0

  return {
    id,
    name,
    kind,
    games: t.games,
    wins: Math.min(t.games, t.wins),
    pickRate,
    runes,
    spells,
    starterItems,
    coreItems,
    boots: [],
    situationalItems,
    skillOrder,
    ...(otpPlayer ? { otpPlayer } : {}),
  }
}

export function parseBlitzOtpVariants(res: BlitzBuilds, patch?: string): BuildVariant[] {
  const tags = (res.data ?? []).filter((t) => (!patch || t.patch === patch) && t.games > 0)
  const sorted = [...tags].sort((a, b) => b.games - a.games)
  const total = sorted.reduce((s, t) => s + t.games, 0)
  return sorted.flatMap((t, i) => {
    const v = parseBlitzVariant(t, 'otp', i, total)
    return v ? [v] : []
  })
}

export function parseBlitzBuilds(
  championKey: number,
  role: Role,
  res: BlitzBuilds,
  otpRes?: BlitzBuilds | null,
): BuildCandidate | null {
  const tags = res.data
  const [first] = tags
  if (!first) return null
  const flat = <T>(f: (t: BlitzTag) => (Sample & { value: T })[]) => tags.flatMap(f)
  const ids = (a: string[]) => a.map(Number)
  const totalGames = tags.reduce((s, t) => s + t.games, 0)
  const stdVariants = [...tags]
    .sort((a, b) => b.games - a.games)
    .flatMap((t, i) => {
      const v = parseBlitzVariant(t, 'standard', i, totalGames)
      return v ? [v] : []
    })
  const otpVariants = otpRes ? parseBlitzOtpVariants(otpRes, first.patch) : []
  return buildCandidateSchema.parse({
    source: 'blitz',
    championKey,
    role,
    patch: first.patch,
    games: totalGames,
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
    variants: [...stdVariants, ...otpVariants],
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

export const blitzOtpUrl = (championKey: number, position: Role) => `${blitzUrl(championKey, position)}&is_otp=true`

/** Pause between item requests, so a champion's burst of 6 per role stays polite (the queue limiter counts jobs, not requests). */
const ITEM_PAUSE_MS = 250

export function createBlitz(
  fetchJson: (url: string) => Promise<unknown> = getJson,
  pauseMs = ITEM_PAUSE_MS,
): BuildSource {
  /** Adds item win rates + OTP build variants; failures here leave the core role build intact. */
  const withExtras = async (c: BuildCandidate): Promise<BuildCandidate> => {
    let next = c
    try {
      const overall = (await fetchJson(blitzItemsUrl(c.championKey, c.role))) as BlitzItems
      const slots: BlitzItems[] = []
      for (const slot of SLOTS) {
        await sleep(pauseMs)
        slots.push((await fetchJson(blitzItemsUrl(c.championKey, c.role, slot))) as BlitzItems)
      }
      next = buildCandidateSchema.parse({ ...next, ...parseBlitzItems(c.patch, overall, slots) })
    } catch (e) {
      console.warn(`blitz ${c.championKey} ${c.role} items skipped: ${String(e)}`)
    }
    try {
      await sleep(pauseMs)
      const otpRes = (await fetchJson(blitzOtpUrl(c.championKey, c.role))) as BlitzBuilds
      const otpVariants = parseBlitzOtpVariants(otpRes, c.patch)
      if (otpVariants.length) {
        next = buildCandidateSchema.parse({ ...next, variants: [...next.variants, ...otpVariants] })
      }
    } catch (e) {
      console.warn(`blitz ${c.championKey} ${c.role} otp skipped: ${String(e)}`)
    }
    return next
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
      // Extra requests per kept role (items + OTP builds), one at a time across roles too; only main roles, not all five positions.
      const kept: BuildCandidate[] = []
      for (const c of mainRoles(out.filter((c) => c.patch === newest))) kept.push(await withExtras(c))
      return kept
    },
  }
}

export const blitz = createBlitz()
