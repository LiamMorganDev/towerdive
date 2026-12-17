// Riot crawler jobs (docs/DATA_SOURCES.md): daily ladder sync, a sampling tick, per-player ingest, daily prune.
// Every Riot call goes through `riot.lowPriority`, so on-demand work (profiles, live) is always served first.
import { type Db, pruneCrawled, type SampledPlayer, sampleCrawlPlayers } from '@towerdive/db'
import { type RiotClient, type Platform as RiotPlatform, regionalRoute } from '@towerdive/riot'
import {
  CRAWL_QUEUE,
  crawlLadderJobSchema,
  crawlPlayerJobSchema,
  type Platform,
  platformSchema,
  type RankSnapshot,
} from '@towerdive/shared'
import type { Job, Queue } from 'bullmq'
import { championLookup } from '../profiles/champions.ts'
import type { ChampionLookup } from '../profiles/merge.ts'
import { ingestPlayer } from './ingest.ts'
import { syncLadder } from './ladder.ts'

export { CRAWL_QUEUE }
/** Every platform we crawl (all of `platformSchema`, Emerald+). The one place to add or drop one; regions follow from Riot's routing table. */
export const CRAWL_PLATFORMS: Platform[] = platformSchema.options
export const LADDER_EVERY_MS = 24 * 60 * 60 * 1000
export const PRUNE_EVERY_MS = 24 * 60 * 60 * 1000
/** Platform ladder syncs start this far apart (scheduler offset), so at most one or two run at a time and never fill every slot. */
export const LADDER_STAGGER_MS = 20 * 60 * 1000
const regionOf = (p: Platform) => regionalRoute[p.toLowerCase() as RiotPlatform]
const REGIONS = [...new Set(CRAWL_PLATFORMS.map(regionOf))]
/**
 * Sampling budget. Match + timeline calls go to the regional host (europe / americas / asia / sea), shared by every platform in
 * it; the low lane may use 70% of 100 calls / 2 min there (riot LOW_SHARE) = 70. A player costs ≤ 1 + 2 × MATCHES_PER_PLAYER = 21
 * calls, so PLAYERS_PER_REGION = 3 players per 3 min tick is ≤ 63 calls / 3 min ≈ 42 / 2 min: under the cap even with the ids calls
 * bunched up. A tick adds nothing for a region whose last batch is still waiting. Within a region the platforms take turns
 * (the one crawled longest ago first), and within a platform the tiers (stalest first).
 * shortcut: fixed knobs, equal share per platform whatever its ladder size; tune from the admin panel's budget numbers (slice 7).
 */
export const TICK_EVERY_MS = 3 * 60 * 1000
export const PLAYERS_PER_REGION = 3
const SAMPLE_TIERS: RankSnapshot['tier'][] = ['CHALLENGER', 'GRANDMASTER', 'MASTER', 'DIAMOND', 'EMERALD']
const staleness = (p: SampledPlayer) => p.lastCrawledAt?.getTime() ?? -1

/**
 * Up to `n` players of one region: platforms round-robin starting one platform further each tick (so all of them get turns even
 * while every pool is never-crawled and ties), each platform's stalest tier first.
 */
async function pickForRegion(db: Db, region: string, n: number, tick: number): Promise<SampledPlayer[]> {
  const lanes = (
    await Promise.all(
      CRAWL_PLATFORMS.filter((p) => regionOf(p) === region).map(async (p) =>
        (await sampleCrawlPlayers(db, p, SAMPLE_TIERS, 1)).sort((a, b) => staleness(a) - staleness(b)),
      ),
    )
  ).filter((l) => l.length)
  const out: SampledPlayer[] = []
  for (let i = 0; out.length < n && lanes.some((l) => l.length); i++) {
    const next = lanes[(tick + i) % lanes.length]?.shift()
    if (next) out.push(next)
  }
  return out
}

type CrawlQueue = Pick<Queue, 'add' | 'getJobs'>

export function crawlProcessor(
  db: Db,
  riot: RiotClient,
  queue: CrawlQueue,
  {
    now = () => new Date(),
    champion = championLookup,
  }: { now?: () => Date; champion?: () => Promise<ChampionLookup> } = {},
) {
  const low = riot.lowPriority
  return async (job: Job) => {
    switch (job.name) {
      case 'crawl:ladder': {
        const { platform } = crawlLadderJobSchema.parse(job.data)
        return { players: await syncLadder(low, db, platform, now()) }
      }
      case 'crawl:tick': {
        // Waiting and active: with 6 slots, a region's parked jobs must not be able to take them all (≤ 3 in flight per region).
        const waiting = (await queue.getJobs(['waiting', 'active'], 0, 200)).filter((j) => j.name === 'crawl:player')
        const busy = new Set(waiting.flatMap((j) => (j.data?.platform ? [regionOf(j.data.platform)] : [])))
        let added = 0
        for (const region of REGIONS) {
          if (busy.has(region)) continue
          for (const p of await pickForRegion(
            db,
            region,
            PLAYERS_PER_REGION,
            Math.floor(now().getTime() / TICK_EVERY_MS),
          )) {
            await queue.add(
              'crawl:player',
              { platform: p.platform, puuid: p.puuid, tier: p.tier, matchCursor: p.matchCursor?.toISOString() ?? null },
              { jobId: `crawl-${p.platform}-${p.puuid}`, removeOnComplete: true, removeOnFail: true },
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
            { riot: low, db, champion: await champion(), now },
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
