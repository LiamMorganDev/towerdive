// Riot crawler jobs (docs/DATA_SOURCES.md): daily ladder sync, a sampling tick, per-player ingest, daily prune.
// Every Riot call goes through `riot.lowPriority`, so on-demand work (profiles, live) is always served first.
import {
  type Db,
  pausedPlatforms,
  pruneCrawled,
  regionsOf,
  type SampledPlayer,
  sampleCrawlPlayers,
} from '@towerdive/db'
import { type RiotClient, type Platform as RiotPlatform, regionalRoute } from '@towerdive/riot'
import {
  CRAWL_FAILED_KEEP_SEC,
  CRAWL_QUEUE,
  CRAWL_TIERS,
  crawlLadderJobSchema,
  crawlPlayerJobSchema,
  PLAYERS_PER_REGION,
  type Platform,
  platformSchema,
} from '@towerdive/shared'
import type { Job, Queue } from 'bullmq'
import { championLookup } from '../profiles/champions.ts'
import type { ChampionLookup } from '../profiles/merge.ts'
import { ingestPlayer } from './ingest.ts'
import { syncLadder } from './ladder.ts'

export { CRAWL_QUEUE }
/** Every platform we crawl (all of `platformSchema`, Emerald+). The one place to add or drop one; regions follow from Riot's routing table. */
export const CRAWL_PLATFORMS: Platform[] = platformSchema.options
/** A failed ladder sync retries after 15 min, then 30, 60 … capped at 6 h, at most 6 times (~13.75 h: always before the next daily run). */
export const LADDER_RETRY_BASE_MS = 15 * 60 * 1000
export const LADDER_RETRY_CAP_MS = 6 * 60 * 60 * 1000
export const LADDER_MAX_RETRIES = 6
export const LADDER_EVERY_MS = 24 * 60 * 60 * 1000
export const PRUNE_EVERY_MS = 24 * 60 * 60 * 1000
/** Platform ladder syncs start this far apart (scheduler offset), so at most one or two run at a time and never fill every slot. */
export const LADDER_STAGGER_MS = 20 * 60 * 1000
const regionOf = (p: Platform) => regionalRoute[p.toLowerCase() as RiotPlatform]
const REGIONS = [...new Set(CRAWL_PLATFORMS.map(regionOf))]
/**
 * Sampling budget. Match + timeline calls go to the regional host (europe / americas / asia / sea), shared by every platform in
 * it; the low lane may use 85% of 100 calls / 2 min there (riot LOW_SHARE) = 85. A player costs ≤ 1 + 2 × MATCHES_PER_PLAYER = 21
 * calls, so PLAYERS_PER_REGION = 5 players per 3 min tick is ≤ 105 calls / 3 min = 70 / 2 min: under the cap on average; a batch
 * bunched into one window just waits in the limiter, and a tick adds nothing for a region whose last batch is still waiting.
 * Within a region the platforms take turns (rotating the start each tick), a tier-list platform (EUW1, EUN1, NA1, KR: own
 * tier-list region) twice as often as a GLOBAL-only one; within a platform the tiers (stalest first).
 * shortcut: fixed knobs, 2:1 weight whatever the ladder size; tune from the admin panel's budget numbers (slice 7).
 */
export const TICK_EVERY_MS = 3 * 60 * 1000
export { PLAYERS_PER_REGION }
/** Failed jobs stay a day (the admin panel counts and retries them). */
export const KEEP_FAILED = { age: CRAWL_FAILED_KEEP_SEC }
const SAMPLE_TIERS = [...CRAWL_TIERS]
const staleness = (p: SampledPlayer) => p.lastCrawledAt?.getTime() ?? -1

/**
 * Up to `n` players of one region: platforms round-robin starting one platform further each tick (so all of them get turns even
 * while every pool is never-crawled and ties), each platform's stalest tier first.
 */
async function pickForRegion(
  db: Db,
  region: string,
  n: number,
  tick: number,
  paused: Set<Platform>,
): Promise<SampledPlayer[]> {
  const lanes = (
    await Promise.all(
      CRAWL_PLATFORMS.filter((p) => regionOf(p) === region && !paused.has(p)).map(async (p) => {
        const lane = (await sampleCrawlPlayers(db, p, SAMPLE_TIERS, 1)).sort((a, b) => staleness(a) - staleness(b))
        // The same array twice = two turns per round for a platform with its own tier-list region.
        return regionsOf(p).length > 1 ? [lane, lane] : [lane]
      }),
    )
  )
    .flat()
    .filter((l) => l.length)
  const out: SampledPlayer[] = []
  for (let i = 0; out.length < n && lanes.some((l) => l.length); i++) {
    const next = lanes[(tick + i) % lanes.length]?.shift()
    if (next) out.push(next)
  }
  return out
}

type CrawlQueue = Pick<Queue, 'add' | 'getJobs'>

/** The platform's pending automatic ladder retries (delayed jobs with `attempt` ≥ 1; the daily scheduler's delayed job has none). */
const pendingRetries = async (queue: CrawlQueue, platform: Platform) =>
  (await queue.getJobs(['delayed'], 0, 200)).filter(
    (j) => j.name === 'crawl:ladder' && j.data?.platform === platform && (j.data?.attempt ?? 0) > 0,
  )

/** After a failed sync of attempt `attempt`: queue the next retry unless one is pending or the attempts are used up. */
async function scheduleLadderRetry(queue: CrawlQueue, platform: Platform, attempt: number) {
  if (attempt >= LADDER_MAX_RETRIES || (await pendingRetries(queue, platform)).length) return
  const delay = Math.min(LADDER_RETRY_BASE_MS * 2 ** attempt, LADDER_RETRY_CAP_MS)
  await queue.add(
    'crawl:ladder',
    { platform, attempt: attempt + 1 },
    {
      delay,
      // Two failures at once can't both add a retry; the key expires with the delay so the next retry in the chain isn't blocked.
      deduplication: { id: `ladder-retry-${platform}`, ttl: delay },
      removeOnComplete: true,
      removeOnFail: KEEP_FAILED,
    },
  )
}

/** Drops the platform's pending retries (a sync succeeded, or an admin started one by hand). */
export async function clearLadderRetries(queue: CrawlQueue, platform: Platform) {
  for (const j of await pendingRetries(queue, platform)) await j.remove().catch(() => undefined) // already running
}

export function crawlProcessor(
  db: Db,
  riot: RiotClient,
  queue: CrawlQueue,
  {
    now = () => new Date(),
    champion = championLookup,
    onError,
  }: {
    now?: () => Date
    champion?: () => Promise<ChampionLookup>
    /** A game the crawler skipped after Riot failed (the job itself did not fail), for the admin panel's error list. */
    onError?: (platform: Platform, error: unknown) => void
  } = {},
) {
  const low = riot.lowPriority
  return async (job: Job) => {
    switch (job.name) {
      case 'crawl:ladder': {
        const { platform, attempt } = crawlLadderJobSchema.parse(job.data)
        // Paused: no sync and no retry (resuming waits for the next daily run, or a manual sync).
        if ((await pausedPlatforms(db)).has(platform)) return { players: 0, paused: true }
        try {
          const players = await syncLadder(low, db, platform, now())
          // A Redis blip here must not turn a good sync into a failed one.
          await clearLadderRetries(queue, platform).catch((e) => console.error('clearing ladder retries failed', e))
          return { players }
        } catch (e) {
          await scheduleLadderRetry(queue, platform, attempt)
          throw e
        }
      }
      case 'crawl:tick': {
        // Waiting and active: with 6 slots, a region's parked jobs must not be able to take them all (≤ 3 in flight per region).
        const waiting = (await queue.getJobs(['waiting', 'active'], 0, 200)).filter((j) => j.name === 'crawl:player')
        const paused = await pausedPlatforms(db)
        const tick = Math.floor(now().getTime() / TICK_EVERY_MS)
        const busy = new Set(waiting.flatMap((j) => (j.data?.platform ? [regionOf(j.data.platform)] : [])))
        let added = 0
        for (const region of REGIONS) {
          if (busy.has(region)) continue
          for (const p of await pickForRegion(db, region, PLAYERS_PER_REGION, tick, paused)) {
            await queue.add(
              'crawl:player',
              { platform: p.platform, puuid: p.puuid, tier: p.tier, matchCursor: p.matchCursor?.toISOString() ?? null },
              // The tick number in the id: a failed job is kept (KEEP_FAILED) and would otherwise block queueing the same player again.
              { jobId: `crawl-${p.platform}-${p.puuid}-${tick}`, removeOnComplete: true, removeOnFail: KEEP_FAILED },
            )
            added++
          }
        }
        return { added }
      }
      case 'crawl:player': {
        const d = crawlPlayerJobSchema.parse(job.data)
        return {
          stored: await ingestPlayer(
            { riot: low, db, champion: await champion(), now, onError: (e) => onError?.(d.platform, e) },
            { ...d, matchCursor: d.matchCursor ? new Date(d.matchCursor) : null },
          ),
        }
      }
      case 'crawl:prune':
        return pruneCrawled(db)
      default:
        throw new Error(`unknown crawl job ${job.name}`)
    }
  }
}
