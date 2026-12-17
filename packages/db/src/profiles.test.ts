import { profileSchema, type Queue, type Role } from '@towerdive/shared'
import { eq, inArray, like } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import { pruneCrawled, saveCrawledMatch } from './crawl.ts'
import type { EncounterRow } from './encounters.ts'
import { createDb } from './index.ts'
import {
  getMatchDetail,
  getProfile,
  likePrefix,
  type ProfileWrite,
  saveProfile,
  searchProfiles,
  storedMatches,
  toProfile,
} from './profiles.ts'
import { matches, matchParticipants, rankHistory, riotAccounts } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const ID = { gameName: 'Test Player', tagLine: 'TST' }
const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

function match(
  id: string,
  startedAt: string,
  season = 16,
  replaces: string[] = [],
  queue: Queue = 'RANKED_SOLO',
  roleless = false,
): ProfileWrite['matches'][number] {
  return {
    row: {
      id,
      platform: 'OC1',
      queue,
      patch: `${season}.1`,
      season,
      startedAt: new Date(startedAt),
      durationSec: roleless ? 1100 : 1800,
      remake: false,
      winningTeam: 'BLUE',
      firstDragon: roleless ? null : 'RED',
    },
    replaces,
    participants: Array.from({ length: 10 }, (_, slot) => ({
      slot,
      puuid: slot === 2 ? 'test-puuid-me' : null,
      gameName: slot === 2 ? ID.gameName : `P${slot}`,
      tagLine: 'TST',
      profileIconId: null,
      championId: `Champ${slot}`,
      championName: `Champ ${slot}`,
      team: slot < 5 ? ('BLUE' as const) : ('RED' as const),
      role: roleless ? null : (ROLES[slot % 5] as Role),
      win: slot < 5,
      kills: slot,
      deaths: 1,
      assists: 1,
      cs: 100,
      damage: 1000,
      gold: 1000,
      visionScore: roleless ? 0 : 10,
      items: [1, 2, 3, 4, 5, 6, roleless ? 0 : 7],
      spells: null,
      keystone: null,
      subStyle: null,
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

function toRows(ms: ProfileWrite['matches']) {
  const mine: { m: typeof matches.$inferSelect; p: typeof matchParticipants.$inferSelect }[] = []
  const everyone: (typeof matchParticipants.$inferSelect)[] = []
  const met: EncounterRow[] = []
  for (const item of ms) {
    const m = item.row as typeof matches.$inferSelect
    const ps = item.participants.map((p) => ({
      ...p,
      matchId: m.id,
      puuid: p.puuid ?? null,
      profileIconId: p.profileIconId ?? null,
      role: p.role ?? null,
    })) as (typeof matchParticipants.$inferSelect)[]
    everyone.push(...ps)
    const me = ps.find((p) => p.puuid === 'test-puuid-me')
    if (!me) throw new Error('expected owner participant')
    mine.push({ m, p: me })
    for (const o of ps) {
      if (o.slot === me.slot) continue
      met.push({
        matchId: m.id,
        startedAt: m.startedAt,
        queue: m.queue,
        remake: m.remake,
        ownerTeam: me.team,
        ownerWin: me.win,
        p: {
          puuid: o.puuid,
          gameName: o.gameName,
          tagLine: o.tagLine,
          profileIconId: o.profileIconId,
          championId: o.championId,
          championName: o.championName,
          team: o.team,
        },
      })
    }
  }
  return { mine, everyone, met }
}

test('toProfile: ARAM/URF have null role & laneOpponentId, count in matches + encounters, never pollute SR analytics', () => {
  const account = {
    ...write([]).account,
    lastSeasonRank: null,
  } as typeof riotAccounts.$inferSelect
  const sr1 = match('SR_1', '2026-12-09T10:00:00Z', 16, [], 'RANKED_SOLO', false)
  const sr2 = match('SR_2', '2026-12-09T09:00:00Z', 16, [], 'NORMAL_DRAFT', false)
  const aram = match('ARAM_1', '2026-12-09T11:00:00Z', 16, [], 'ARAM', true)
  const urf = match('URF_1', '2026-12-09T10:30:00Z', 16, [], 'URF', true)
  // Make ARAM & URF losses with high deaths so pollution would immediately show up in insights/levers/summary.
  for (const nonSr of [aram, urf]) {
    nonSr.row.winningTeam = 'RED'
    for (const p of nonSr.participants) {
      p.win = p.team === 'RED'
      p.deaths = 12
    }
  }
  const { mine, everyone, met } = toRows([aram, urf, sr1, sr2])
  const p = profileSchema.parse(toProfile(account, mine, everyone, new Date('2026-12-09T12:00:00Z'), [], met))

  expect(p.matches.map((m) => [m.id, m.queue, m.role, m.laneOpponentId])).toEqual([
    ['ARAM_1', 'ARAM', null, null],
    ['URF_1', 'URF', null, null],
    ['SR_1', 'RANKED_SOLO', 'MIDDLE', 'Champ7'],
    ['SR_2', 'NORMAL_DRAFT', 'MIDDLE', 'Champ7'],
  ])
  // Insights & summary count strictly the 2 SR wins (never the 2 ARAM/URF losses).
  expect(p.insights.games).toBe(2)
  expect(p.insights.sides.blue).toEqual({ games: 2, wins: 2 })
  expect(p.insights.form.recent).toEqual(['WIN', 'WIN'])
  expect(p.summary?.parts[0]).toMatchObject({ kind: 'role', roles: ['MIDDLE'], games: 2, of: 2 })
  // Encounters read all 4 games (SR + ARAM + URF).
  expect(p.encounters.games).toBe(4)
  expect(p.encounters.players.find((x) => x.riotId.gameName === 'P7')).toMatchObject({
    games: 4,
    against: { wins: 2, losses: 2 },
  })
})

test('toProfile: separate srMine prevents ARAM-heavy history from starving SR analytics', () => {
  const account = { ...write([]).account, lastSeasonRank: null } as typeof riotAccounts.$inferSelect
  const arams = Array.from({ length: 5 }, (_, i) =>
    match(`ARAM_${i}`, new Date(Date.parse('2026-12-09T11:00:00Z') - i * 3600_000).toISOString(), 16, [], 'ARAM', true),
  )
  const olderSr = [
    match('SR_OLD_1', '2026-12-01T10:00:00Z', 16, [], 'RANKED_SOLO', false),
    match('SR_OLD_2', '2026-12-01T09:00:00Z', 16, [], 'RANKED_FLEX', false),
  ]
  const historyRows = toRows(arams)
  const srRows = toRows(olderSr)
  const p = profileSchema.parse(
    toProfile(
      account,
      historyRows.mine,
      [...historyRows.everyone, ...srRows.everyone],
      new Date('2026-12-09T12:00:00Z'),
      [],
      [...historyRows.met, ...srRows.met],
      srRows.mine,
    ),
  )
  expect(p.matches).toHaveLength(5)
  expect(p.matches.every((m) => m.queue === 'ARAM' && m.role === null && m.laneOpponentId === null)).toBe(true)
  expect(p.insights.games).toBe(2)
  expect(p.summary?.parts[0]).toMatchObject({ kind: 'role', roles: ['MIDDLE'], games: 2, of: 2 })
})

describe.skipIf(!url)('profiles store', () => {
  const db = createDb(url ?? '')
  afterAll(async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    await db
      .delete(riotAccounts)
      .where(inArray(riotAccounts.puuid, ['test-puuid-me', 'test-puuid-riot', 'test-puuid-old']))
    await db.delete(rankHistory).where(inArray(rankHistory.puuid, ['test-puuid-me', 'test-puuid-riot']))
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
          flexRank: { queue: 'RANKED_FLEX_SR', tier: 'BRONZE', division: 'I', lp: 70, wins: 2, losses: 1 },
          lastSeasonFlexRank: null,
          refreshedAt: new Date(at),
        },
      }
    }
    await saveProfile(db, ranked('2026-12-09T12:00:00Z', 40, 5))
    await saveProfile(db, ranked('2026-12-09T12:20:00Z', 40, 5)) // unchanged: no row
    await saveProfile(db, ranked('2026-12-09T13:00:00Z', 61, 6))
    const rows = await db.select().from(rankHistory).where(eq(rankHistory.puuid, 'test-puuid-me'))
    // Flex is unchanged across saves: one row; Solo/Duo changed once: two rows.
    expect(rows.map((r) => [r.queue, r.season, r.lp]).sort()).toEqual([
      ['RANKED_FLEX_SR', 16, 70],
      ['RANKED_SOLO_5x5', 16, 40],
      ['RANKED_SOLO_5x5', 16, 61],
    ])
    const p = await getProfile(db, 'OC1', ID)
    expect(p?.season).toMatchObject({
      snapshots: 2,
      start: { lp: 40, at: '2026-12-09T12:00:00.000Z' },
      peak: { lp: 61 },
      lpChange: 21,
      lastSeason: { tier: 'SILVER', division: 'I', lp: 12 },
    })
    expect(p?.flexRank?.tier).toBe('BRONZE')
    expect(p?.flexSeason).toMatchObject({ snapshots: 1, start: { lp: 70 }, lastSeason: null })
  })

  test('ARAM/URF stored with role null: returned in history + encounters, excluded from SR analytics', async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    await saveProfile(
      db,
      write([
        match('TEST_SR', '2026-12-09T10:00:00Z', 16, [], 'RANKED_SOLO', false),
        match('TEST_ARAM', '2026-12-09T11:00:00Z', 16, [], 'ARAM', true),
        match('TEST_URF', '2026-12-09T10:30:00Z', 16, [], 'URF', true),
      ]),
    )
    const p = await getProfile(db, 'OC1', ID, new Date('2026-12-09T12:00:00Z'))
    expect(p?.matches.map((m) => [m.id, m.queue, m.role, m.laneOpponentId])).toEqual([
      ['TEST_ARAM', 'ARAM', null, null],
      ['TEST_URF', 'URF', null, null],
      ['TEST_SR', 'RANKED_SOLO', 'MIDDLE', 'Champ7'],
    ])
    expect(p?.insights.games).toBe(1)
    expect(p?.encounters.games).toBe(3)
    const d = await getMatchDetail(db, 'OC1', ID, 'TEST_ARAM')
    expect(d?.participants.every((x) => x.role === null)).toBe(true)
  })

  test('puuid switch op.gg → Riot: games, rank snapshots and prune protection follow the account; riot flag read back', async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    await db.delete(rankHistory).where(inArray(rankHistory.puuid, ['test-puuid-me', 'test-puuid-riot']))
    const ranked = (puuid: string, at: string): ProfileWrite => {
      const w = write([match('TEST_P1', '2026-12-09T10:00:00Z'), match('TEST_P2', '2026-12-09T11:00:00Z')])
      // The merge puts the account's puuid on the owner's rows.
      for (const m of w.matches) for (const x of m.participants) if (x.slot === 2) x.puuid = puuid
      return {
        ...w,
        account: {
          ...w.account,
          puuid,
          rank: { queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 5, losses: 5 },
          refreshedAt: new Date(at),
        },
      }
    }
    const previous = ranked('test-puuid-me', '2026-12-09T12:00:00Z')
    previous.account.lastSeasonRank = { tier: 'SILVER', division: 'II', lp: 32 }
    await saveProfile(db, previous)
    expect((await getProfile(db, 'OC1', ID))?.puuid).toBe('test-puuid-me')
    expect((await storedMatches(db, 'OC1', ID)).every((x) => !x.riot)).toBe(true)
    // A snapshot the Riot puuid already has at the very same instant: the move must not hit the primary key.
    await db.insert(rankHistory).values({
      puuid: 'test-puuid-riot',
      queue: 'RANKED_SOLO_5x5',
      season: 16,
      takenAt: new Date('2026-12-09T12:00:00Z'),
      tier: 'GOLD',
      division: 'II',
      lp: 40,
      wins: 5,
      losses: 5,
    })
    // A crawled game (older patches around it) the owner played under OUR key's puuid; unrelated stale crawled game next to it.
    const crawledGame = (id: string, patch: string, owner: string | null) => {
      const m = match(id, '2026-12-09T09:00:00Z')
      return {
        tier: 'EMERALD' as const,
        row: { ...m.row, patch, crawled: undefined },
        participants: m.participants.map((x) => ({
          ...x,
          puuid: x.slot === 2 ? owner : null,
          source: 'riot' as const,
        })),
      }
    }
    for (const g of [
      crawledGame('TEST_C10', '16.10', null),
      crawledGame('TEST_C11', '16.11', null),
      crawledGame('TEST_Cmine', '16.9', 'test-puuid-riot'),
      crawledGame('TEST_Cother', '16.9', 'someone-else'),
    ])
      await saveCrawledMatch(db, g)

    const sw = ranked('test-puuid-riot', '2026-12-09T13:00:00Z')
    await saveProfile(db, { ...sw, aliases: ['test-puuid-me'] })

    expect((await getProfile(db, 'OC1', ID))?.puuid).toBe('test-puuid-riot')
    expect(await db.select().from(riotAccounts).where(eq(riotAccounts.puuid, 'test-puuid-me'))).toHaveLength(0)
    expect(await db.select().from(rankHistory).where(eq(rankHistory.puuid, 'test-puuid-me'))).toHaveLength(0)
    expect(await db.select().from(rankHistory).where(eq(rankHistory.puuid, 'test-puuid-riot'))).toHaveLength(1)
    const stored = await storedMatches(db, 'OC1', ID)
    expect(stored.map((x) => x.id).sort()).toEqual(['TEST_Cmine', 'TEST_P1', 'TEST_P2'].sort())
    expect(stored.find((x) => x.id === 'TEST_Cmine')?.riot).toBe(true)
    expect(stored.find((x) => x.id === 'TEST_P1')?.riot).toBe(false)
    // SR games without a skill order are timeline-backfill candidates.
    expect(stored.map((x) => x.tl)).toEqual(stored.map(() => false))
    const p = await getProfile(db, 'OC1', ID, new Date('2026-12-09T14:00:00Z'))
    expect(p?.puuid).toBe('test-puuid-riot')
    expect(p?.matches.map((m) => m.id).sort()).toEqual(['TEST_Cmine', 'TEST_P1', 'TEST_P2'])
    expect(p?.season?.snapshots).toBe(1)
    expect(p?.season?.lastSeason).toEqual(previous.account.lastSeasonRank)

    // The crawled game the profile owner played survives retention; the unrelated stale one goes.
    await pruneCrawled(db, like(matches.id, 'TEST\\_C%'))
    const left = (await db.select({ id: matches.id }).from(matches).where(like(matches.id, 'TEST\\_C%'))).map(
      (r) => r.id,
    )
    expect(left.sort()).toEqual(['TEST_C10', 'TEST_C11', 'TEST_Cmine'])
  })

  test('alias guard: a puuid stored under another Riot ID (a renamed or taken name) keeps its rows and account', async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    // A, renamed to "Renamed", still stored under op.gg's puuid.
    const renamed = write([match('TEST_R1', '2026-12-09T10:00:00Z')])
    for (const x of renamed.matches[0]?.participants ?? []) if (x.slot === 2) x.puuid = 'test-puuid-old'
    await saveProfile(db, {
      ...renamed,
      account: {
        ...renamed.account,
        puuid: 'test-puuid-old',
        gameName: 'Renamed',
        tagLine: 'TST',
        riotIdKey: 'renamed#tst',
      },
    })
    // B now holds "Test Player"; a stale op.gg mapping hands us A's puuid as B's alias.
    await saveProfile(db, {
      ...write([]),
      account: { ...write([]).account, puuid: 'test-puuid-riot' },
      aliases: ['test-puuid-old'],
    })
    const rows = await db.select().from(matchParticipants).where(eq(matchParticipants.puuid, 'test-puuid-old'))
    expect(rows).toHaveLength(1)
    expect(await db.select().from(riotAccounts).where(eq(riotAccounts.puuid, 'test-puuid-old'))).toHaveLength(1)
    expect(
      await db.select().from(matchParticipants).where(eq(matchParticipants.puuid, 'test-puuid-riot')),
    ).toHaveLength(0)
    await db.delete(riotAccounts).where(eq(riotAccounts.puuid, 'test-puuid-old'))
  })

  test('derivePool (scrapers off): pool from stored ranked games per champion + role; stored last-season ranks survive', async () => {
    await db.delete(matches).where(like(matches.id, 'TEST%'))
    const base = write([
      match('TEST_D1', '2026-12-09T10:00:00Z'),
      match('TEST_D2', '2026-12-09T11:00:00Z'),
      match('TEST_D3', '2026-12-09T12:00:00Z', 16, [], 'RANKED_FLEX'),
      match('TEST_D4', '2026-12-09T13:00:00Z', 16, [], 'ARAM', true),
      match('TEST_D5', '2026-12-09T14:00:00Z', 16, [], 'NORMAL_DRAFT'),
      match('TEST_D6', '2026-12-09T15:00:00Z', 15), // ranked, but last season
      match('TEST_D7', '2026-12-09T16:00:00Z'), // ranked remake
    ])
    for (const game of base.matches) {
      for (const player of game.participants) player.source = 'riot'
    }
    base.matches.push(match('TEST_D8', '2026-12-09T17:00:00Z')) // legacy scraper row without Riot detail
    const remake = base.matches[6]
    if (remake) remake.row.remake = true
    const lost = base.matches[1]?.participants.find((p) => p.slot === 2)
    if (lost) lost.win = false
    await saveProfile(db, {
      ...base,
      account: { ...base.account, lastSeasonRank: { tier: 'SILVER', division: 'I', lp: 12 } },
    })
    // A Riot-only refresh: last-season rank left undefined (kept), pool asked for.
    await saveProfile(db, { ...base, derivePool: true })
    const [row] = await db.select().from(riotAccounts).where(eq(riotAccounts.puuid, 'test-puuid-me'))
    expect(row?.lastSeasonRank).toEqual({ tier: 'SILVER', division: 'I', lp: 12 })
    expect(row?.championPool).toEqual([
      {
        championId: 'Champ2',
        championName: 'Champ 2',
        role: 'MIDDLE',
        queue: 'RANKED_SOLO',
        games: 2,
        wins: 1,
        stats: null,
      },
      {
        championId: 'Champ2',
        championName: 'Champ 2',
        role: 'MIDDLE',
        queue: 'RANKED_FLEX',
        games: 1,
        wins: 1,
        stats: null,
      },
    ])
    // Without the flag the pool is written as given.
    await saveProfile(db, base)
    const [again] = await db.select().from(riotAccounts).where(eq(riotAccounts.puuid, 'test-puuid-me'))
    expect(again?.championPool).toEqual([])
  })
})
