import { z } from 'zod'
import { skillSchema } from './builds.ts'
import { platformSchema, rankSchema, tierSchema } from './profile.ts'
import { profileSourceIdSchema } from './profile-sources.ts'

// Riot crawler columns. Keep in lockstep with `matches` / `match_participants` / `crawl_players` in packages/db/src/schema.ts.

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
})

/** Crawled games from which the crawler is the primary source of a build block / tier row / matchup pairing. */
export const CRAWLER_MIN_GAMES = 200

/** BullMQ queue of the Riot crawler (ladder sync, sampling tick, per-player ingest, prune). */
export const CRAWL_QUEUE = 'crawl'

/** `crawl:ladder` job data: sync one platform's Emerald+ ladder into `crawl_players`. */
export const crawlLadderJobSchema = z.object({ platform: platformSchema })
/** `crawl:player` job data: ingest one sampled player's new ranked games. */
export const crawlPlayerJobSchema = z.object({
  platform: platformSchema,
  puuid: z.string().min(1),
  tier: tierSchema,
  /** The player's `matchCursor` when sampled. */
  matchCursor: z.iso.datetime().nullable(),
})
