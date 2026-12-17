// Admin panel support: scraper switches + per-run results, worker heartbeat, health snapshots, audit prune.
import { type Db, getSiteSettings, pingDb, pruneAudit } from '@towerdive/db'
import type { LaneCalls, RiotCallStats } from '@towerdive/riot'
import {
  CRAWL_ERRORS_KEEP,
  crawlErrorsKey,
  crawlLadderErrorKey,
  HEALTH_SNAPSHOT_EVERY_MS,
  HEALTH_SNAPSHOT_KEEP,
  HEALTH_SNAPSHOTS_KEY,
  RIOT_CALLS_EVERY_MS,
  RIOT_CALLS_KEEP_MS,
  RIOT_WINDOW_EVERY_MS,
  RIOT_WINDOW_KEY,
  regionalHostSchema,
  riotCallsKey,
  SOURCE_RUNS_TTL_SEC,
  scraperSourceIdSchema,
  sourceRunsKey,
  WORKER_HEARTBEAT_KEY,
} from '@towerdive/shared'
import type { Redis } from 'ioredis'

/** What the scraping jobs ask before a run (which adapters are on) and tell after (how each went). */
export type SourceControl = {
  /** Reads the Settings → Data sources switches now; an adapter the panel turned off is dropped. */
  enabled<S extends { id: string }>(sources: S[]): Promise<S[]>
  /** One adapter fetch finished (ok = it didn't throw). Never rejects: Redis trouble must not fail a scrape. */
  record(id: string, ok: boolean): Promise<void>
}

/** Every adapter on, nothing recorded (tests, and jobs run without Redis). */
export const allSources: SourceControl = { enabled: async (s) => s, record: async () => {} }

/** Redis hash per scraper per UTC day: ok/failed counts + last run/ok time (the api's AdminSourceStatus reads these). */
export async function recordSourceRun(
  redis: Pick<Redis, 'multi'>,
  id: string,
  ok: boolean,
  now = new Date(),
): Promise<void> {
  const known = scraperSourceIdSchema.safeParse(id)
  if (!known.success) return // the Riot API has no switch and no card
  const key = sourceRunsKey(known.data, now.toISOString().slice(0, 10))
  const at = now.toISOString()
  const m = redis
    .multi()
    .hincrby(key, ok ? 'ok' : 'failed', 1)
    .hset(key, 'lastRunAt', at)
  if (ok) m.hset(key, 'lastOkAt', at)
  await m.expire(key, SOURCE_RUNS_TTL_SEC).exec()
}

/** SCRAPERS_ENABLED=false switches every scraper off (Riot only); anything else, or unset, leaves them on. */
export const scrapersEnabled = (env: NodeJS.ProcessEnv = process.env) => env.SCRAPERS_ENABLED !== 'false'

export function sourceControl(db: Db, redis: Redis, scrapers = scrapersEnabled()): SourceControl {
  return {
    async enabled(sources) {
      if (!scrapers) return []
      const { sources: on } = await getSiteSettings(db)
      return sources.filter((s) => on[s.id as keyof typeof on] !== false)
    },
    record: (id, ok) =>
      recordSourceRun(redis, id, ok).catch((e) => console.error('recording source run failed', id, e)),
  }
}

const HEARTBEAT_EVERY_MS = 10_000
const HEARTBEAT_TTL_MS = 30_000

/** Tells the api the worker is alive: a key that expires in 30 s unless refreshed every 10 s. */
export function startHeartbeat(redis: Redis, startedAt = Date.now()): () => Promise<void> {
  const beat = () =>
    redis
      .set(WORKER_HEARTBEAT_KEY, JSON.stringify({ startedAt }), 'PX', HEARTBEAT_TTL_MS)
      .catch((e) => console.error('heartbeat failed', e))
  void beat()
  const timer = setInterval(beat, HEARTBEAT_EVERY_MS)
  return async () => {
    clearInterval(timer)
    await redis.del(WORKER_HEARTBEAT_KEY).catch(() => undefined)
  }
}

/** How many of the probes pass (a probe that throws or returns false is down; `null` = service switched off). */
export async function countOk(probes: (null | (() => Promise<boolean>))[]): Promise<number> {
  const results = await Promise.all(probes.map((p) => p?.().catch(() => false) ?? null))
  return results.filter((r) => r === true).length
}

/** Pushes "<epoch ms>:<services ok>" to a capped list (30 days of 5-minute snapshots). */
export async function pushHealthSnapshot(redis: Pick<Redis, 'multi'>, ok: number, now = Date.now()): Promise<void> {
  await redis
    .multi()
    .lpush(HEALTH_SNAPSHOTS_KEY, `${now}:${ok}`)
    .ltrim(HEALTH_SNAPSHOTS_KEY, 0, HEALTH_SNAPSHOT_KEEP - 1)
    .exec()
}

const probe =
  (url: string, init: RequestInit = {}) =>
  async () =>
    (await fetch(url, { ...init, signal: AbortSignal.timeout(2500) })).ok

/**
 * The same six services the api's System page lists (api, worker, Postgres, Redis, Riot key, Umami), as pass/fail.
 * No shared home exists for the api's richer checks (they live in apps/api), so this is the compact version.
 */
export function startHealthSnapshots(o: {
  db: Db
  redis: Redis
  apiUrl: string | undefined
  riotKeySet: boolean
  umamiShareUrl: string | undefined
}): () => void {
  const snap = async () => {
    const ok = await countOk([
      o.apiUrl ? probe(`${o.apiUrl.replace(/\/+$/, '')}/health`) : null,
      async () => true, // this process
      async () => (await pingDb(o.db)) >= 0,
      async () => (await o.redis.ping()) === 'PONG',
      o.riotKeySet ? async () => true : async () => false,
      o.umamiShareUrl ? probe(o.umamiShareUrl, { method: 'HEAD' }) : null,
    ])
    await pushHealthSnapshot(o.redis, ok)
  }
  const run = () => snap().catch((e) => console.error('health snapshot failed', e))
  void run()
  const timer = setInterval(run, HEALTH_SNAPSHOT_EVERY_MS)
  return () => clearInterval(timer)
}

/** Drops audit rows older than a year, at start and then daily. */
export function startAuditPrune(db: Db): () => void {
  const run = () =>
    pruneAudit(db)
      .then((n) => n && console.log(`audit: pruned ${n} rows`))
      .catch((e) => console.error('audit prune failed', e))
  void run()
  const timer = setInterval(run, 24 * 60 * 60_000)
  return () => clearInterval(timer)
}

/** An error as the panel lists it: Riot / match ids and puuids masked ("…") so the same failure groups together, 200 chars max. */
export const crawlErrorText = (e: unknown) =>
  (e instanceof Error ? e.message : String(e))
    .replace(/\b[A-Za-z0-9]+_\d{6,}\b/g, '…')
    .replace(/[A-Za-z0-9_-]{50,}/g, '…')
    .slice(0, 200)

/** Adds one crawler error of a platform to its capped list (the admin Crawler panel). Never rejects: Redis trouble must not fail a job. */
export async function recordCrawlError(
  redis: Pick<Redis, 'multi'>,
  platform: string,
  error: unknown,
  now = Date.now(),
): Promise<void> {
  const key = crawlErrorsKey(platform)
  await redis
    .multi()
    .lpush(key, JSON.stringify({ at: now, message: crawlErrorText(error) }))
    .ltrim(key, 0, CRAWL_ERRORS_KEEP - 1)
    .expire(key, 25 * 60 * 60)
    .exec()
    .catch((e) => console.error('recording crawl error failed', e))
}

/** Remembers a failed ladder sync of a platform for the admin panel's status (newest wins). Never rejects. */
export async function recordLadderError(
  redis: Pick<Redis, 'set'>,
  platform: string,
  error: unknown,
  now = Date.now(),
): Promise<void> {
  await redis
    .set(crawlLadderErrorKey(platform), JSON.stringify({ at: now, message: crawlErrorText(error) }), 'EX', 25 * 60 * 60)
    .catch((e) => console.error('recording ladder error failed', e))
}

/** Adds a drain's counts to the per-host 5-minute buckets, 24 h kept. */
export async function flushRiotCalls(redis: Pick<Redis, 'multi'>, calls: Record<string, LaneCalls>, now = Date.now()) {
  const bucket = Math.floor(now / RIOT_CALLS_EVERY_MS) * RIOT_CALLS_EVERY_MS
  const m = redis.multi()
  for (const [host, c] of Object.entries(calls)) {
    // Platform hosts (euw1 …) only serve ladder/summoner calls; only regional hosts are charted, so skip the rest (no key leak).
    if (!regionalHostSchema.safeParse(host).success) continue
    const key = riotCallsKey(host)
    // `now` keeps members unique when two flushes land in one bucket (a restart); the reader sums same-bucket members.
    m.zadd(key, bucket, `${bucket}:${c.crawler}:${c.onDemand}:${now}`).zremrangebyscore(
      key,
      0,
      now - RIOT_CALLS_KEEP_MS,
    )
  }
  await m.exec()
}

/**
 * Tells the api how many Riot calls each lane made: the 2-minute window every few seconds (short TTL: gone = worker down),
 * and 5-minute totals per host for the 24 h trend. Flushes what is left on stop.
 */
export function startRiotStats(redis: Redis, riot: RiotCallStats): () => Promise<void> {
  const window = () =>
    redis
      .set(RIOT_WINDOW_KEY, JSON.stringify(riot.windowCalls()), 'PX', 3 * RIOT_WINDOW_EVERY_MS)
      .catch((e) => console.error('riot window failed', e))
  const flush = async () => {
    const calls = riot.drainCalls()
    // shortcut: a failed flush drops that interval's counts (a gap in the trend), no retry buffer.
    await flushRiotCalls(redis, calls).catch((e) => console.error('riot calls flush failed', e))
  }
  const timers = [setInterval(window, RIOT_WINDOW_EVERY_MS), setInterval(flush, RIOT_CALLS_EVERY_MS)]
  return async () => {
    for (const t of timers) clearInterval(t)
    await flush()
  }
}
