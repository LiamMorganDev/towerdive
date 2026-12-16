import { expect, test } from 'vitest'
import { accountSchema } from './account.ts'
import { mockAccount, mockMatchDetail, mockProfile } from './mock/profile.ts'
import {
  championPoolEntrySchema,
  isSummonersRiftQueue,
  matchDetailSchema,
  profileSchema,
  type Queue,
  queueById,
  queueFilterOf,
  queueFilterSchema,
  RANKED_QUEUES,
  SUMMONERS_RIFT_QUEUES,
} from './profile.ts'
import { participantCandidateSchema } from './profile-sources.ts'
import { lpReportSchema } from './ranked.ts'

test.each(['ready', 'thin', 'empty', 'long'] as const)('mock profile %s matches the schema', (variant) => {
  expect(() => profileSchema.parse(mockProfile(variant))).not.toThrow()
})

test('queueById includes all 5v5 PvP queues and excludes Arena, Co-op vs AI, Custom, Tutorial and TFT', () => {
  expect(queueById[400]).toBe('NORMAL_DRAFT')
  expect(queueById[420]).toBe('RANKED_SOLO')
  expect(queueById[430]).toBe('NORMAL_BLIND')
  expect(queueById[440]).toBe('RANKED_FLEX')
  expect(queueById[480]).toBe('SWIFTPLAY')
  expect(queueById[490]).toBe('QUICKPLAY')
  expect(queueById[700]).toBe('CLASH')
  expect(queueById[450]).toBe('ARAM')
  expect(queueById[720]).toBe('ARAM_CLASH')
  expect(queueById[900]).toBe('ARURF')
  expect(queueById[1020]).toBe('ONE_FOR_ALL')
  expect(queueById[1400]).toBe('ULT_SPELLBOOK')
  expect(queueById[1900]).toBe('URF')
  expect(queueById[2300]).toBe('BRAWL')
  expect(queueById[2400]).toBe('ARAM_MAYHEM')
  for (const excluded of [0, 830, 840, 850, 870, 880, 890, 1090, 1100, 1700, 1710, 2000]) {
    expect(excluded in queueById).toBe(false)
  }
})

test('isSummonersRiftQueue separates the 8 SR queues from non-SR 5v5 modes', () => {
  const sr = new Set<Queue>(SUMMONERS_RIFT_QUEUES)
  expect(sr.size).toBe(8)
  for (const q of Object.values(queueById)) {
    expect(isSummonersRiftQueue(q)).toBe(sr.has(q))
  }
  expect(isSummonersRiftQueue('RANKED_SOLO')).toBe(true)
  expect(isSummonersRiftQueue('CLASH')).toBe(true)
  expect(isSummonersRiftQueue('ARAM')).toBe(false)
  expect(isSummonersRiftQueue('URF')).toBe(false)
  expect(isSummonersRiftQueue('ARAM_MAYHEM')).toBe(false)
})

test('queueFilterOf collapses unranked SR queues into NORMAL and keeps every other queue distinct', () => {
  expect(queueFilterOf('NORMAL_DRAFT')).toBe('NORMAL')
  expect(queueFilterOf('NORMAL_BLIND')).toBe('NORMAL')
  expect(queueFilterOf('QUICKPLAY')).toBe('NORMAL')
  expect(queueFilterOf('SWIFTPLAY')).toBe('NORMAL')
  for (const q of [
    'RANKED_SOLO',
    'RANKED_FLEX',
    'CLASH',
    'ARAM',
    'ARAM_CLASH',
    'ARURF',
    'URF',
    'ONE_FOR_ALL',
    'ULT_SPELLBOOK',
    'BRAWL',
    'ARAM_MAYHEM',
  ] as const) {
    expect(queueFilterOf(q)).toBe(q)
    expect(queueFilterSchema.safeParse(queueFilterOf(q)).success).toBe(true)
  }
  expect(queueFilterSchema.safeParse('ALL').success).toBe(true)
})

test('participantCandidateSchema accepts null or undefined role', () => {
  const base = {
    puuid: null,
    gameName: 'A',
    tagLine: 'EUW',
    profileIconId: null,
    championKey: 103,
    team: 'BLUE' as const,
    win: true,
    kills: 5,
    deaths: 2,
    assists: 7,
    cs: 50,
    damage: 15000,
    gold: 10000,
    visionScore: 0,
    items: [0, 0, 0, 0, 0, 0, 0],
  }
  expect(() => participantCandidateSchema.parse({ ...base, role: null })).not.toThrow()
  expect(() => participantCandidateSchema.parse({ ...base, role: undefined })).not.toThrow()
  expect(() => participantCandidateSchema.parse(base)).not.toThrow()
})

test('mock ready profile has a realistic multi-queue mix and SR-only analytics', () => {
  const p = mockProfile('ready')
  const queues = new Set(p.matches.map((m) => m.queue))
  for (const expected of ['RANKED_SOLO', 'RANKED_FLEX', 'NORMAL_DRAFT', 'SWIFTPLAY', 'ARAM', 'URF'] as const) {
    expect(queues.has(expected)).toBe(true)
  }
  const srCount = p.matches.filter((m) => isSummonersRiftQueue(m.queue)).length
  expect(srCount).toBeGreaterThanOrEqual(50)
  expect(p.insights.games).toBe(srCount)

  const arams = p.matches.filter((m) => m.queue === 'ARAM')
  expect(arams.length).toBeGreaterThan(0)
  for (const m of arams) {
    expect(m.role).toBeNull()
    expect(m.laneOpponentId).toBeNull()
    expect(m.teamFirstDragon).toBeNull()
    expect(m.visionScore).toBe(0)
    expect(m.items[6]).toBe(0)
  }
  const urfs = p.matches.filter((m) => m.queue === 'URF')
  expect(urfs.length).toBeGreaterThan(0)
  for (const m of urfs) {
    expect(m.role).toBeNull()
    expect(m.laneOpponentId).toBeNull()
  }
})

test('lever counts agree with their proving games and include only SR matches', () => {
  const p = mockProfile('ready')
  const byId = new Map(p.matches.map((m) => [m.id, m]))
  for (const l of p.levers) {
    expect(l.matchIds).toHaveLength(l.games)
    expect(l.matchIds.filter((id) => byId.get(id)?.result === 'WIN')).toHaveLength(l.wins)
    expect(l.matchIds.every((id) => isSummonersRiftQueue(byId.get(id)?.queue as Queue))).toBe(true)
  }
})

test('season Solo/Duo pool adds up to the rank record; other queues and null stats are in the fixture', () => {
  const p = mockProfile('ready')
  const solo = p.championPool.filter((c) => c.queue === 'RANKED_SOLO')
  expect(solo.reduce((s, c) => s + c.games, 0)).toBe((p.rank?.wins ?? 0) + (p.rank?.losses ?? 0))
  expect(solo.reduce((s, c) => s + c.wins, 0)).toBe(p.rank?.wins)
  expect(new Set(p.championPool.map((c) => c.queue))).toEqual(new Set(RANKED_QUEUES))
  expect(p.championPool.some((c) => c.stats === null)).toBe(true)
  expect(profileSchema.parse(p).championPool).toEqual(p.championPool)
})

test('pool entries stored before queue/stats existed read as Solo/Duo with no stats', () => {
  const old = { championId: 'Ahri', championName: 'Ahri', role: 'MIDDLE', games: 3, wins: 2 }
  expect(championPoolEntrySchema.parse(old)).toEqual({ ...old, queue: 'RANKED_SOLO', stats: null })
  expect(championPoolEntrySchema.safeParse({ ...old, queue: 'ARAM' }).success).toBe(false)
  expect(queueById[710]).toBe('RANKED_5S')
})

test('mock match detail matches the schema for both SR and non-SR matches and keeps the player at their placement', () => {
  const p = mockProfile('ready')
  for (const m of p.matches.slice(0, 12)) {
    const d = matchDetailSchema.parse(mockMatchDetail(m, p.riotId))
    expect(d.participants.find((x) => x.isPlayer)?.placement).toBe(m.placement)
    expect(new Set(d.participants.map((x) => x.placement)).size).toBe(10)
    expect(new Set(d.participants.map((x) => x.gameName)).size).toBe(10)
    const me = d.participants.find((x) => x.isPlayer)
    const teamKills = d.participants.filter((x) => x.team === me?.team).reduce((s, x) => s + x.kills, 0)
    expect((me?.kills ?? 0) + (me?.assists ?? 0)).toBeLessThanOrEqual(teamKills)
    if (!isSummonersRiftQueue(m.queue)) {
      expect(d.participants.every((x) => x.role === null)).toBe(true)
    }
    if (m.queue === 'ARAM') {
      expect(d.participants.every((x) => x.visionScore === 0)).toBe(true)
    }
  }
  const sample = p.matches.find((m) => m.queue === 'ARAM')
  expect(sample).toBeDefined()
  for (const q of ['ARAM_CLASH', 'ARAM_MAYHEM', 'BRAWL'] as const) {
    if (!sample) continue
    const d = matchDetailSchema.parse(mockMatchDetail({ ...sample, queue: q }, p.riotId))
    expect(d.participants.every((x) => x.role === null && x.visionScore === 0 && x.items[6] === 0)).toBe(true)
  }
})

test('mock account matches the schema', () => {
  expect(() => accountSchema.parse(mockAccount())).not.toThrow()
})

test('lpHistory defaults to empty lines for older servers', () => {
  const { lpHistory: _, ...old } = mockProfile('ready')
  expect(profileSchema.parse(old).lpHistory).toEqual({ solo: [], flex: [] })
})

test('lp report rejects a non-ranked queue and an absurd delta', () => {
  const ok = {
    platform: 'EUW1',
    gameName: 'Nightlane',
    tagLine: 'EUW',
    gameId: 7123,
    queue: 'RANKED_SOLO_5x5',
    lpDelta: 21,
    tier: 'GOLD',
    division: 'II',
    lp: 47,
    endedAt: 1_765_000_000_000,
  }
  expect(lpReportSchema.safeParse(ok).success).toBe(true)
  expect(lpReportSchema.safeParse({ ...ok, queue: 'RANKED_5S' }).success).toBe(false)
  expect(lpReportSchema.safeParse({ ...ok, lpDelta: 400 }).success).toBe(false)
})
