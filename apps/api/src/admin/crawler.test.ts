import { createDb } from '@towerdive/db'
import { adminCrawlerSchema } from '@towerdive/shared'
import { Redis } from 'ioredis'
import { afterAll, describe, expect, test } from 'vitest'
import { createCrawler, groupErrors, hourlySeries, PlatformPaused, platformStatus } from './crawler.ts'
import { AlreadyQueued } from './system.ts'

const NOW = Date.parse('2026-12-17T10:30:00Z')
const HOUR = 3_600_000

test('groupErrors: only the last 24 h, grouped by message with the newest time, newest group first, 5 at most', () => {
  const at = (minutesAgo: number) => NOW - minutesAgo * 60_000
  const g = groupErrors(
    [
      { at: at(5), message: 'Riot … → 503' },
      { at: at(50), message: 'Riot … → 503' },
      { at: at(10), message: 'Riot … → 429' },
      { at: at(24 * 60 + 1), message: 'too old' },
      ...Array.from({ length: 6 }, (_, i) => ({ at: at(100 + i), message: `other ${i}` })),
    ],
    NOW,
  )
  expect(g.count).toBe(9) // the old one is out
  expect(g.recent).toHaveLength(5)
  expect(g.recent.slice(0, 2)).toEqual([
    { at: new Date(at(5)).toISOString(), message: 'Riot … → 503', count: 2 },
    { at: new Date(at(10)).toISOString(), message: 'Riot … → 429', count: 1 },
  ])
  expect(groupErrors([], NOW)).toEqual({ count: 0, recent: [] })
})

describe('hourlySeries', () => {
  const cur = Math.floor(NOW / HOUR) * HOUR
  const bucket = (ms: number, crawler: number, onDemand: number) => `${ms}:${crawler}:${onDemand}:${ms + 1000}`

  test('24 hourly points, oldest first, ending with the current hour', () => {
    const s = hourlySeries([], NOW)
    expect(s).toHaveLength(24)
    expect(s[23]?.hour).toBe(new Date(cur).toISOString())
    expect(s[0]?.hour).toBe(new Date(cur - 23 * HOUR).toISOString())
    expect(s.every((p) => p.crawler === 0 && p.onDemand === 0)).toBe(true)
  })

  test('a past hour averages its total over its 30 two-minute windows', () => {
    // Hour 2 h ago: twelve 5-minute buckets of 100 crawler calls = 1200 calls / 30 windows = 40 per window.
    const members = Array.from({ length: 12 }, (_, i) => bucket(cur - 2 * HOUR + i * 300_000, 100, 25))
    const s = hourlySeries(members, NOW)
    expect(s[21]).toMatchObject({ crawler: 40, onDemand: 10 })
    expect(s[22]?.crawler).toBe(0)
  })

  test('the current hour only counts up to the newest flushed bucket; buckets in the same slot add up', () => {
    // Newest bucket starts at minute 25 and ends at 30 = 15 windows. Two flushes in one bucket (a restart): 60 + 30 calls = 90 / 15 = 6.
    const s = hourlySeries([bucket(cur, 60, 0), bucket(cur + 25 * 60_000, 30, 15)], NOW)
    expect(s[23]).toMatchObject({ crawler: 6, onDemand: 1 })
  })

  test('the first minutes of an hour with no flushed bucket carry the previous hour instead of dipping to 0', () => {
    const members = [bucket(cur - HOUR, 300, 60), bucket(cur - HOUR + 300_000, 300, 0)] // 600 / 30 = 20, 60 / 30 = 2
    const s = hourlySeries(members, cur + 2 * 60_000)
    expect(s[22]).toMatchObject({ crawler: 20, onDemand: 2 })
    expect(s[23]).toMatchObject({ crawler: 20, onDemand: 2 })
    expect(s).toHaveLength(24)
  })

  test('a flush that lags behind now does not read as a dip: 20 min later, same figures', () => {
    const members = [bucket(cur, 60, 0), bucket(cur + 25 * 60_000, 30, 15)]
    expect(hourlySeries(members, NOW + 20 * 60_000)[23]).toMatchObject({ crawler: 6, onDemand: 1 })
  })

  test('buckets older than 24 h or from the future are ignored', () => {
    const s = hourlySeries([bucket(cur - 24 * HOUR, 999, 999), bucket(cur + 2 * HOUR, 999, 999)], NOW)
    expect(s.every((p) => p.crawler === 0)).toBe(true)
  })
})

describe('platformStatus', () => {
  const synced = new Date(NOW - 10 * HOUR)
  const base = { paused: false, lastSyncAt: synced, ladderError: null, nowMs: NOW }

  test('ok when the ladder is fresh and nothing failed since', () => {
    expect(platformStatus(base)).toEqual({ status: 'ok', warn: null })
    expect(platformStatus({ ...base, lastSyncAt: null })).toEqual({ status: 'ok', warn: null }) // not synced yet: the empty state
  })

  test('paused wins over everything', () => {
    expect(platformStatus({ ...base, paused: true, ladderError: 'Riot → 503' })).toEqual({
      status: 'paused',
      warn: null,
    })
  })

  test('a failed ladder sync needs you, with the Riot status when the message has one', () => {
    expect(platformStatus({ ...base, ladderError: 'Riot /lol/league/v4/entries/x → 503' })).toEqual({
      status: 'needs-you',
      warn: 'Ladder sync failing (Riot 503)',
    })
    expect(platformStatus({ ...base, ladderError: 'timeout' })).toEqual({
      status: 'needs-you',
      warn: 'Ladder sync failing',
    })
  })

  test('a ladder that is more than 30 h old needs you even without a recorded failure', () => {
    expect(platformStatus({ ...base, lastSyncAt: new Date(NOW - 30 * HOUR) }).status).toBe('ok')
    expect(platformStatus({ ...base, lastSyncAt: new Date(NOW - 31 * HOUR - 5) })).toEqual({
      status: 'needs-you',
      warn: 'Ladder sync is 31 h old',
    })
  })
})

// Real Postgres + Redis (REDIS_URL / DATABASE_URL; the dev stack). Platform LA1 and its keys are this file's own.
const dbUrl = process.env.DATABASE_URL
const redisUrl = process.env.REDIS_URL

describe.skipIf(!(dbUrl && redisUrl))('createCrawler', () => {
  const db = createDb(dbUrl ?? '')
  const redis = new Redis(redisUrl ?? '', { maxRetriesPerRequest: 1 })
  const keys = ['td:crawl:errors:LA1', 'td:crawl:ladder-error:LA1', 'td:riot:window', 'td:riot:calls:sea']
  const wipe = async () => {
    await redis.del(...keys)
    await db.$client`delete from crawl_platforms where platform = 'LA1'`
  }
  afterAll(async () => {
    await wipe()
    await db.$client.end()
    redis.disconnect()
  })

  const job = (name: string, platform: string, extra: object = {}) => ({ name, data: { platform }, ...extra })
  /** A crawl queue with fixed jobs per state; `retried` records `retry` calls. */
  function fakeQueue(retried: string[] = [], delayed: unknown[] = []) {
    const failedPlayer = {
      ...job('crawl:player', 'LA1', { finishedOn: NOW - HOUR, failedReason: 'Riot → 500' }),
      retry: async () => void retried.push('player'),
    }
    const failedLadder = {
      ...job('crawl:ladder', 'LA1', { finishedOn: NOW - 2 * HOUR, failedReason: 'Riot /lol/league/v4/x → 503' }),
      retry: async () => void retried.push('ladder'),
    }
    const otherFailed = {
      ...job('crawl:player', 'KR', { finishedOn: NOW }),
      retry: async () => void retried.push('KR'),
    }
    const added: unknown[][] = []
    return {
      added,
      queue: {
        getJobs: async (types: string[]) =>
          (types[0] === 'waiting'
            ? [job('crawl:player', 'LA1'), job('crawl:player', 'LA1'), job('crawl:tick', 'LA1')]
            : types[0] === 'active'
              ? [job('crawl:player', 'LA1')]
              : types[0] === 'failed'
                ? [failedPlayer, failedLadder, otherFailed]
                : types[0] === 'delayed'
                  ? delayed
                  : []) as never,
        getJobScheduler: async (id: string) =>
          (id === 'crawl-ladder-LA1' ? { next: NOW + 5 * HOUR } : undefined) as never,
        add: async (...a: unknown[]) => void added.push(a),
      },
    }
  }

  test('stats: queue, errors, status and the per-host budget come together and match the schema', async () => {
    await wipe()
    const m = (at: number, message: string) => JSON.stringify({ at, message })
    await redis.lpush(
      'td:crawl:errors:LA1',
      m(NOW - 3 * HOUR, 'Riot … → 503'),
      m(NOW - 60_000, 'Riot … → 503'),
      m(NOW - 25 * HOUR, 'ancient'),
      'not json',
    )
    await redis.set('td:crawl:ladder-error:LA1', m(NOW - 2 * HOUR, 'Riot /lol/league/v4/x → 503'))
    await redis.set('td:riot:window', JSON.stringify({ sea: { crawler: 41, onDemand: 7 } }))
    const cur = Math.floor(NOW / HOUR) * HOUR
    await redis.zadd(
      'td:riot:calls:sea',
      cur - HOUR,
      `${cur - HOUR}:300:60:1`,
      cur - HOUR + 300_000,
      `${cur - HOUR + 300_000}:300:0:2`,
    )
    const { queue } = fakeQueue()
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
    const stats = adminCrawlerSchema.parse(await crawler.stats())
    expect(stats.meta).toMatchObject({ platforms: 11, redisOk: true, cap: { crawler: 70, total: 100 } })
    const la1 = stats.platforms.find((p) => p.code === 'LA1')
    expect(la1).toMatchObject({
      queue: { waiting: 2, active: 1 }, // the tick job is not a player job
      failedJobs: 2, // KR's failed job is not ours
      errors24h: 2,
      errors: [{ message: 'Riot … → 503', count: 2 }],
      nextSyncAt: new Date(NOW + 5 * HOUR).toISOString(),
      status: 'needs-you',
      warn: 'Ladder sync failing (Riot 503)',
    })
    const sea = stats.hosts.find((h) => h.id === 'sea')
    expect(sea?.platforms).toEqual(['OC1', 'SG2', 'TW2', 'VN2'])
    expect(sea?.window).toEqual({ crawler: 41, onDemand: 7 })
    expect(sea?.series?.[22]).toMatchObject({ crawler: 20, onDemand: 2 }) // 600 / 30, 60 / 30
    expect(stats.hosts.find((h) => h.id === 'europe')?.window).toEqual({ crawler: 0, onDemand: 0 })
    const o = await crawler.overview()
    expect(o).toMatchObject({ platforms: 11, needsYou: 1, needsYouCode: 'LA1', paused: 0 })
    expect(o.perDay).toHaveLength(30)
  })

  test('retryAt: the pending automatic retry, not the daily job; none while paused', async () => {
    await wipe()
    const removed: string[] = []
    const dailyJob = { name: 'crawl:ladder', data: { platform: 'LA1' }, timestamp: NOW, delay: 20 * HOUR }
    const retryJob = {
      name: 'crawl:ladder',
      data: { platform: 'LA1', attempt: 2 },
      timestamp: NOW - 5 * 60_000,
      delay: 30 * 60_000,
      remove: async () => void removed.push('retry'),
    }
    const { queue, added } = fakeQueue([], [dailyJob, retryJob])
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
    const la1 = (await crawler.stats()).platforms.find((p) => p.code === 'LA1')
    expect(la1?.retryAt).toBe(new Date(NOW + 25 * 60_000).toISOString())
    expect((await crawler.stats()).platforms.find((p) => p.code === 'KR')?.retryAt).toBeNull()
    // A manual sync replaces the pending retry (the daily job stays).
    await crawler.action('LA1', 'sync')
    expect(removed).toEqual(['retry'])
    expect(added).toHaveLength(1)
    // Paused: the retry would be skipped when it runs, so none is shown.
    await crawler.action('LA1', 'pause')
    const paused = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW + 60_000) })
    expect((await paused.stats()).platforms.find((p) => p.code === 'LA1')?.retryAt).toBeNull()
    await wipe()
  })

  test('failed jobs are counted per platform past the first page; a ladder error key alone drives Needs you', async () => {
    await wipe()
    const many = Array.from({ length: 1200 }, () => job('crawl:player', 'KR', { finishedOn: NOW }))
    const mine = job('crawl:player', 'LA1', { finishedOn: NOW - HOUR })
    const queue = {
      getJobs: async (types: string[], start: number, end: number) =>
        (types[0] === 'failed' ? [...many, mine].slice(start, end + 1) : []) as never,
      getJobScheduler: async () => undefined,
      add: async () => undefined,
    }
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
    const stats = await crawler.stats()
    expect(stats.platforms.find((p) => p.code === 'LA1')).toMatchObject({ failedJobs: 1, status: 'ok' })
    expect(stats.platforms.find((p) => p.code === 'KR')?.failedJobs).toBe(1200)
    await redis.set('td:crawl:ladder-error:LA1', JSON.stringify({ at: NOW - 60_000, message: 'timeout' }), 'EX', 60)
    const later = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW + 60_000) })
    expect((await later.stats()).platforms.find((p) => p.code === 'LA1')?.status).toBe('needs-you')
    await wipe()
  })

  test('retry-failed: one fresh ladder sync (not one per failed job), only the newest few player jobs', async () => {
    await wipe()
    const retried: string[] = []
    const failed = [
      ...Array.from({ length: 10 }, (_, i) => ({
        ...job('crawl:player', 'LA1', { finishedOn: NOW - i * 1000 }),
        retry: async () => void retried.push(`p${i}`),
      })),
      // The daily job and two auto-retries all failed: still one sync, not three.
      ...[1, 2, 3].map((n) => ({
        ...job('crawl:ladder', 'LA1', { finishedOn: n }),
        retry: async () => void retried.push('ladder'),
      })),
      { ...job('crawl:player', 'KR', { finishedOn: NOW }), retry: async () => void retried.push('KR') },
    ]
    const added: unknown[] = []
    const queue = {
      getJobs: async (types: string[]) => (types[0] === 'failed' ? failed : []) as never,
      getJobScheduler: async () => undefined,
      add: async (...a: unknown[]) => void added.push(a),
    }
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
    expect(await crawler.action('LA1', 'retry-failed')).toBe(4)
    expect(retried).toEqual(['p0', 'p1', 'p2'])
    expect(added).toHaveLength(1)
    await wipe()
  })

  test('resume: a platform whose ladder is over 30 h old syncs right away; a fresh one waits for the daily run', async () => {
    await wipe()
    const seen = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR)
    const insert = async (at: Date) => {
      await db.$client`delete from crawl_players where platform = 'LA1' and puuid = 'T7_resume'`
      await db.$client`insert into crawl_players (platform, puuid, tier, ladder_seen_at) values ('LA1', 'T7_resume', 'CHALLENGER', ${at.toISOString()})`
    }
    try {
      const { queue, added } = fakeQueue()
      const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
      await insert(seen(10))
      await crawler.action('LA1', 'pause')
      await crawler.action('LA1', 'resume')
      expect(added).toHaveLength(0)
      await insert(seen(40))
      await crawler.action('LA1', 'pause')
      expect(await crawler.action('LA1', 'resume')).toBe(1)
      expect(added).toEqual([['crawl:ladder', { platform: 'LA1' }, expect.anything()]])
    } finally {
      await db.$client`delete from crawl_players where platform = 'LA1' and puuid = 'T7_resume'`
      await wipe()
    }
  })

  test('an action shows in the very next stats() (no 30 s stale cache)', async () => {
    await wipe()
    const { queue } = fakeQueue()
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })
    const la1 = async () => (await crawler.stats()).platforms.find((p) => p.code === 'LA1')
    expect((await la1())?.paused).toBe(false)
    await crawler.action('LA1', 'pause')
    expect((await la1())?.status).toBe('paused')
    await crawler.action('LA1', 'resume')
    expect((await la1())?.paused).toBe(false)
    await wipe()
  })

  test('Redis down: the stored figures still answer, everything from Redis is null', async () => {
    const down = {
      pipeline: () => {
        throw new Error('Redis is down')
      },
    }
    const queue = {
      getJobs: async () => {
        throw new Error('Redis is down')
      },
      getJobScheduler: async () => undefined,
      add: async () => undefined,
    }
    const crawler = createCrawler({ db, redis: down as never, queue: queue as never, now: () => new Date(NOW) })
    const stats = adminCrawlerSchema.parse(await crawler.stats())
    expect(stats.meta.redisOk).toBe(false)
    expect(stats.platforms).toHaveLength(11)
    expect(stats.platforms.every((p) => p.queue === null && p.failedJobs === null && p.errors24h === null)).toBe(true)
    expect(stats.hosts.every((h) => h.window === null && h.series === null)).toBe(true)
    expect((await crawler.overview()).platforms).toBe(11)
  })

  test('actions: pause / resume flip the stored flag; sync is refused while paused or already queued; retry re-runs only that platform', async () => {
    await wipe()
    const retried: string[] = []
    const { queue, added } = fakeQueue(retried)
    const crawler = createCrawler({ db, redis, queue: queue as never, now: () => new Date(NOW) })

    expect(await crawler.action('LA1', 'sync')).toBe(1)
    expect(added).toEqual([['crawl:ladder', { platform: 'LA1' }, expect.objectContaining({ removeOnComplete: 100 })]])
    expect(await crawler.action('LA1', 'retry-failed')).toBe(2)
    expect(retried).toEqual(['player']) // the ladder job is not re-run: it becomes one fresh sync
    expect(added).toHaveLength(2)

    await crawler.action('LA1', 'pause')
    await expect(crawler.action('LA1', 'retry-failed')).rejects.toThrow(PlatformPaused)
    await expect(crawler.action('LA1', 'sync')).rejects.toThrow(PlatformPaused)
    expect(added).toHaveLength(2)
    await crawler.action('LA1', 'resume')
    expect(await crawler.action('LA1', 'sync')).toBe(1)

    const busy = { ...queue, getJobs: async () => [job('crawl:ladder', 'LA1')] as never }
    await expect(
      createCrawler({ db, redis, queue: busy as never, now: () => new Date(NOW) }).action('LA1', 'sync'),
    ).rejects.toThrow(AlreadyQueued)
  })
})
