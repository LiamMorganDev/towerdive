import { z } from 'zod'
import { skillSchema } from './builds.ts'
import { type Platform, platformSchema, rankSchema, tierSchema } from './profile.ts'
import { profileSourceIdSchema } from './source-id.ts'

// Riot crawler columns. Keep in lockstep with `matches` / `match_participants` / `crawl_players` / `crawl_platforms` in packages/db/src/schema.ts.

const id = z.number().int().min(0)

/** One item bought, in purchase order (timeline `ITEM_PURCHASED`; undo/sell already applied). */
export const itemPurchaseSchema = z.object({ itemId: id, atSec: z.number().int().min(0) })
export type ItemPurchase = z.infer<typeof itemPurchaseSchema>

/** Timeline-derived extras on a `match_participants` row; null on scraper rows and games without a stored timeline. */
export const participantTimelineSchema = z.object({
  /** Primary tree style id; the secondary is the existing `subStyle`, the keystone `perks[0]`. */
  primaryStyle: id.nullable(),
  /** 4 primary perks (keystone first) then 2 secondary. */
  perks: z.array(id).length(6).nullable(),
  /** Offense, flex, defense stat shard ids. */
  shards: z.array(id).length(3).nullable(),
  /** Ability levelled at each level-up, from level 1 (match-v5 timeline `SKILL_LEVEL_UP`). */
  skillOrder: z.array(skillSchema).max(18).nullable(),
  itemPurchases: z.array(itemPurchaseSchema).nullable(),
  /** Lane-phase snapshot at 15:00 from the timeline frames (null in games shorter than 15 min). */
  goldAt15: id.nullable(),
  csAt15: id.nullable(),
  xpAt15: id.nullable(),
  laneOpponentPuuid: z.string().min(1).nullable(),
  laneOpponentChampionId: z.string().min(1).nullable(),
  /** Which source wrote the row; null on rows stored before 2026-12-16. */
  source: profileSourceIdSchema.nullable(),
})
export type ParticipantTimeline = z.infer<typeof participantTimelineSchema>

/** A player in the crawler's ladder sample (`crawl_players`). */
export const crawlPlayerSchema = z.object({
  platform: platformSchema,
  puuid: z.string().min(1),
  tier: tierSchema,
  division: rankSchema.shape.division,
  /** Last ladder sync that listed them; players missing from newer syncs drop out of sampling. */
  ladderSeenAt: z.iso.datetime(),
  /** null = never crawled. */
  lastCrawledAt: z.iso.datetime().nullable(),
  /** Start time of the newest match already ingested; the next match-v5 ids call asks only for newer games. */
  matchCursor: z.iso.datetime().nullable(),
})
export type CrawlPlayer = z.infer<typeof crawlPlayerSchema>

/** Crawler fields on a `matches` row. */
export const matchCrawlSchema = z.object({
  /** Ladder tier of the sampled player the match was crawled from (brackets derive from it); null on non-crawled rows. */
  tierBracket: tierSchema.nullable(),
  /** true = ingested by the crawler (prunable once outside the kept patches unless a profile references it). */
  crawled: z.boolean(),
  /** When the crawler stored the row; null on non-crawled rows (the migration backfilled older crawled rows with `startedAt`). */
  crawledAt: z.iso.datetime().nullable(),
})

/** Crawled games from which the crawler is the primary source of a build block / tier row / matchup pairing. */
export const CRAWLER_MIN_GAMES = 200

/** Ladder tiers the crawler samples, in the order the admin panel lists them. */
export const CRAWL_TIERS = ['CHALLENGER', 'GRANDMASTER', 'MASTER', 'DIAMOND', 'EMERALD'] as const

/** Riot routing hosts the crawler's match + timeline calls (and the shared rate budget) go through. */
export const regionalHostSchema = z.enum(['americas', 'asia', 'europe', 'sea'])
export type RegionalHost = z.infer<typeof regionalHostSchema>

/** Display name + regional host per platform (the host table mirrors `regionalRoute` in packages/riot; a worker test keeps them equal). */
export const CRAWL_PLATFORM_INFO: Record<Platform, { name: string; host: RegionalHost }> = {
  NA1: { name: 'North America', host: 'americas' },
  BR1: { name: 'Brazil', host: 'americas' },
  LA1: { name: 'LAN', host: 'americas' },
  LA2: { name: 'LAS', host: 'americas' },
  KR: { name: 'Korea', host: 'asia' },
  JP1: { name: 'Japan', host: 'asia' },
  EUW1: { name: 'EU West', host: 'europe' },
  EUN1: { name: 'EU Nordic & East', host: 'europe' },
  TR1: { name: 'Türkiye', host: 'europe' },
  RU: { name: 'Russia', host: 'europe' },
  ME1: { name: 'Middle East', host: 'europe' },
  OC1: { name: 'Oceania', host: 'sea' },
  SG2: { name: 'Singapore', host: 'sea' },
  TW2: { name: 'Taiwan', host: 'sea' },
  VN2: { name: 'Vietnam', host: 'sea' },
}

/** Failed crawl jobs stay this long (seconds): the admin panel counts them as errors and "Retry failed" re-runs them. */
export const CRAWL_FAILED_KEEP_SEC = 24 * 60 * 60

/** Calls per 2-minute window Riot allows per host (personal key), and the share of it the crawler may use. */
export const RIOT_WINDOW_CALLS = 100
export const CRAWLER_CAP_CALLS = 70

/** Per-platform crawler switch (`crawl_platforms`); a platform with no row is running. */
export const crawlPlatformSchema = z.object({
  platform: platformSchema,
  paused: z.boolean(),
  updatedAt: z.iso.datetime(),
})
export type CrawlPlatform = z.infer<typeof crawlPlatformSchema>

/** BullMQ queue of the Riot crawler (ladder sync, sampling tick, per-player ingest, prune). */
export const CRAWL_QUEUE = 'crawl'

/** `crawl:ladder` job data: sync one platform's Emerald+ ladder into `crawl_players`. */
export const crawlLadderJobSchema = z.object({
  platform: platformSchema,
  /** 0 = the daily / manual sync; n ≥ 1 = the n-th automatic retry after a failed sync. */
  attempt: z.number().int().min(0).default(0),
})
/** `crawl:player` job data: ingest one sampled player's new ranked games. */
export const crawlPlayerJobSchema = z.object({
  platform: platformSchema,
  puuid: z.string().min(1),
  tier: tierSchema,
  /** The player's `matchCursor` when sampled. */
  matchCursor: z.iso.datetime().nullable(),
})

/** Players sampled per regional host per 3-min tick (worker); the admin panel caps "Retry failed" player jobs to it. */
export const PLAYERS_PER_REGION = 3
