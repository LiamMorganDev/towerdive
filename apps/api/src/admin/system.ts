import { type Db, pingDb } from '@towerdive/db'
import {
  type AdminOverview,
  type AdminQueue,
  type AdminQueueName,
  type AdminService,
  type AdminSourceStatus,
  type AdminSystem,
  HEALTH_SNAPSHOTS_KEY,
  type SiteSettings,
  scraperSourceIdSchema,
  sourceRunsKey,
  WORKER_HEARTBEAT_KEY,
} from '@towerdive/shared'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const RUNNABLE: AdminQueueName[] = ['builds', 'tiers']
/** The scheduler ids the worker registers (apps/worker/src/index.ts) and the one-off job names they run. */
const SCHEDULED = { builds: ['builds-all', 'builds:all'], tiers: ['tiers-all', 'tiers:all'] } as const

/** Everything the admin routes read from outside Postgres; tests pass a fake. */
export type SystemProbe = {
  services(): Promise<AdminService[]>
  queues(): Promise<AdminQueue[]>
  throughput(): Promise<AdminSystem['throughput']>
  lastRuns(): Promise<AdminSystem['lastRuns']>
  sources(settings: SiteSettings): Promise<AdminSourceStatus[]>
  healthSeries(): Promise<AdminOverview['health']['series']>
  /** Returns how many jobs it touched; throws for an action the queue doesn't offer. */
  queueAction(name: AdminQueueName, action: 'run' | 'retry-failed' | 'clear-failed'): Promise<number>
}

/** `run` was refused: that queue already has this job waiting or running. */
export class AlreadyQueued extends Error {}

/** Rejects after `ms`: a hung Redis (retries forever) or Postgres must not hang the whole page. */
export function within<T>(f: () => Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out`)), ms)
  })
  return Promise.race([f(), late]).finally(() => clearTimeout(timer))
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const mb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`)
const up = (ms: number) => {
  const m = Math.floor(ms / 60_000)
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`
}
const timed = async <T>(f: () => Promise<T>): Promise<[T, number]> => {
  const t = Date.now()
  const v = await f()
  return [v, Date.now() - t]
}

/** One 60-minute-wide BullMQ metrics series (newest minute first, ending at `meta.prevTS`) → 24 absolute-hour buckets. */
export function hourlyBuckets(m: { meta: { prevTS: number }; data: number[] }, nowMs: number): number[] {
  const out = Array<number>(24).fill(0)
  const cur = Math.floor(nowMs / HOUR_MS)
  m.data.forEach((n, i) => {
    const idx = 23 - (cur - Math.floor((m.meta.prevTS - i * 60_000) / HOUR_MS))
    if (idx >= 0 && idx < 24) out[idx] = (out[idx] ?? 0) + n
  })
  return out
}

/** Redis hashes of one scraper (oldest day first, `{}` = no runs) → its panel card. */
export function sourceStatus(
  id: AdminSourceStatus['id'],
  on: boolean,
  days: string[],
  hashes: Record<string, string>[],
): AdminSourceStatus {
  const rows = days.map((date, i) => ({
    date,
    ok: Number(hashes[i]?.ok ?? 0),
    failed: Number(hashes[i]?.failed ?? 0),
  }))
  const latest = [...rows].reverse().find((r) => r.ok + r.failed > 0)
  const newest = (k: 'lastRunAt' | 'lastOkAt') =>
    hashes
      .map((h) => h[k])
      .filter((v): v is string => !!v)
      .sort()
      .at(-1) ?? null
  return {
    id,
    on,
    status: !on ? 'off' : latest && latest.ok === 0 ? 'failing' : 'ok',
    days: rows,
    lastRunAt: newest('lastRunAt'),
    lastOkAt: newest('lastOkAt'),
  }
}

/** Snapshots (`"<epoch ms>:<ok>"`) → daily minimum over the last 30 UTC days (null = none that day). */
export function dailyMin(entries: string[], nowMs: number, days = 30) {
  const min = new Map<string, number>()
  for (const e of entries) {
    const [t, n] = e.split(':').map(Number)
    if (!t || n === undefined || Number.isNaN(n)) continue
    const d = utcDay(t)
    min.set(d, Math.min(min.get(d) ?? Infinity, n))
  }
  const today = Date.parse(utcDay(nowMs))
  return Array.from({ length: days }, (_, i) => {
    const date = utcDay(today - (days - 1 - i) * DAY_MS)
    return { date, min: min.get(date) ?? null }
  })
}

export function createSystem(o: {
  db: Db
  redis: Redis
  queues: Record<AdminQueueName, Queue>
  riotKeySet: boolean
  /** Umami share URL (HEAD-checked); undefined = not set up. */
  umamiShareUrl: string | undefined
  version: string
  startedAt: Date
  now?: () => Date
  /** Per-probe budget; default 3 s. */
  timeoutMs?: number
}): SystemProbe {
  const now = () => o.now?.() ?? new Date()
  const ms = o.timeoutMs ?? 3000
  /** The call, or `fallback` when it fails or hangs (the page then renders with that part empty). */
  const safe = <T>(f: () => Promise<T>, fallback: T, what: string) =>
    within(f, ms, what).catch((e) => {
      console.error(`admin ${what} unavailable:`, e)
      return fallback
    })
  let series: { at: number; v: Awaited<ReturnType<SystemProbe['healthSeries']>> } | undefined
  const names = Object.keys(o.queues) as AdminQueueName[]
  const probe = async (name: AdminService['id'], display: string, f: () => Promise<string>): Promise<AdminService> => {
    try {
      return { id: name, name: display, status: 'ok', detail: await within(f, ms, display) }
    } catch (e) {
      return { id: name, name: display, status: 'down', detail: e instanceof Error ? e.message : 'Unreachable' }
    }
  }
  return {
    async services() {
      const umami = o.umamiShareUrl
      return Promise.all([
        Promise.resolve<AdminService>({
          id: 'api',
          name: 'API',
          status: 'ok',
          detail: `Up ${up(Date.now() - o.startedAt.getTime())} · v${o.version}`,
        }),
        probe('worker', 'Worker', async () => {
          const hb = await o.redis.get(WORKER_HEARTBEAT_KEY)
          if (!hb) throw new Error('No heartbeat')
          return `Up ${up(Date.now() - Number((JSON.parse(hb) as { startedAt: number }).startedAt))}`
        }),
        probe('postgres', 'Postgres', async () => {
          const [size, took] = await timed(() => pingDb(o.db))
          return `${took} ms · ${mb(size)}`
        }),
        probe('redis', 'Redis', async () => {
          const [info, took] = await timed(async () => {
            await o.redis.ping()
            return o.redis.info('memory')
          })
          return `${took} ms · ${mb(Number(/used_memory:(\d+)/.exec(info)?.[1] ?? 0))}`
        }),
        Promise.resolve<AdminService>(
          o.riotKeySet
            ? { id: 'riot', name: 'Riot API key', status: 'ok', detail: 'Key set' }
            : { id: 'riot', name: 'Riot API key', status: 'warn', detail: 'Key not set' },
        ),
        umami
          ? probe('umami', 'Umami', async () => {
              const res = await fetch(umami, { method: 'HEAD', signal: AbortSignal.timeout(2500) })
              if (!res.ok) throw new Error(`HTTP ${res.status}`)
              return 'Reachable'
            })
          : Promise.resolve<AdminService>({ id: 'umami', name: 'Umami', status: 'off', detail: 'Not set up' }),
      ])
    },

    queues: () =>
      Promise.all(
        names.map((name): Promise<AdminQueue> => {
          const q = o.queues[name]
          const zero: AdminQueue = {
            name,
            waiting: 0,
            active: 0,
            delayed: 0,
            failed: 0,
            completed: 0,
            nextRunAt: null,
            canRun: RUNNABLE.includes(name),
          }
          return safe(
            async () => {
              const c = await q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed')
              const sched = name in SCHEDULED ? await q.getJobScheduler(SCHEDULED[name as 'builds'][0]) : undefined
              return {
                name,
                waiting: c.waiting ?? 0,
                active: c.active ?? 0,
                delayed: c.delayed ?? 0,
                failed: c.failed ?? 0,
                completed: c.completed ?? 0,
                nextRunAt: sched?.next ? new Date(sched.next).toISOString() : null,
                canRun: RUNNABLE.includes(name),
              }
            },
            zero,
            `queue ${name}`,
          )
        }),
      ),

    async throughput() {
      const t = now().getTime()
      const sum = Array<number>(24).fill(0)
      const bad = Array<number>(24).fill(0)
      await Promise.all(
        names.flatMap((name) =>
          (['completed', 'failed'] as const).map((type) =>
            safe(
              async () => {
                const m = await o.queues[name].getMetrics(type, 0, 24 * 60 - 1)
                const into = type === 'completed' ? sum : bad
                hourlyBuckets(m, t).forEach((n, i) => {
                  into[i] = (into[i] ?? 0) + n
                })
              },
              undefined,
              `throughput ${name} ${type}`,
            ),
          ),
        ),
      )
      const cur = Math.floor(t / HOUR_MS)
      return sum.map((completed, i) => ({
        hour: new Date((cur - 23 + i) * HOUR_MS).toISOString(),
        completed,
        failed: bad[i] ?? 0,
      }))
    },

    lastRuns: () =>
      Promise.all(
        names.map((queue) =>
          safe(
            async () => {
              const [job] = await o.queues[queue].getJobs(['completed'], 0, 0, false)
              return { queue, at: job?.finishedOn ? new Date(job.finishedOn).toISOString() : null }
            },
            { queue, at: null },
            `last run ${queue}`,
          ),
        ),
      ),

    async sources(settings) {
      const today = Date.parse(utcDay(now().getTime()))
      const days = Array.from({ length: 7 }, (_, i) => utcDay(today - (6 - i) * DAY_MS))
      return Promise.all(
        scraperSourceIdSchema.options.map(async (id) => {
          const hashes = await safe(
            async () => {
              const p = o.redis.pipeline()
              for (const d of days) p.hgetall(sourceRunsKey(id, d))
              return ((await p.exec()) ?? []).map(([, h]) => (h ?? {}) as Record<string, string>)
            },
            [],
            `source ${id}`,
          )
          return sourceStatus(id, settings.sources[id] !== false, days, hashes)
        }),
      )
    },

    // Up to 8640 entries a read, so cached for a minute (Overview polls every 5 s).
    async healthSeries() {
      const t = now().getTime()
      if (series && t - series.at < 60_000) return series.v
      const v = await safe(
        async () => dailyMin(await o.redis.lrange(HEALTH_SNAPSHOTS_KEY, 0, -1), t),
        dailyMin([], t),
        'health series',
      )
      series = { at: t, v }
      return v
    },

    async queueAction(name, action) {
      const q = o.queues[name]
      if (action === 'run') {
        const sched = SCHEDULED[name as 'builds'] as readonly [string, string] | undefined
        if (!sched) throw new Error(`${name} has no one-off run`)
        const busy = await q.getJobs(['waiting', 'active', 'prioritized'], 0, 50)
        if (busy.some((j) => j.name === sched[1])) throw new AlreadyQueued(`${name} is already running or queued`)
        await q.add(sched[1], {}, { removeOnComplete: 100, removeOnFail: 100 })
        return 1
      }
      if (action === 'clear-failed') return (await q.clean(0, 0, 'failed')).length
      const { failed = 0 } = await q.getJobCounts('failed')
      await q.retryJobs({ state: 'failed', count: 1000 })
      return failed
    },
  }
}
