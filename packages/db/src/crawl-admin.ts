// Riot crawler figures for the admin Crawler panel (docs/ARCHITECTURE.md Admin): per-platform counts, the pause switch, retention patches.
import { CRAWL_TIERS, type Platform } from '@towerdive/shared'
import { and, eq, gte, sql } from 'drizzle-orm'
import { KEEP_PATCHES } from './builds.ts'
import type { Db } from './index.ts'
import { crawlPlatforms, matches } from './schema.ts'
import { comparePatch } from './tiers.ts'

/** Platforms the admin paused (`crawl_platforms`); sampling and the ladder sync skip them. */
export async function pausedPlatforms(db: Db): Promise<Set<Platform>> {
  const rows = await db
    .select({ platform: crawlPlatforms.platform })
    .from(crawlPlatforms)
    .where(eq(crawlPlatforms.paused, true))
  return new Set(rows.map((r) => r.platform))
}

export async function setCrawlPaused(db: Db, platform: Platform, paused: boolean, now: Date): Promise<void> {
  await db
    .insert(crawlPlatforms)
    .values({ platform, paused, updatedAt: now })
    .onConflictDoUpdate({ target: crawlPlatforms.platform, set: { paused, updatedAt: now } })
}

export const utcDayStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

type Five<T> = [T, T, T, T, T]
const five = <T>(f: (i: number) => T) => CRAWL_TIERS.map((_, i) => f(i)) as Five<T>

export type CrawlPlatformCounts = {
  today: number
  kept: number
  /** Per tier in `CRAWL_TIERS` order, over the players the platform's latest ladder sync listed. */
  pool: Five<number>
  crawledToday: Five<number>
  oldestCrawledAt: Five<Date | null>
  lastSyncAt: Date | null
}

/** Per platform: matches stored today / in total and the sampled pool per tier. Platforms with no rows are absent. */
export async function crawlPlatformCounts(db: Db, now: Date): Promise<Map<Platform, CrawlPlatformCounts>> {
  const since = utcDayStart(now).toISOString()
  const [games, pool] = await Promise.all([
    db
      .select({
        platform: matches.platform,
        kept: sql<number>`count(*)::int`,
        today: sql<number>`(count(*) filter (where ${matches.crawledAt} >= ${since}::timestamptz))::int`,
      })
      .from(matches)
      .where(eq(matches.crawled, true))
      .groupBy(matches.platform),
    // Only the latest ladder sync's players: older rows fell off the ladder and are never sampled (see sampleCrawlPlayers).
    db.execute<{ platform: Platform; tier: string; seen: Date; pool: number; today: number; oldest: Date | null }>(sql`
      select cp.platform, cp.tier, l.seen, count(*)::int as pool,
        (count(*) filter (where cp.last_crawled_at >= ${since}::timestamptz))::int as today,
        min(cp.last_crawled_at) as oldest
      from crawl_players cp
      join (select platform, max(ladder_seen_at) as seen from crawl_players group by platform) l
        on l.platform = cp.platform and l.seen = cp.ladder_seen_at
      group by cp.platform, cp.tier, l.seen`),
  ])
  const out = new Map<Platform, CrawlPlatformCounts>()
  const get = (p: Platform) => {
    let c = out.get(p)
    if (!c) {
      c = {
        today: 0,
        kept: 0,
        pool: five(() => 0),
        crawledToday: five(() => 0),
        oldestCrawledAt: five(() => null),
        lastSyncAt: null,
      }
      out.set(p, c)
    }
    return c
  }
  for (const g of games) Object.assign(get(g.platform), { today: g.today, kept: g.kept })
  for (const r of pool) {
    const i = CRAWL_TIERS.indexOf(r.tier as (typeof CRAWL_TIERS)[number])
    const c = get(r.platform)
    c.lastSyncAt = new Date(r.seen)
    if (i < 0) continue
    c.pool[i] = r.pool
    c.crawledToday[i] = r.today
    c.oldestCrawledAt[i] = r.oldest ? new Date(r.oldest) : null
  }
  return out
}

/** Matches the crawler stored per UTC day over the last `days` days, oldest first, ending today (zero days included). */
export async function crawledPerDay(db: Db, now: Date, days = 30): Promise<{ date: string; count: number }[]> {
  const today = utcDayStart(now).getTime()
  const start = new Date(today - (days - 1) * 86_400_000)
  const rows = await db
    .select({ day: sql<string>`(${matches.crawledAt} at time zone 'UTC')::date::text`, n: sql<number>`count(*)::int` })
    .from(matches)
    .where(and(eq(matches.crawled, true), gte(matches.crawledAt, start)))
    .groupBy(sql`1`)
  const byDay = new Map(rows.map((r) => [r.day, r.n]))
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10)
    return { date, count: byDay.get(date) ?? 0 }
  })
}

/** The patches retention keeps: the newest KEEP_PATCHES among crawled rows, newest first (same rule as `pruneCrawled`). */
export async function crawledPatches(db: Db): Promise<string[]> {
  const rows = await db.selectDistinct({ patch: matches.patch }).from(matches).where(eq(matches.crawled, true))
  return rows
    .map((r) => r.patch)
    .sort((a, b) => comparePatch(b, a))
    .slice(0, KEEP_PATCHES)
}
