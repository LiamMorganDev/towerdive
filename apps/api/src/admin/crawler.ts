// Admin Crawler panel (GET /admin/crawler, the Overview tile, the platform actions): Postgres for the stored figures,
// Redis for what the worker writes (queue, errors, Riot call counts). Redis down: the DB figures still answer.
import {
  crawledPatches,
  crawledPerDay,
  crawlerCoverage,
  crawlPlatformCounts,
  type Db,
  pausedPlatforms,
  setCrawlPaused,
  tierPatches,
} from '@towerdive/db'
import {
  type AdminCrawler,
  type AdminCrawlerHost,
  type AdminCrawlerOverview,
  type AdminCrawlerPlatform,
  CRAWL_FAILED_KEEP_SEC,
  CRAWL_PLATFORM_INFO,
  CRAWLER_CAP_CALLS,
  type CrawlerAction,
  type CrawlerStatus,
  crawlErrorsKey,
  crawlLadderErrorKey,
  PLAYERS_PER_REGION,
  type Platform,
  RIOT_CALLS_EVERY_MS,
  RIOT_CALLS_KEEP_MS,
  RIOT_WINDOW_CALLS,
  RIOT_WINDOW_KEY,
  regionalHostSchema,
  riotCallsKey,
} from '@towerdive/shared'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import { AlreadyQueued, within } from './system.ts'

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
/** The ladder syncs daily; older than a day and a quarter means it is not keeping up. */
const LADDER_STALE_MS = 30 * HOUR_MS
const PLATFORMS = Object.keys(CRAWL_PLATFORM_INFO) as Platform[]
const REGIONS = ['GLOBAL', 'EUW', 'EUNE', 'KR', 'NA'] as const
const FAILED_PAGE = 500
/** shortcut: past this many failed jobs the per-platform counts stop growing; raise when a day of failures really exceeds it. */
const FAILED_SCAN_MAX = 20_000
const schedulerId = (p: Platform) => `crawl-ladder-${p}`

/** Sync now / retry was refused: the platform is paused (resume it first). */
export class PlatformPaused extends Error {}

export type CrawlerProbe = {
  stats(): Promise<AdminCrawler>
  overview(): Promise<AdminCrawlerOverview>
  /** Returns how many jobs it touched (1 for pause / resume / sync). Throws `AlreadyQueued` / `PlatformPaused`. */
  action(platform: Platform, action: CrawlerAction): Promise<number>
}

/** A delayed automatic ladder retry (attempt ≥ 1); the daily scheduler's delayed job has no attempt. */
const isRetry = (j: { name: string; data?: { attempt?: number } }) =>
  j.name === 'crawl:ladder' && (j.data?.attempt ?? 0) > 0

type CrawlQueue = Pick<Queue, 'getJobs' | 'add' | 'getJobScheduler'>
type Calls = { crawler: number; onDemand: number }

/** One stored JSON value as a list: [] for nothing or garbage (a bad entry must not take the panel down). */
function json<T>(s: string | null): T[] {
  try {
    return s ? [JSON.parse(s) as T] : []
  } catch {
    return []
  }
}

/**
 * The same promise for `ms` after it started: Overview and the Crawler page both poll every few seconds.
 * `swr`: once a value exists, an expired call answers with it at once and refreshes in the background (a failed refresh keeps it).
 */
function memo<T>(
  ms: number,
  now: () => number,
  f: () => Promise<T>,
  swr = false,
): (() => Promise<T>) & { drop: () => void } {
  let hit: { at: number; v: Promise<T>; settled: boolean } | undefined
  let last: { v: T } | undefined
  const start = () => {
    const h = { at: now(), v: undefined as unknown as Promise<T>, settled: false }
    h.v = f().then(
      (v) => {
        last = { v }
        h.settled = true
        return v
      },
      (e) => {
        if (hit === h) hit = undefined // a failure is not cached
        throw e
      },
    )
    hit = h
    return h
  }
  const get = () => {
    if (hit && now() - hit.at < ms) return !hit.settled && last ? Promise.resolve(last.v) : hit.v
    const h = start()
    if (swr && last) {
      h.v.catch(() => undefined)
      return Promise.resolve(last.v)
    }
    return h.v
  }
  // After an action the next read must see it, not the cached figures.
  return Object.assign(get, {
    drop: () => {
      hit = undefined
    },
  })
}

/** Errors (`{at, message}`, any order) → the last-24 h count and the newest 5 distinct messages with how often each happened. */
export function groupErrors(entries: { at: number; message: string }[], nowMs: number) {
  const live = entries.filter((e) => nowMs - e.at < DAY_MS)
  const by = new Map<string, { at: number; message: string; count: number }>()
  for (const e of live) {
    const g = by.get(e.message)
    if (g) {
      g.count++
      g.at = Math.max(g.at, e.at)
    } else by.set(e.message, { ...e, count: 1 })
  }
  const recent = [...by.values()]
    .sort((a, b) => b.at - a.at)
    .slice(0, 5)
    .map((g) => ({ at: new Date(g.at).toISOString(), message: g.message, count: g.count }))
  return { count: live.length, recent }
}

/**
 * 5-minute bucket members (`"<bucket ms>:<crawler>:<onDemand>:<flushed at>"`) → 24 hourly points ending with the current hour,
 * each the hour's calls per 2-minute window (hour total over the 2-minute windows it covered; the current hour only counts up to the newest flushed bucket, so a lagging flush does not read as a dip).
 */
export function hourlySeries(members: string[], nowMs: number): { hour: string; crawler: number; onDemand: number }[] {
  const cur = Math.floor(nowMs / HOUR_MS)
  const sums = Array.from({ length: 24 }, () => ({ crawler: 0, onDemand: 0 }))
  let newest = cur * HOUR_MS
  for (const m of members) {
    const [bucket, crawler, onDemand] = m.split(':').map(Number)
    const i = 23 - (cur - Math.floor((bucket ?? 0) / HOUR_MS))
    const s = sums[i]
    if (s && i >= 0) {
      if (i === 23) newest = Math.max(newest, (bucket ?? 0) + RIOT_CALLS_EVERY_MS)
      s.crawler += crawler ?? 0
      s.onDemand += onDemand ?? 0
    }
  }
  const points = sums.map((s, i) => {
    const windows = i === 23 ? Math.max(1, (Math.min(newest, nowMs) - cur * HOUR_MS) / 120_000) : 30
    const avg = (n: number) => Math.round((n / windows) * 10) / 10
    return {
      hour: new Date((cur - 23 + i) * HOUR_MS).toISOString(),
      crawler: avg(s.crawler),
      onDemand: avg(s.onDemand),
    }
  })
  // No flushed bucket yet in the current hour (its first minutes): carry the previous hour's value instead of dipping to 0.
  const last = points[23]
  const prev = points[22]
  if (last && prev && newest === cur * HOUR_MS) {
    last.crawler = prev.crawler
    last.onDemand = prev.onDemand
  }
  return points
}

/** OK / Paused / Needs you, and why. `ladderError` = the newest failed ladder job's message since the last good sync. */
export function platformStatus(o: {
  paused: boolean
  lastSyncAt: Date | null
  ladderError: string | null
  nowMs: number
}): { status: CrawlerStatus; warn: string | null } {
  if (o.paused) return { status: 'paused', warn: null }
  if (o.ladderError !== null) {
    const code = /→ (\d{3})\b/.exec(o.ladderError)?.[1]
    return { status: 'needs-you', warn: code ? `Ladder sync failing (Riot ${code})` : 'Ladder sync failing' }
  }
  if (o.lastSyncAt && o.nowMs - o.lastSyncAt.getTime() > LADDER_STALE_MS)
    return {
      status: 'needs-you',
      warn: `Ladder sync is ${Math.floor((o.nowMs - o.lastSyncAt.getTime()) / HOUR_MS)} h old`,
    }
  return { status: 'ok', warn: null }
}

/** What the worker leaves in Redis plus the crawl queue, read in one go (null = Redis unreachable). */
type Live = {
  queue: Map<Platform, { waiting: number; active: number; failed: number }>
  next: Map<Platform, Date | null>
  /** Pending automatic ladder retry per platform. */
  retry: Map<Platform, Date>
  /** Newest failed ladder sync per platform (the worker's `td:crawl:ladder-error:<P>`). */
  ladderFailed: Map<Platform, { at: number; message: string }>
  errors: Map<Platform, { at: number; message: string }[]>
  window: Record<string, Calls>
  series: Map<string, string[]>
}

export function createCrawler(o: {
  db: Db
  redis: Redis
  queue: CrawlQueue
  now?: () => Date
  /** Per-read budget; default 3 s. */
  timeoutMs?: number
}): CrawlerProbe {
  const now = () => o.now?.() ?? new Date()
  const ms = o.timeoutMs ?? 3000

  const stored = memo(
    30_000,
    () => now().getTime(),
    async () => {
      const [counts, perDay, paused, patches] = await Promise.all([
        crawlPlatformCounts(o.db, now()),
        crawledPerDay(o.db, now()),
        pausedPlatforms(o.db),
        crawledPatches(o.db),
      ])
      return { counts, perDay, paused, patches }
    },
  )

  const coverage = memo(
    10 * 60_000,
    () => now().getTime(),
    async () => {
      const patch = (await tierPatches(o.db))[0] ?? (await crawledPatches(o.db))[0] ?? null
      const rows = patch ? await crawlerCoverage(o.db, patch) : null
      return { patch, rows }
    },
    true,
  )

  /** Every failed job (the queue keeps a day's worth): paged, so one platform's outage cannot hide another's failures. */
  async function failedJobs() {
    const out: Awaited<ReturnType<CrawlQueue['getJobs']>> = []
    for (let start = 0; start < FAILED_SCAN_MAX; start += FAILED_PAGE) {
      const page = await o.queue.getJobs(['failed'], start, start + FAILED_PAGE - 1)
      out.push(...page)
      if (page.length < FAILED_PAGE) break
    }
    return out
  }

  const live = memo(
    4_000,
    () => now().getTime(),
    async (): Promise<Live | null> => {
      try {
        return await within(
          async () => {
            const t = now().getTime()
            const [waiting, active, delayed, failed] = await Promise.all([
              ...(['waiting', 'active', 'delayed'] as const).map((state) => o.queue.getJobs([state], 0, 600)),
              failedJobs(),
            ])
            // Retries carry attempt ≥ 1; the daily scheduler's delayed job doesn't.
            const retry: Live['retry'] = new Map()
            for (const j of (delayed ?? []).filter(isRetry))
              retry.set(j.data.platform, new Date(j.timestamp + (j.delay ?? 0)))
            const queue: Live['queue'] = new Map()
            const row = (p: Platform) => {
              const q = queue.get(p) ?? { waiting: 0, active: 0, failed: 0 }
              queue.set(p, q)
              return q
            }
            for (const [state, list] of [
              ['waiting', waiting],
              ['active', active],
            ] as const)
              for (const j of list ?? [])
                if (j.name === 'crawl:player' && j.data?.platform) row(j.data.platform as Platform)[state]++
            for (const j of failed ?? []) {
              const p = j.data?.platform as Platform | undefined
              if (!p) continue
              row(p).failed++
            }
            const pipe = o.redis.pipeline()
            for (const p of PLATFORMS) pipe.lrange(crawlErrorsKey(p), 0, -1)
            for (const p of PLATFORMS) pipe.get(crawlLadderErrorKey(p))
            pipe.get(RIOT_WINDOW_KEY)
            for (const h of regionalHostSchema.options)
              pipe.zrangebyscore(riotCallsKey(h), t - RIOT_CALLS_KEEP_MS, '+inf')
            const [res, schedulers] = await Promise.all([
              pipe.exec(),
              Promise.all(PLATFORMS.map((p) => o.queue.getJobScheduler(schedulerId(p)))),
            ])
            const out = (res ?? []).map(([err, v]) => {
              if (err) throw err
              return v
            })
            return {
              queue,
              retry,
              ladderFailed: new Map(
                PLATFORMS.flatMap((p, i) => {
                  const e = json<{ at: number; message: string }>(out[PLATFORMS.length + i] as string | null)[0]
                  return e ? [[p, e] as const] : []
                }),
              ),
              errors: new Map(
                PLATFORMS.map((p, i) => [p, (out[i] as string[]).flatMap(json<{ at: number; message: string }>)]),
              ),
              window: json<Record<string, Calls>>(out[2 * PLATFORMS.length] as string | null)[0] ?? {},
              series: new Map(
                regionalHostSchema.options.map((h, i) => [h, out[2 * PLATFORMS.length + 1 + i] as string[]]),
              ),
              next: new Map(PLATFORMS.map((p, i) => [p, schedulers[i]?.next ? new Date(schedulers[i].next) : null])),
            }
          },
          ms,
          'crawler redis',
        )
      } catch (e) {
        console.error('admin crawler: redis unavailable', e)
        return null
      }
    },
  )

  /** Joins the stored figures and the live ones into one row per platform. */
  function rows(s: Awaited<ReturnType<typeof stored>>, l: Live | null): AdminCrawlerPlatform[] {
    const t = now().getTime()
    return PLATFORMS.map((code) => {
      const c = s.counts.get(code)
      const paused = s.paused.has(code)
      const lastSyncAt = c?.lastSyncAt ?? null
      const failed = l?.ladderFailed.get(code)
      const ladderError = failed && (!lastSyncAt || failed.at > lastSyncAt.getTime()) ? failed.message : null
      const errs = l ? groupErrors(l.errors.get(code) ?? [], t) : null
      const q = l?.queue.get(code)
      return {
        code,
        ...CRAWL_PLATFORM_INFO[code],
        today: c?.today ?? 0,
        kept: c?.kept ?? 0,
        pool: c?.pool ?? [0, 0, 0, 0, 0],
        crawledToday: c?.crawledToday ?? [0, 0, 0, 0, 0],
        oldestCrawledAt: (c?.oldestCrawledAt ?? [null, null, null, null, null]).map(
          (d) => d?.toISOString() ?? null,
        ) as AdminCrawlerPlatform['oldestCrawledAt'],
        lastSyncAt: lastSyncAt?.toISOString() ?? null,
        nextSyncAt: l?.next.get(code)?.toISOString() ?? null,
        retryAt: (!paused && l?.retry.get(code)?.toISOString()) || null,
        queue: l ? { waiting: q?.waiting ?? 0, active: q?.active ?? 0 } : null,
        failedJobs: l ? (q?.failed ?? 0) : null,
        errors24h: errs?.count ?? null,
        errors: errs?.recent ?? [],
        paused,
        ...platformStatus({ paused, lastSyncAt, ladderError, nowMs: t }),
      }
    })
  }

  async function enqueueSync(platform: Platform) {
    if ((await pausedPlatforms(o.db)).has(platform)) throw new PlatformPaused(`${platform} is paused`)
    const busy = await o.queue.getJobs(['waiting', 'active', 'prioritized'], 0, 200)
    if (busy.some((j) => j.name === 'crawl:ladder' && j.data?.platform === platform))
      throw new AlreadyQueued(`${platform} is already syncing`)
    // The manual sync replaces a pending automatic retry.
    for (const j of (await o.queue.getJobs(['delayed'], 0, 200)).filter(isRetry))
      if (j.data.platform === platform) await j.remove().catch(() => undefined)
    await o.queue.add(
      'crawl:ladder',
      { platform },
      { removeOnComplete: 100, removeOnFail: { age: CRAWL_FAILED_KEEP_SEC } },
    )
    return 1
  }

  return {
    async stats() {
      const [s, l, cov] = await Promise.all([
        stored(),
        live(),
        // The heaviest read: a failure leaves the coverage bars empty, not the page.
        within(() => coverage(), ms, 'crawler coverage').catch((e) => {
          console.error('admin crawler: coverage unavailable', e)
          return { patch: null, rows: null }
        }),
      ])
      const platforms = rows(s, l)
      const t = now().getTime()
      const hosts: AdminCrawlerHost[] = regionalHostSchema.options.map((id) => ({
        id,
        platforms: PLATFORMS.filter((p) => CRAWL_PLATFORM_INFO[p].host === id),
        window: l ? { crawler: l.window[id]?.crawler ?? 0, onDemand: l.window[id]?.onDemand ?? 0 } : null,
        series: l ? hourlySeries(l.series.get(id) ?? [], t) : null,
      }))
      const unsynced = platforms.every((p) => !p.lastSyncAt)
      const first = unsynced
        ? platforms
            .flatMap((p) => (p.nextSyncAt ? [{ at: p.nextSyncAt, platform: p.code }] : []))
            .sort((a, b) => a.at.localeCompare(b.at))[0]
        : undefined
      return {
        meta: {
          platforms: PLATFORMS.length,
          patches: s.patches,
          currentPatch: cov.patch,
          cap: { crawler: CRAWLER_CAP_CALLS, total: RIOT_WINDOW_CALLS, windowSec: 120 },
          redisOk: l !== null,
          firstSync: first ?? null,
        },
        platforms,
        hosts,
        coverage: REGIONS.map((region) => ({
          region,
          builds: cov.rows?.[region].builds ?? [0, 0],
          matchups: cov.rows?.[region].matchups ?? [0, 0],
        })),
      }
    },

    async overview() {
      const [s, l] = await Promise.all([stored(), live()])
      const platforms = rows(s, l)
      const needs = platforms.filter((p) => p.status === 'needs-you')
      return {
        today: platforms.reduce((n, p) => n + p.today, 0),
        platforms: platforms.length,
        ok: platforms.filter((p) => p.status === 'ok').length,
        needsYou: needs.length,
        needsYouCode: needs[0]?.code ?? null,
        paused: platforms.filter((p) => p.status === 'paused').length,
        perDay: s.perDay,
      }
    },

    async action(platform, action) {
      if (action === 'pause') {
        await setCrawlPaused(o.db, platform, true, now())
        stored.drop()
        return 1
      }
      if (action === 'resume') {
        await setCrawlPaused(o.db, platform, false, now())
        stored.drop()
        // Paused for days: its ladder is stale and would show Needs you until the next daily run, so sync now.
        const last = (await crawlPlatformCounts(o.db, now()).catch(() => null))?.get(platform)?.lastSyncAt
        if (last && now().getTime() - last.getTime() > LADDER_STALE_MS)
          await within(() => enqueueSync(platform), ms, 'crawler action').catch((e) => {
            if (!(e instanceof AlreadyQueued)) console.error('admin crawler: sync after resume failed', e)
          })
        return 1
      }
      return within(
        async () => {
          if (action === 'sync') return enqueueSync(platform)
          if ((await pausedPlatforms(o.db)).has(platform)) throw new PlatformPaused(`${platform} is paused`)
          // Every failed ladder job, but only the newest few player jobs: after an outage thousands failed, and re-queueing them all would flood the worker slots.
          const mine = (await failedJobs()).filter((j) => j.data?.platform === platform)
          const players = mine
            .filter((j) => j.name === 'crawl:player')
            .sort((a, b) => (b.finishedOn ?? 0) - (a.finishedOn ?? 0))
            .slice(0, PLAYERS_PER_REGION)
          // Failed ladder jobs (the daily one and its auto-retries) collapse into ONE sync: re-running each would start several at once.
          let retried = 0
          if (mine.some((j) => j.name === 'crawl:ladder')) {
            retried += await enqueueSync(platform).catch((e) => {
              if (e instanceof AlreadyQueued) return 1 // already syncing counts as handled
              throw e
            })
          }
          for (const j of players) {
            try {
              await j.retry('failed')
              retried++
            } catch (e) {
              console.error('crawler retry failed', j.id, e) // already gone or retried by someone else
            }
          }
          return retried
        },
        ms,
        'crawler action',
      ).finally(() => live.drop()) // the next read shows the queued job / retry time
    },
  }
}
