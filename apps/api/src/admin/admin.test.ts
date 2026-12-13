import { expect, test, vi } from 'vitest'
import { createReleases, cumulativeSeries, parseNotes, splitReleases } from './github-releases.ts'
import { AlreadyQueued, createSystem, dailyMin, hourlyBuckets, sourceStatus } from './system.ts'

const gh = (tag: string, at: string, body = '', draft = false) => ({
  tag_name: tag,
  body,
  html_url: `https://github.com/LiamMorganDev/towerdive/releases/tag/${tag}`,
  draft,
  published_at: at,
  created_at: at,
})

test('parseNotes: bold-lead bullets and a Behind the scenes line; other lines ignored', () => {
  const n = parseNotes(
    '## What changed\r\n- **Faster tier list.** It loads in half the time.\n* **Fix.** Sign-in works.\nplain text\nBehind the scenes: moved the cache.',
  )
  expect(n).toEqual({
    bullets: [
      { lead: 'Faster tier list.', text: 'It loads in half the time.' },
      { lead: 'Fix.', text: 'Sign-in works.' },
    ],
    behindTheScenes: 'moved the cache.',
  })
  expect(parseNotes(null)).toEqual({ bullets: [] })
})

test('splitReleases: by tag prefix, drafts and strangers dropped, 10 newest, newest first', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    gh(`site-v0.${i}.0`, `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z`),
  )
  const r = splitReleases([
    ...many,
    gh('desktop-v0.1.1', '2026-12-05T10:00:00Z', '- **New.** thing'),
    gh('desktop-v0.2.0', '2026-12-09T10:00:00Z', '', true),
    gh('v9.9.9', '2026-12-20T10:00:00Z'),
  ])
  expect(r.site).toHaveLength(10)
  expect(r.site[0]).toMatchObject({ tag: 'site-v0.11.0', version: '0.11.0' })
  expect(r.desktop.map((d) => d.version)).toEqual(['0.1.1'])
  expect(r.desktop[0]?.bullets).toEqual([{ lead: 'New.', text: 'thing' }])
})

test('createReleases: cached 10 min, one request in flight, failures cached 60 s and served stale', async () => {
  let t = 0
  const ok = (): Response => new Response(JSON.stringify([gh('site-v0.4.0', '2026-12-01T00:00:00Z')]), { status: 200 })
  const f = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('', { status: 403 }))
    .mockImplementation(async () => ok())
  const get = createReleases(f, () => t)
  await expect(get()).rejects.toThrow('403') // nothing cached yet: the error propagates
  await expect(get()).rejects.toThrow('403') // …and isn't retried for 60 s
  expect(f).toHaveBeenCalledTimes(1)
  t = 61_000
  const [a, b] = await Promise.all([get(), get()]) // concurrent callers share one request
  expect(a.site).toHaveLength(1)
  expect(b).toBe(a)
  expect(f).toHaveBeenCalledTimes(2)
  t = 70_000
  await get()
  expect(f).toHaveBeenCalledTimes(2) // fresh
  f.mockResolvedValue(new Response('', { status: 500 }))
  t = 61_000 + 11 * 60_000
  expect((await get()).site).toHaveLength(1) // expired + GitHub down: last good value, stale
  await get()
  t += 30_000
  await get()
  expect(f).toHaveBeenCalledTimes(3) // one failed retry, then 60 s of quiet
})

test('cumulativeSeries: running count per UTC day, 30 days ending today', () => {
  const s = cumulativeSeries(
    [
      { date: '2026-12-10T08:00:00.000Z' },
      { date: '2026-11-01T00:00:00.000Z' },
      { date: '2026-12-12T23:00:00.000Z' },
    ] as never,
    new Date('2026-12-12T12:00:00Z'),
  )
  expect(s).toHaveLength(30)
  expect(s[0]).toEqual({ date: '2026-11-13', count: 1 })
  expect(s.find((d) => d.date === '2026-12-10')?.count).toBe(2)
  expect(s.at(-1)).toEqual({ date: '2026-12-12', count: 3 })
})

test('hourlyBuckets: minutes land in absolute hours from prevTS, not from now', () => {
  const now = Date.parse('2026-12-12T10:30:00Z')
  // Newest data point is 10:05; index 0 = 10:05, 1 = 10:04 … index 5 = 10:00, index 6 = 09:59.
  const m = { meta: { prevTS: Date.parse('2026-12-12T10:05:00Z') }, data: [1, 1, 1, 1, 1, 1, 2, 3] }
  const b = hourlyBuckets(m, now)
  expect(b).toHaveLength(24)
  expect(b[23]).toBe(6)
  expect(b[22]).toBe(5)
  // Idle for hours (prevTS 3 h ago): older buckets only, the current hour stays 0.
  const idle = hourlyBuckets({ meta: { prevTS: now - 3 * 3_600_000 }, data: [7] }, now)
  expect(idle[23]).toBe(0)
  expect(idle[20]).toBe(7)
  expect(hourlyBuckets({ meta: { prevTS: 0 }, data: [] }, now).every((n) => n === 0)).toBe(true)
})

test('dailyMin: minimum per UTC day, null for days without a snapshot', () => {
  const t = (iso: string) => Date.parse(iso)
  const s = dailyMin(
    [`${t('2026-12-12T09:00:00Z')}:6`, `${t('2026-12-12T09:05:00Z')}:4`, `${t('2026-12-10T01:00:00Z')}:5`, 'junk'],
    t('2026-12-12T12:00:00Z'),
  )
  expect(s).toHaveLength(30)
  expect(s.at(-1)).toEqual({ date: '2026-12-12', min: 4 })
  expect(s.at(-2)).toEqual({ date: '2026-12-11', min: null })
  expect(s.at(-3)).toEqual({ date: '2026-12-10', min: 5 })
})

test('sourceStatus: off beats everything; failing = newest day with runs has no success', () => {
  const days = ['2026-12-06', '2026-12-07', '2026-12-08']
  const h = [{ ok: '3', failed: '0', lastRunAt: 'a', lastOkAt: 'a' }, { ok: '0', failed: '2', lastRunAt: 'b' }, {}]
  expect(sourceStatus('ugg', true, days, h)).toMatchObject({
    status: 'failing',
    lastRunAt: 'b',
    lastOkAt: 'a',
    days: [
      { date: '2026-12-06', ok: 3, failed: 0 },
      { date: '2026-12-07', ok: 0, failed: 2 },
      { date: '2026-12-08', ok: 0, failed: 0 },
    ],
  })
  expect(sourceStatus('ugg', false, days, h).status).toBe('off')
  expect(sourceStatus('ugg', true, days, [{ ok: '1', failed: '5' }, {}, {}]).status).toBe('ok')
  expect(sourceStatus('ugg', true, days, [{}, {}, {}])).toMatchObject({ status: 'ok', lastRunAt: null })
})

test('createSystem: a hung Redis and hung queues still answer within the timeout, shown as down / zero', async () => {
  const hang = () => new Promise<never>(() => {})
  const redis = { get: hang, ping: hang, info: hang, lrange: hang, pipeline: () => ({ hgetall: () => {}, exec: hang }) }
  const q = { getJobCounts: hang, getJobScheduler: hang, getMetrics: hang, getJobs: hang }
  const queues = { builds: q, tiers: q, profiles: q, live: q }
  const sys = createSystem({
    db: { execute: async () => [{ bytes: '1000000' }] } as never,
    redis: redis as never,
    queues: queues as never,
    riotKeySet: true,
    umamiShareUrl: undefined,
    version: '0.4.0',
    startedAt: new Date(),
    timeoutMs: 30,
  })
  const t0 = Date.now()
  const settings = { sources: { ugg: true, opgg: true, blitz: true, lolalytics: true, deeplol: true, xdx: true } }
  const [services, qs, tp, runs, sources, series] = await Promise.all([
    sys.services(),
    sys.queues(),
    sys.throughput(),
    sys.lastRuns(),
    sys.sources(settings as never),
    sys.healthSeries(),
  ])
  expect(Date.now() - t0).toBeLessThan(1500)
  expect(services.find((s) => s.id === 'redis')).toMatchObject({
    status: 'down',
    detail: expect.stringContaining('timed out'),
  })
  expect(services.find((s) => s.id === 'worker')?.status).toBe('down')
  expect(services.find((s) => s.id === 'postgres')?.status).toBe('ok')
  expect(qs).toHaveLength(4)
  expect(qs.every((x) => x.waiting === 0 && x.failed === 0)).toBe(true)
  expect(tp).toHaveLength(24)
  expect(tp.every((h) => h.completed === 0)).toBe(true)
  expect(runs.every((r) => r.at === null)).toBe(true)
  expect(sources).toHaveLength(6)
  expect(series).toHaveLength(30)
})

test('queueAction run: refuses when that job is already waiting or active', async () => {
  const added: string[] = []
  const q = { getJobs: async () => [{ name: 'tiers:all' }], add: async (n: string) => void added.push(n) }
  const sys = createSystem({
    db: {} as never,
    redis: {} as never,
    queues: { builds: q, tiers: q, profiles: q, live: q } as never,
    riotKeySet: false,
    umamiShareUrl: undefined,
    version: '0',
    startedAt: new Date(),
  })
  await expect(sys.queueAction('tiers', 'run')).rejects.toThrow(AlreadyQueued)
  expect(added).toEqual([])
  expect(await sys.queueAction('builds', 'run')).toBe(1) // a different job name is fine
  expect(added).toEqual(['builds:all'])
})
