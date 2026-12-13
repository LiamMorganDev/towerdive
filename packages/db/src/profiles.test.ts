import type { Role } from '@towerdive/shared'
import { eq, inArray, like } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import { createDb } from './index.ts'
import {
  getMatchDetail,
  getProfile,
  likePrefix,
  type ProfileWrite,
  saveProfile,
  searchProfiles,
  storedMatches,
} from './profiles.ts'
import { matches, rankHistory, riotAccounts } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const ID = { gameName: 'Test Player', tagLine: 'TST' }
const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

function match(id: string, startedAt: string, season = 16, replaces: string[] = []): ProfileWrite['matches'][number] {
  return {
    row: {
      id,
      platform: 'OC1',
      queue: 'RANKED_SOLO',
      patch: `${season}.1`,
      season,
      startedAt: new Date(startedAt),
      durationSec: 1800,
      remake: false,
      winningTeam: 'BLUE',
      firstDragon: 'RED',
    },
    replaces,
    participants: Array.from({ length: 10 }, (_, slot) => ({
      slot,
      puuid: slot === 2 ? 'test-puuid-me' : null,
      gameName: slot === 2 ? ID.gameName : `P${slot}`,
      tagLine: 'TST',
      championId: `Champ${slot}`,
      championName: `Champ ${slot}`,
      team: slot < 5 ? ('BLUE' as const) : ('RED' as const),
      role: ROLES[slot % 5] as Role,
      win: slot < 5,
      kills: slot,
      deaths: 1,
      assists: 1,
      cs: 100,
      damage: 1000,
      gold: 1000,
      visionScore: 10,
      items: [1, 2, 3, 4, 5, 6, 7],
      placement: slot + 1,
    })),
  }
}
const write = (ms: ProfileWrite['matches']): ProfileWrite => ({
  account: {
    puuid: 'test-puuid-me',
    platform: 'OC1',
    gameName: ID.gameName,
    tagLine: ID.tagLine,
    riotIdKey: 'test player#tst',
    level: 30,
    profileIconId: 1,
    rank: null,
    championPool: [],
    sources: ['opgg'],
    refreshedAt: new Date('2026-12-09T12:00:00Z'),
  },
  matches: ms,
})

test('likePrefix lower-cases and escapes LIKE wildcards', () => {
  expect(likePrefix('Test Pl')).toBe('test pl%')
  expect(likePrefix('100%_a\\b')).toBe('100\\%\\_a\\\\b%')
})

describe.skipIf(!url)('profiles store', () => {
  const db = createDb(url ?? '')
  afterAll(async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    await db.delete(riotAccounts).where(inArray(riotAccounts.puuid, ['test-puuid-me']))
    await db.delete(rankHistory).where(inArray(rankHistory.puuid, ['test-puuid-me']))
    await db.$client.end()
  })

  test('save → read back a profile with lane opponent, first dragon and sessions', async () => {
    await saveProfile(
      db,
      write([
        match('TEST_opgg:a', '2026-12-09T10:00:00Z'),
        match('TEST_2', '2026-12-09T10:40:00Z'),
        match('TEST_3', '2026-12-08T10:00:00Z'),
      ]),
    )
    const p = await getProfile(db, 'OC1', { gameName: 'test player', tagLine: 'tst' }, new Date('2026-12-09T12:00:00Z'))
    expect(p?.matches.map((m) => [m.id, m.sessionGame])).toEqual([
      ['TEST_2', 2],
      ['TEST_opgg:a', 1],
      ['TEST_3', 1],
    ])
    expect(p?.matches[0]).toMatchObject({
      role: 'MIDDLE',
      laneOpponentId: 'Champ7',
      teamFirstDragon: false,
      result: 'WIN',
    })
    expect(p?.summary?.parts[0]).toMatchObject({ kind: 'role', roles: ['MIDDLE'] })
    // Encounters: the 9 others (null puuid, same names) met in all 3 games; the owner never listed.
    expect(p?.encounters).toMatchObject({ games: 3, total: 9 })
    expect(p?.encounters.players.find((x) => x.riotId.gameName === 'P7')).toMatchObject({
      games: 3,
      againstGames: 3,
      against: { wins: 3, losses: 0 },
    })
    expect((await storedMatches(db, 'OC1', ID)).map((s) => s.id).sort()).toEqual(['TEST_2', 'TEST_3', 'TEST_opgg:a'])
    const d = await getMatchDetail(db, 'OC1', ID, 'TEST_2')
    expect(d?.participants.filter((x) => x.isPlayer)).toHaveLength(1)
  })

  test('searchProfiles: prefix within one platform, wildcards literal', async () => {
    await saveProfile(db, write([match('TEST_1', '2026-12-09T10:00:00Z')]))
    expect((await searchProfiles(db, 'OC1', 'Test P')).map((s) => s.gameName)).toEqual(['Test Player'])
    expect(await searchProfiles(db, 'EUW1', 'Test P')).toEqual([])
    expect(await searchProfiles(db, 'OC1', 'T%')).toEqual([])
    expect(await searchProfiles(db, 'OC1', '_est')).toEqual([])
  })

  test('searchProfiles: typos and doubled letters still find the profile', async () => {
    await saveProfile(db, write([match('TEST_1', '2026-12-09T10:00:00Z')]))
    expect((await searchProfiles(db, 'OC1', 'Tesst Playr')).map((s) => s.gameName)).toEqual(['Test Player'])
    expect((await searchProfiles(db, 'OC1', 'testt playerr')).map((s) => s.gameName)).toEqual(['Test Player'])
    expect(await searchProfiles(db, 'OC1', 'zzqq')).toEqual([])
  })

  test('a Riot id replaces the stored opgg row; seasons older than current - 1 are pruned', async () => {
    await saveProfile(
      db,
      write([
        match('TEST_1', '2026-12-09T10:00:00Z', 16, ['TEST_opgg:a']),
        match('TEST_old', '2024-06-01T00:00:00Z', 14),
      ]),
    )
    const ids = (await storedMatches(db, 'OC1', ID)).map((s) => s.id).sort()
    expect(ids).toEqual(['TEST_1', 'TEST_2', 'TEST_3'])
  })

  test('rank snapshots: written only on change, read back as the season card', async () => {
    await db.delete(rankHistory).where(eq(rankHistory.puuid, 'test-puuid-me'))
    const ranked = (at: string, lp: number, wins: number): ProfileWrite => {
      const w = write([match('TEST_1', '2026-12-09T10:00:00Z')])
      return {
        ...w,
        account: {
          ...w.account,
          rank: { queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp, wins, losses: 5 },
          lastSeasonRank: { tier: 'SILVER', division: 'I', lp: 12 },
          refreshedAt: new Date(at),
        },
      }
    }
    await saveProfile(db, ranked('2026-12-09T12:00:00Z', 40, 5))
    await saveProfile(db, ranked('2026-12-09T12:20:00Z', 40, 5)) // unchanged: no row
    await saveProfile(db, ranked('2026-12-09T13:00:00Z', 61, 6))
    const rows = await db.select().from(rankHistory).where(eq(rankHistory.puuid, 'test-puuid-me'))
    expect(rows.map((r) => [r.season, r.lp])).toEqual([
      [16, 40],
      [16, 61],
    ])
    const p = await getProfile(db, 'OC1', ID)
    expect(p?.season).toMatchObject({
      snapshots: 2,
      start: { lp: 40, at: '2026-12-09T12:00:00.000Z' },
      peak: { lp: 61 },
      lpChange: 21,
      lastSeason: { tier: 'SILVER', division: 'I', lp: 12 },
    })
  })
})
