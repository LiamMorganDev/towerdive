import { z } from 'zod'
import { type Role, roleSchema } from './profile.ts'

/** Sites a PoC scraper reads (SPEC §2). The Riot crawler joins this list at public launch. */
export const buildSourceIdSchema = z.enum(['ugg', 'opgg', 'blitz', 'lolalytics', 'deeplol'])
export type BuildSourceId = z.infer<typeof buildSourceIdSchema>

/** Riot numeric champion key (Data Dragon `champion.json` → `key`), e.g. 266 = Aatrox. */
export const championKeySchema = z.number().int().positive()

/** Data Dragon patch, major.minor, e.g. "16.24". */
export const patchSchema = z.string().regex(/^\d+\.\d+$/)

const riotIdNum = z.number().int().positive()
const count = z.number().int().min(0)

/** One option a source saw, with its sample: `value` won `wins` of `games`. */
const sampled = <T extends z.ZodType>(value: T) =>
  z
    .object({ games: count, wins: count, value })
    .refine((s) => s.wins <= s.games, { message: 'wins > games (source column order flipped?)' })

export const runePageSchema = z.object({
  primaryStyle: riotIdNum,
  subStyle: riotIdNum,
  /** Keystone + 3 primary + 2 secondary; order not guaranteed (u.gg sorts by id). */
  perks: z.array(riotIdNum).length(6),
  shards: z.array(riotIdNum).length(3),
})
export type RunePage = z.infer<typeof runePageSchema>

/** Stat shard row a rune id sits in (5008 appears in offense and flex, so the id alone is ambiguous). */
export const shardSlotSchema = z.enum(['offense', 'flex', 'defense'])
export type ShardSlot = z.infer<typeof shardSlotSchema>

/** Win/pick/ban rate (percent) and games for one day. Only lolalytics fills this. */
const historyPoint = z.object({ date: z.iso.date(), wr: z.number(), pr: z.number(), br: z.number(), games: count })
/** Daily trend for all ranks and Emerald+ (lolalytics graph: ~35 days, oldest first, spans patches). */
export const historySchema = z.object({ all: z.array(historyPoint), emerald_plus: z.array(historyPoint) })
export type History = z.infer<typeof historySchema>
const emptyHistory = (): History => ({ all: [], emerald_plus: [] })

/** An item bought as the `slot`-th completed item. */
const itemSlotSchema = z.object({
  slot: z.number().int().min(1).max(5),
  item: riotIdNum,
  /** Average game minute the item was completed (lolalytics only). */
  minute: z.number().nullable().optional(),
})
/** Merged form: games-weighted average over the sources that have a minute, else null. */
const mergedItemSlotSchema = itemSlotSchema.extend({ minute: z.number().nullable().default(null) })
/** One rune (keystone, minor) or, with `shard`, one stat shard in that row. */
const runeStatSchema = z.object({ id: riotIdNum, shard: shardSlotSchema.optional() })

export const skillSchema = z.enum(['Q', 'W', 'E', 'R'])

export const skillOrderSchema = z.object({
  /** Skill levelled at each champion level, from level 1. */
  levels: z.array(skillSchema).min(1).max(18),
  /** Basic abilities in max order, e.g. ["Q","E","W"]. */
  maxOrder: z.array(skillSchema.exclude(['R'])).length(3),
})
export type SkillOrder = z.infer<typeof skillOrderSchema>

/**
 * What one source says about one champion in one role on one patch.
 * Option lists are most-played first. A source with no data for a block leaves it empty.
 */
export const buildCandidateSchema = z.object({
  source: buildSourceIdSchema,
  championKey: championKeySchema,
  role: roleSchema,
  /** The patch this source's data is from; may trail the live patch (u.gg lags on patch day). */
  patch: patchSchema,
  games: count,
  wins: count,
  runes: z.array(sampled(runePageSchema)),
  spells: z.array(sampled(z.array(riotIdNum).length(2))),
  starterItems: z.array(sampled(z.array(riotIdNum).min(1))),
  /** Core build path; u.gg and Blitz include boots here, op.gg lists them in `boots`. */
  coreItems: z.array(sampled(z.array(riotIdNum).min(1))),
  boots: z.array(sampled(riotIdNum)),
  /** Single items seen after the core. */
  situationalItems: z.array(sampled(riotIdNum)),
  skillOrder: z.array(sampled(skillOrderSchema)),
  /** Win rate of each item bought as the 1st…5th completed item (lolalytics, Blitz). */
  itemSlots: z.array(sampled(itemSlotSchema)).default([]),
  /** Win rate of each item bought in any slot (lolalytics, Blitz). */
  items: z.array(sampled(riotIdNum)).default([]),
  /** Win rate per single rune and shard, independent of the page it was in (lolalytics, Blitz). */
  runeStats: z.array(sampled(runeStatSchema)).default([]),
  history: historySchema.default(emptyHistory),
})
export type BuildCandidate = z.infer<typeof buildCandidateSchema>

/**
 * One adapter per site (SPEC §2). Returns a candidate for every role the source has data for.
 * shortcut: fixed to all-regions, Emerald+ ranked solo; add region/rank params when the UI offers them.
 */
export interface BuildSource {
  id: BuildSourceId
  fetchChampion(championKey: number): Promise<BuildCandidate[]>
}

/** A merged option: summed sample across sources, `score` = weighted pick share (0–1), list sorted by it. */
const merged = <T extends z.ZodType>(value: T) =>
  z.object({ games: count, wins: count, score: z.number().min(0).max(1), value })

/** towerdive's build for one champion/role/patch, merged from every source (`merged_builds.data`). */
export const mergedBuildSchema = z.object({
  championKey: championKeySchema,
  role: roleSchema,
  /** Newest patch among the sources; older-patch sources still contribute at reduced weight. */
  patch: patchSchema,
  /** Summed source samples (sources overlap), not real games: use for win rate and relative share only. */
  games: count,
  wins: count,
  /** Only the sources on `patch` itself (`games`/`wins` also include older-patch ones). 0 on rows saved before this existed. */
  patchGames: count.default(0),
  patchWins: count.default(0),
  sources: z.array(z.object({ source: buildSourceIdSchema, patch: patchSchema, games: count, weight: z.number() })),
  runes: z.array(merged(runePageSchema)),
  spells: z.array(merged(z.array(riotIdNum).length(2))),
  starterItems: z.array(merged(z.array(riotIdNum).min(1))),
  coreItems: z.array(merged(z.array(riotIdNum).min(1))),
  boots: z.array(merged(riotIdNum)),
  situationalItems: z.array(merged(riotIdNum)),
  skillOrder: z.array(merged(skillOrderSchema)),
  // Unlike the blocks above these keep every option (not top 6): they feed per-slot / per-rune tables and
  // the all-champion stats. `.default` lets rows stored before these existed parse.
  // Their `games` are summed source samples, not real games: use for win rate / relative share only.
  itemSlots: z.array(merged(mergedItemSlotSchema)).default([]),
  items: z.array(merged(riotIdNum)).default([]),
  runeStats: z.array(merged(runeStatSchema)).default([]),
  /** Single source (lolalytics), carried through unmerged. */
  history: historySchema.default(emptyHistory),
  updatedAt: z.iso.datetime(),
})
export type MergedBuild = z.infer<typeof mergedBuildSchema>

/** One champion + role's games on one patch (`merged_builds` keeps the newest KEEP_PATCHES). */
export type PatchStat = { role: Role; patch: string; games: number; wins: number }

/** Games/wins summed over every champion + role's newest stored build. */
export type ItemStat = { item: number; games: number; wins: number }
export type ItemSlotStat = ItemStat & { slot: number; minute: number | null }

/** One champion + role's games with an item (or rune) in its newest stored build. */
export type ChampionStat = { championKey: number; role: Role; games: number; wins: number }
export type ChampionStatsResponse = { champions: ChampionStat[] }
/** Query for the drill-down routes (`/stats/items/:item/champions`, `/stats/runes/:id/champions`). */
export const itemChampionsQuerySchema = z.object({ slot: z.coerce.number().int().min(1).max(5).optional() })
export const runeChampionsQuerySchema = z.object({ shard: shardSlotSchema.optional() })
export type RuneStat = { id: number; shard: ShardSlot | null; games: number; wins: number }
