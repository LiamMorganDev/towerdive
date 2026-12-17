import { afterAll, describe, expect, test } from 'vitest'
import { type CrawledMatch, saveCrawledMatch } from './crawl.ts'
import { bracketsOf, crawledBuildAggregates, crawledTierFetch, regionsOf } from './crawl-aggregates.ts'
import { createDb } from './index.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL

test('a crawled game counts in ALL plus every bracket its tier reaches', () => {
  expect(bracketsOf('EMERALD')).toEqual(['ALL', 'EMERALD_PLUS'])
  expect(bracketsOf('DIAMOND')).toEqual(['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS'])
  for (const t of ['MASTER', 'GRANDMASTER', 'CHALLENGER'] as const)
    expect(bracketsOf(t)).toEqual(['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS'])
})

test('regions: the four tracked platforms also count in their own region, every other one in GLOBAL only', () => {
  expect(regionsOf('EUW1')).toEqual(['GLOBAL', 'EUW'])
  expect(regionsOf('KR')).toEqual(['GLOBAL', 'KR'])
  expect(regionsOf('NA1')).toEqual(['GLOBAL', 'NA'])
  expect(regionsOf('EUN1')).toEqual(['GLOBAL', 'EUNE'])
  expect(regionsOf('BR1')).toEqual(['GLOBAL'])
})

// Unique patch + champion ids: a shared dev DB's other crawled rows can't leak in.
const PATCH = '99.7'
const A = 'T7ChampA'
const B = 'T7ChampB'

function game(
  id: string,
  platform: 'EUW1' | 'BR1',
  tier: CrawledMatch['tier'],
  aWins: boolean,
  remake = false,
): CrawledMatch {
  return {
    tier,
    row: {
      id,
      platform,
      queue: 'RANKED_SOLO',
      patch: PATCH,
      season: 16, // saveProfile's retention is by season: a newer one would delete other tests' games
      startedAt: new Date('2026-12-09T10:00:00Z'),
      durationSec: 1800,
      remake,
      winningTeam: aWins ? 'BLUE' : 'RED',
      firstDragon: null,
    },
    // Only the two top laners have a role (and so count); A is blue, B red.
    participants: Array.from({ length: 10 }, (_, slot) => ({
      slot,
      puuid: `${id}-p${slot}`,
      gameName: `${id}-N${slot}`,
      tagLine: 'T7',
      championId: slot === 0 ? A : slot === 5 ? B : `T7Other${slot}`,
      championName: 'x',
      team: slot < 5 ? ('BLUE' as const) : ('RED' as const),
      role: slot === 0 || slot === 5 ? ('TOP' as const) : null,
      win: slot < 5 === aWins,
      kills: 1,
      deaths: 1,
      assists: 1,
      cs: 100,
      damage: 1000,
      gold: 1000,
      visionScore: 10,
      items: [1],
      placement: slot + 1,
      goldAt15: slot === 0 ? 4000 : slot === 5 ? 3500 : null,
      xpAt15: slot === 0 ? 5000 : slot === 5 ? 5200 : null,
      csAt15: null,
      perks: slot === 0 ? [1, 2, 3, 4, 5, 6] : null,
    })),
  }
}

describe.skipIf(!url)('crawler aggregates (SQL)', () => {
  const db = createDb(url ?? '')
  const wipe = async () => void (await db.$client`delete from matches where id like 'T7\\_%'`)
  afterAll(async () => {
    await wipe()
    await db.$client.end()
  })

  test('tier + matchup candidates per bracket and region; remakes, role-less rows and unknown champions are out', async () => {
    await wipe()
    for (const g of [
      game('T7_1', 'EUW1', 'DIAMOND', true),
      game('T7_2', 'BR1', 'EMERALD', true),
      game('T7_3', 'EUW1', 'MASTER', false),
      game('T7_remake', 'EUW1', 'MASTER', true, true),
    ])
      await saveCrawledMatch(db, g)
    const { tiers, matchups } = await crawledTierFetch(
      db,
      [PATCH],
      new Map([
        [A, 1],
        [B, 2],
      ]),
    )
    const a = (bracket: string, region: string) =>
      tiers.find((t) => t.championKey === 1 && t.bracket === bracket && t.region === region)
    expect(tiers.every((t) => t.source === 'riot' && t.role === 'TOP' && t.pickRate === null)).toBe(true)
    expect(a('ALL', 'GLOBAL')).toMatchObject({ games: 3, wins: 2 })
    expect(a('EMERALD_PLUS', 'GLOBAL')).toMatchObject({ games: 3, wins: 2 })
    expect(a('DIAMOND_PLUS', 'GLOBAL')).toMatchObject({ games: 2, wins: 1 })
    expect(a('MASTER_PLUS', 'GLOBAL')).toMatchObject({ games: 1, wins: 0 })
    expect(a('ALL', 'EUW')).toMatchObject({ games: 2, wins: 1 })
    expect(a('ALL', 'KR')).toBeUndefined()
    expect(tiers.some((t) => t.region !== 'GLOBAL' && t.region !== 'EUW')).toBe(false) // BR1 is GLOBAL only
    expect(matchups.every((m) => m.championKey === 1 || m.championKey === 2)).toBe(true) // Other* champs: not in keyOf
    const vs = matchups.find(
      (m) => m.championKey === 1 && m.opponentKey === 2 && m.bracket === 'ALL' && m.region === 'GLOBAL',
    )
    // Lane diffs: mean of A minus B over games where both have it (every game here).
    expect(vs).toMatchObject({ games: 3, wins: 2, goldAt15: 500, xpAt15: -200, csAt15: null })
    expect(
      matchups.find((m) => m.championKey === 2 && m.opponentKey === 1 && m.bracket === 'ALL' && m.region === 'GLOBAL'),
    ).toMatchObject({ games: 3, wins: 1, goldAt15: -500 })
  })

  test('build aggregates: every crawled game of the champion with a role is counted, columns possibly null', async () => {
    const agg = await crawledBuildAggregates(db, A, [PATCH], { legendary: [], boots: [] })
    expect(agg.base.filter((r) => r.patch === PATCH).reduce((n, r) => n + r.n, 0)).toBe(3) // the remake is out
    expect(agg.base[0]).toMatchObject({ role: 'TOP' })
    expect(agg.skills).toEqual([]) // no game of the fixture has a skill order
    expect(agg.itemGames).toEqual([])
  })
})
