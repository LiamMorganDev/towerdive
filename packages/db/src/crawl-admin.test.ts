import { CRAWLER_MIN_GAMES } from '@towerdive/shared'
import { like } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import { crawledPatches, crawledPerDay, crawlPlatformCounts, pausedPlatforms, setCrawlPaused } from './crawl-admin.ts'
import { crawlerCoverage } from './crawl-aggregates.ts'
import { createDb } from './index.ts'
import { crawlPlayers, matches, matchParticipants } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const mine = like(matches.id, 'T8\\_%')

type MatchRow = typeof matches.$inferInsert
const game = (id: string, platform: MatchRow['platform'], patch: string, crawledAt: Date | null): MatchRow => ({
  id,
  platform,
  queue: 'RANKED_SOLO',
  patch,
  season: 16,
  startedAt: new Date('2026-12-09T10:00:00Z'),
  durationSec: 1800,
  remake: false,
  winningTeam: 'BLUE',
  firstDragon: null,
  tierBracket: 'EMERALD',
  crawled: crawledAt !== null,
  crawledAt,
})
/** Two top laners, so the game counts for one champion + role each and one pairing each way. */
const lanes = (matchId: string, blue: string, red: string) =>
  [blue, red].map((championId, i) => ({
    matchId,
    slot: i * 5,
    gameName: `${matchId}-${i}`,
    tagLine: 'T8',
    championId,
    championName: championId,
    team: i === 0 ? ('BLUE' as const) : ('RED' as const),
    role: 'TOP' as const,
    win: i === 0,
    kills: 1,
    deaths: 1,
    assists: 1,
    cs: 1,
    damage: 1,
    gold: 1,
    visionScore: 1,
    items: [1],
    placement: 1,
  }))

describe.skipIf(!url)('admin crawler store', () => {
  const db = createDb(url ?? '')
  const wipe = async () => {
    await db.delete(matches).where(mine)
    await db.$client`delete from crawl_players where puuid like 't8-%'`
    await db.$client`delete from crawl_platforms where platform = 'LA2'`
  }
  afterAll(async () => {
    await wipe()
    await db.$client.end()
  })

  test('paused flag: set, read, cleared', async () => {
    await wipe()
    expect((await pausedPlatforms(db)).has('LA2')).toBe(false)
    await setCrawlPaused(db, 'LA2', true, new Date())
    expect((await pausedPlatforms(db)).has('LA2')).toBe(true)
    await setCrawlPaused(db, 'LA2', false, new Date()) // upsert, not a second row
    expect((await pausedPlatforms(db)).has('LA2')).toBe(false)
  })

  test('platform counts: today vs kept, pool per tier from the latest ladder sync only, oldest crawl per tier', async () => {
    const now = new Date('2026-12-17T10:00:00Z')
    const seen = new Date('2026-12-17T03:00:00Z')
    const p = (
      puuid: string,
      tier: 'CHALLENGER' | 'MASTER' | 'EMERALD',
      lastCrawledAt: Date | null,
      ladderSeenAt = seen,
    ) => ({
      platform: 'LA2' as const,
      puuid: `t8-${puuid}`,
      tier,
      division: null,
      ladderSeenAt,
      lastCrawledAt,
    })
    await db.insert(crawlPlayers).values([
      p('c1', 'CHALLENGER', new Date('2026-12-17T08:00:00Z')),
      p('m1', 'MASTER', new Date('2026-12-16T22:00:00Z')),
      p('m2', 'MASTER', null),
      p('e1', 'EMERALD', new Date('2026-12-15T01:00:00Z')),
      p('e2', 'EMERALD', new Date('2026-12-17T09:00:00Z')),
      p('e3', 'EMERALD', null),
      // Fell off the ladder (an older sync): not in the pool.
      p('gone', 'EMERALD', new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T03:00:00Z')),
    ])
    await db.insert(matches).values([
      game('T8_today1', 'LA2', '99.1', new Date('2026-12-17T00:00:00Z')), // exactly 00:00 UTC counts
      game('T8_today2', 'LA2', '99.1', new Date('2026-12-17T09:00:00Z')),
      game('T8_yday', 'LA2', '99.1', new Date('2026-12-16T23:59:59Z')),
      game('T8_scraped', 'LA2', '99.1', null), // not crawled: neither today nor kept
    ])
    const c = (await crawlPlatformCounts(db, now)).get('LA2')
    expect(c).toMatchObject({ today: 2, kept: 3 })
    expect(c?.lastSyncAt).toEqual(seen)
    expect(c?.pool).toEqual([1, 0, 2, 0, 3])
    expect(c?.crawledToday).toEqual([1, 0, 0, 0, 1])
    expect(c?.oldestCrawledAt.map((d) => d?.toISOString() ?? null)).toEqual([
      '2026-12-17T08:00:00.000Z',
      null,
      '2026-12-16T22:00:00.000Z', // m2 was never crawled: the oldest crawled one
      null,
      '2026-12-15T01:00:00.000Z',
    ])
  })

  test('per day: 30 UTC days ending today, zero days included', async () => {
    const now = new Date('2030-06-15T12:00:00Z') // far from every other test's rows
    await db.insert(matches).values([
      game('T8_d1', 'LA2', '99.1', new Date('2030-06-15T01:00:00Z')),
      game('T8_d2', 'LA2', '99.1', new Date('2030-06-15T23:00:00Z')),
      game('T8_d3', 'LA2', '99.1', new Date('2030-06-13T23:59:00Z')),
      game('T8_old', 'LA2', '99.1', new Date('2030-05-10T12:00:00Z')), // 36 days back: outside
    ])
    const days = await crawledPerDay(db, now)
    expect(days).toHaveLength(30)
    expect(days[29]).toEqual({ date: '2030-06-15', count: 2 })
    expect(days[28]).toEqual({ date: '2030-06-14', count: 0 })
    expect(days[27]).toEqual({ date: '2030-06-13', count: 1 })
    expect(days[0]?.date).toBe('2030-05-17')
  })

  test('coverage: primary only at 200+ crawled games per champion + role and per pairing, per region', async () => {
    const PATCH = '99.8'
    const rows = [
      // A vs B top: exactly 200 games (the threshold), all on EUW1. C vs D: one short.
      ...Array.from({ length: CRAWLER_MIN_GAMES }, (_, i) => ({ id: `T8_ab${i}`, a: 'T8A', b: 'T8B' })),
      ...Array.from({ length: CRAWLER_MIN_GAMES - 1 }, (_, i) => ({ id: `T8_cd${i}`, a: 'T8C', b: 'T8D' })),
    ]
    await db.insert(matches).values(rows.map((r) => game(r.id, 'EUW1', PATCH, new Date())))
    await db.insert(matchParticipants).values(rows.flatMap((r) => lanes(r.id, r.a, r.b)))
    const cov = await crawlerCoverage(db, PATCH)
    // A and B (champion + role) reach 200; C and D (199) don't. Pairings: A>B and B>A reach 200, the C/D ones don't.
    expect(cov.GLOBAL).toEqual({ builds: [2, 2], matchups: [2, 2] })
    expect(cov.EUW).toEqual({ builds: [2, 2], matchups: [2, 2] })
    expect(cov.KR).toEqual({ builds: [0, 0], matchups: [0, 0] })
    expect(await crawledPatches(db)).toContain(PATCH)
  })
})
