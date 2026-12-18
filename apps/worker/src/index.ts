import './instrument.ts'
import { createDb, hasCrawlPlayers } from '@towerdive/db'
import { createRiotClient } from '@towerdive/riot'
import { LIVE_QUEUE, PROFILES_QUEUE } from '@towerdive/shared'
import { flush } from '@towerdive/shared/sentry-node'
import { MetricsTime, Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import {
  recordCrawlError,
  recordLadderError,
  scrapersEnabled,
  sourceControl,
  startAuditPrune,
  startHealthSnapshots,
  startHeartbeat,
  startRiotStats,
} from './admin.ts'
import { BUILDS_EVERY_MS, BUILDS_QUEUE, buildsProcessor } from './builds/jobs.ts'
import {
  CRAWL_PLATFORMS,
  CRAWL_QUEUE,
  crawlProcessor,
  KEEP_FAILED,
  LADDER_EVERY_MS,
  LADDER_STAGGER_MS,
  PRUNE_EVERY_MS,
  TICK_EVERY_MS,
} from './crawl/jobs.ts'
import { processJob, QUEUE } from './jobs.ts'
import { liveProcessor, refreshGamePlayers } from './live/jobs.ts'
import { profilesProcessor } from './profiles/jobs.ts'
import { TIERS_EVERY_MS, TIERS_QUEUE, tiersProcessor } from './tiers/jobs.ts'

const url = process.env.REDIS_URL
if (!url) throw new Error('REDIS_URL is not set')
const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
// BullMQ 6 takes a constructed client in ESM; workers need maxRetriesPerRequest: null.
const connection = new Redis(url, { maxRetriesPerRequest: null })
const db = createDb(dbUrl)
const control = sourceControl(db, connection)
if (!scrapersEnabled()) console.warn('SCRAPERS_ENABLED=false: every scraper is off, Riot data only')
// Per-minute completed/failed counts for a week: the admin System page's throughput chart reads them.
const metrics = { maxDataPoints: MetricsTime.ONE_WEEK }

const worker = new Worker(QUEUE, processJob, { connection, metrics })
const buildsQueue = new Queue(BUILDS_QUEUE, { connection })
// Scrapers: at most one champion every 2 s (u.gg 1 request + op.gg 1–5) to stay polite.
const buildsWorker = new Worker(BUILDS_QUEUE, buildsProcessor(db, buildsQueue, control), {
  connection,
  metrics,
  limiter: { max: 1, duration: 2000 },
})
const tiersQueue = new Queue(TIERS_QUEUE, { connection })
// One long job per day; it paces its own requests (~1/s) across u.gg and op.gg.
const tiersWorker = new Worker(TIERS_QUEUE, tiersProcessor(db, control), { connection, concurrency: 1, metrics })
// Riot is primary for profiles where it has data (docs/DATA_SOURCES.md); without a key profiles are scrapers-only.
const riotKey = process.env.RIOT_API_KEY
const riot = riotKey ? createRiotClient({ apiKey: riotKey }) : null
if (!riot) console.warn('RIOT_API_KEY not set: profiles use scrapers only')
// One profile at a time, at most one every 2 s: each refresh is ~3 op.gg + 2 u.gg requests (+ Riot: ids, matches, timelines).
const profilesWorker = new Worker(PROFILES_QUEUE, profilesProcessor(db, riot, control), {
  connection,
  metrics,
  limiter: { max: 1, duration: 2000 },
})
// Live game checks: spectator (+ ranks/mastery for the page). The shared Riot client paces the calls.
// A found game also refreshes every player's profile once (light, ahead of the queue), so the live page's records are current.
// Redis also caches our key's puuid per Riot ID between polls (LIVE_PUUID_TTL_SEC).
const profilesQueue = new Queue(PROFILES_QUEUE, { connection })
const liveWorker = new Worker(
  LIVE_QUEUE,
  liveProcessor(db, riot, refreshGamePlayers(profilesQueue, connection), connection),
  {
    connection,
    concurrency: 2,
    metrics,
  },
)
// Riot crawler (needs the key): ladder sync, sampling and ingest all run on the key's low-priority lane.
const crawlQueue = new Queue(CRAWL_QUEUE, { connection })
const crawlWorker = riot
  ? new Worker(
      CRAWL_QUEUE,
      crawlProcessor(db, riot, crawlQueue, {
        onError: (platform, e) => void recordCrawlError(connection, platform, e),
      }),
      { connection, concurrency: 6, metrics },
    )
  : null
for (const w of [
  worker,
  buildsWorker,
  profilesWorker,
  tiersWorker,
  liveWorker,
  ...(crawlWorker ? [crawlWorker] : []),
]) {
  w.on('error', (error) => {
    console.error(error)
  })
  w.on('completed', (job) => console.log(`job ${job.id} (${job.name}) done`, job.returnvalue))
  w.on('failed', (job, err) => console.error(`job ${job?.id} (${job?.name}) failed:`, err))
}
// Failed crawl jobs also feed the admin Crawler panel's error list (the ones that name a platform).
crawlWorker?.on('failed', (job, err) => {
  if (typeof job?.data?.platform !== 'string') return
  void recordCrawlError(connection, job.data.platform, err)
  if (job.name === 'crawl:ladder') void recordLadderError(connection, job.data.platform, err)
})

await new Queue(QUEUE, { connection }).add('noop', {}, { removeOnComplete: true })
// First run fires immediately, then every 4 h.
await buildsQueue.upsertJobScheduler(
  'builds-all',
  { every: BUILDS_EVERY_MS, immediately: true },
  { name: 'builds:all' },
)
// Tier list + matchups: first run immediately, then daily.
await tiersQueue.upsertJobScheduler('tiers-all', { every: TIERS_EVERY_MS, immediately: true }, { name: 'tiers:all' })
if (riot) {
  // Ladders: daily, and at once only for a platform with no snapshot yet (a restart must not re-sync every ladder).
  // Sampling ticks every few minutes; prune daily.
  // Staggered by LADDER_STAGGER_MS each; only the first two platforms may start at once (a brand-new DB), the rest wait their slot.
  for (const [i, platform] of CRAWL_PLATFORMS.entries())
    await crawlQueue.upsertJobScheduler(
      `crawl-ladder-${platform}`,
      {
        every: LADDER_EVERY_MS,
        offset: i * LADDER_STAGGER_MS,
        immediately: i < 2 && !(await hasCrawlPlayers(db, platform)),
      },
      { name: 'crawl:ladder', data: { platform }, opts: { removeOnFail: KEEP_FAILED } },
    )
  await crawlQueue.upsertJobScheduler('crawl-tick', { every: TICK_EVERY_MS }, { name: 'crawl:tick' })
  await crawlQueue.upsertJobScheduler('crawl-prune', { every: PRUNE_EVERY_MS }, { name: 'crawl:prune' })
}
console.log(
  `worker listening on queues "${QUEUE}", "${BUILDS_QUEUE}", "${PROFILES_QUEUE}", "${TIERS_QUEUE}", "${LIVE_QUEUE}", "${CRAWL_QUEUE}"`,
)

const stopHeartbeat = startHeartbeat(connection)
const stopSnapshots = startHealthSnapshots({
  db,
  redis: connection,
  apiUrl: process.env.API_URL || undefined,
  riotKeySet: !!riotKey,
  umamiShareUrl: process.env.UMAMI_SHARE_URL || undefined,
})
const stopPrune = startAuditPrune(db)
const stopRiotStats = riot ? startRiotStats(connection, riot) : undefined

const shutdown = async () => {
  stopSnapshots()
  stopPrune()
  await stopRiotStats?.()
  await stopHeartbeat()
  await Promise.all([
    worker.close(),
    buildsWorker.close(),
    profilesWorker.close(),
    tiersWorker.close(),
    liveWorker.close(),
    crawlWorker?.close(),
  ])
  connection.disconnect()
  await db.$client.end()
  await flush(2000)
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
