import { expect, test } from 'vitest'
import {
  blitzCandidate,
  champion,
  deeplolCandidate,
  opggCandidate,
  SUBJECT,
  uggCandidate,
  xdxCandidate,
} from './fixtures.ts'
import { mergeProfile, placements } from './merge.ts'

const now = new Date('2026-12-09T12:00:00Z')

test('op.gg + u.gg copies of the same games merge into one match each, under the Riot id', () => {
  const w = mergeProfile({ platform: 'KR', candidates: [uggCandidate(), opggCandidate()], stored: [], champion, now })
  expect(w.matches).toHaveLength(3)
  const [m] = w.matches
  expect(m?.row).toMatchObject({ id: 'KR_8421752997', queue: 'RANKED_SOLO', season: 16, winningTeam: 'RED' })
  // op.gg is the base (puuids), u.gg contributes the Riot id; op.gg knew the first dragon.
  expect(m?.row.firstDragon).toBe('BLUE')
  expect(m?.participants.filter((p) => p.puuid)).toHaveLength(10)
  expect(m?.participants.map((p) => p.slot)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  expect(m?.participants.slice(0, 5).every((p) => p.team === 'BLUE')).toBe(true)
  expect(new Set(m?.participants.map((p) => p.placement)).size).toBe(10)
  const me = m?.participants.find((p) => p.puuid === 'puuid-subject')
  expect(me).toMatchObject({ championId: 'C3', role: 'MIDDLE', win: true })
})

test('account fields follow the priority rules', () => {
  const w = mergeProfile({ platform: 'KR', candidates: [uggCandidate(), opggCandidate()], stored: [], champion, now })
  expect(w.account).toMatchObject({
    puuid: 'puuid-subject',
    riotIdKey: 'hide on bush#kr1',
    level: 946,
    profileIconId: 6,
    sources: ['opgg', 'ugg'],
  })
  expect(w.account.rank).toMatchObject({ tier: 'DIAMOND', lp: 75 })
  expect(w.account.lastSeasonRank).toEqual({ tier: 'MASTER', division: null, lp: 285 })
  // u.gg's role-split pool (with totals) wins over op.gg's.
  expect(w.account.championPool.find((c) => c.championId === 'C777')).toMatchObject({
    role: 'MIDDLE',
    queue: 'RANKED_SOLO',
    stats: { kills: 300 },
  })
})

test('rank: the snapshot with more games wins', () => {
  const stale = opggCandidate()
  if (stale.rank) stale.rank = { ...stale.rank, tier: 'EMERALD', wins: 10, losses: 10 }
  const w = mergeProfile({ platform: 'KR', candidates: [stale, uggCandidate()], stored: [], champion, now })
  expect(w.account.rank?.tier).toBe('DIAMOND')
})

test('op.gg only: opgg: ids; a later Riot id replaces the stored opgg: row', () => {
  const op = mergeProfile({ platform: 'KR', candidates: [opggCandidate()], stored: [], champion, now })
  const first = op.matches[0]?.row
  expect(first?.id).toMatch(/^opgg:/)
  // op.gg has no role split for its pool: roles come from the player's matches.
  expect(op.account.championPool.every((c) => c.role)).toBe(true)

  const stored = op.matches.map((m) => ({ id: m.row.id, startedAt: (m.row.startedAt as Date).toISOString() }))
  const both = mergeProfile({ platform: 'KR', candidates: [opggCandidate(), uggCandidate()], stored, champion, now })
  expect(both.matches[0]?.row.id).toBe('KR_8421752997')
  expect(both.matches[0]?.replaces).toEqual([first?.id])
})

test('fails loud without a puuid', () => {
  expect(() => mergeProfile({ platform: 'KR', candidates: [uggCandidate()], stored: [], champion, now })).toThrow(
    /puuid/,
  )
  expect(SUBJECT.gameName).toBe('Hide on bush')
})

test('placements: a permutation of 1–10, best stat line first', () => {
  const p = (team: 'BLUE' | 'RED', win: boolean, kills: number, deaths: number, damage: number) => ({
    team,
    win,
    kills,
    deaths,
    assists: 2,
    damage,
    visionScore: 10,
  })
  const ps = [
    p('BLUE', true, 12, 1, 30000),
    ...Array.from({ length: 4 }, () => p('BLUE', true, 2, 4, 8000)),
    ...Array.from({ length: 4 }, () => p('RED', false, 2, 5, 8000)),
    p('RED', false, 0, 10, 2000),
  ]
  const r = placements(ps)
  expect([...r].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  expect(r[0]).toBe(1)
  expect(r[9]).toBe(10)
})

const merge = (candidates: ReturnType<typeof opggCandidate>[], stored: { id: string; startedAt: string }[] = []) =>
  mergeProfile({ platform: 'KR', candidates, stored, champion, now })

test('Blitz / deeplol / xdx puuids are never used: no op.gg and no Riot key = no puuid', () => {
  expect(() => merge([blitzCandidate(), deeplolCandidate(), xdxCandidate()])).toThrow(/puuid/)
  const w = merge([opggCandidate(), blitzCandidate(), deeplolCandidate(), xdxCandidate()])
  expect(w.account.puuid).toBe('puuid-subject')
  expect(w.account.sources).toEqual(['opgg', 'blitz', 'deeplol', 'xdx'])
  const stored = w.matches.flatMap((m) => m.participants.map((p) => p.puuid))
  expect(stored.some((p) => /blitz|deeplol|dl-|xdx/.test(p ?? ''))).toBe(false)
  expect(stored.filter((p) => p).every((p) => /^puuid-(subject|\d+)$/.test(p ?? ''))).toBe(true)
})

test("deeplol detail joins op.gg's copy of the same games: one match each, op.gg rows win, deeplol names the Riot id", () => {
  const w = merge([deeplolCandidate(), opggCandidate()])
  expect(w.matches.map((m) => m.row.id)).toEqual(['KR_8421752997', 'KR_8421721409', 'KR_8421541861'])
  expect(w.matches[0]?.participants.filter((p) => p.puuid)).toHaveLength(10)
  // The base is op.gg's (real vision scores), not deeplol's zeros.
  expect(w.matches[0]?.participants.some((p) => p.visionScore > 0)).toBe(true)
})

test('deeplol is the base only when it is the one source with detail; its players carry no puuid', () => {
  const w = merge([opggCandidate(), deeplolCandidate()].map((c) => (c.source === 'opgg' ? { ...c, matches: [] } : c)))
  expect(w.matches).toHaveLength(3)
  expect(w.matches[0]?.participants.filter((p) => p.puuid)).toEqual([
    expect.objectContaining({ puuid: 'puuid-subject' }),
  ])
})

test('ids without detail (xdx) never add a match; their start times give an op.gg-only game its Riot id', () => {
  const op = merge([opggCandidate()])
  expect(op.matches.every((m) => m.row.id.startsWith('opgg:'))).toBe(true)
  // xdx lists 7 games; op.gg detailed 3: still 3 matches, now under their Riot ids.
  const w = merge([opggCandidate(), xdxCandidate()])
  expect(w.matches.map((m) => m.row.id)).toEqual(['KR_8421752997', 'KR_8421721409', 'KR_8421541861'])
  // xdx alone has no detail: no matches.
  expect(() => merge([xdxCandidate()])).toThrow(/puuid/)
})

test('rank: the snapshot with more games wins among op.gg / u.gg / Blitz / deeplol; ties go to op.gg', () => {
  const stale = xdxCandidate()
  if (stale.rank) stale.rank = { ...stale.rank, tier: 'EMERALD', lp: 10, wins: 400, losses: 371 }
  expect(merge([opggCandidate(), stale]).account.rank?.tier).toBe('DIAMOND')
  const tied = xdxCandidate()
  if (tied.rank) tied.rank = { ...tied.rank, lp: 99 }
  expect(merge([tied, opggCandidate()]).account.rank?.lp).toBe(75)
})

test('rank: xdx counts only when no other source has an opinion (it can be a split old)', () => {
  // Current rank after a reset has few games; xdx's old split snapshot has many.
  const reset = opggCandidate()
  if (reset.rank) reset.rank = { ...reset.rank, tier: 'EMERALD', division: 'IV', lp: 5, wins: 3, losses: 2 }
  expect(merge([reset, xdxCandidate()]).account.rank?.tier).toBe('EMERALD')
  // Unranked now (null) still beats xdx's stale rank.
  expect(merge([{ ...opggCandidate(), rank: null }, xdxCandidate()]).account.rank).toBeNull()
  // xdx alone (plus a source with no rank opinion): used.
  expect(merge([{ ...opggCandidate(), rank: undefined }, xdxCandidate()]).account.rank?.tier).toBe('DIAMOND')
})

test("champion pool: per queue, the first role-split source wins (Blitz, then u.gg); op.gg's roleless pool is the fallback", () => {
  const blitzPool = merge([opggCandidate(), uggCandidate(), blitzCandidate()]).account.championPool
  // Blitz beats u.gg (it gives game time, so CS/min); its Ranked 5s row comes along.
  expect(blitzPool.find((c) => c.championId === 'C777')).toMatchObject({ role: 'MIDDLE', games: 63 })
  expect(blitzPool.find((c) => c.championId === 'C777')?.stats?.seconds).toBeGreaterThan(0)
  expect(blitzPool.find((c) => c.queue === 'RANKED_5S')).toMatchObject({ championId: 'C131', games: 1 })
  // Per queue: Blitz has no Flex rows here, so u.gg's Flex rows (no stats) win that queue; op.gg's rows are Solo only.
  const ugg = uggCandidate()
  ugg.championPool = [
    ...(ugg.championPool ?? []),
    { championKey: 103, role: 'MIDDLE', queue: 'RANKED_FLEX', games: 4, wins: 3, stats: null },
  ]
  const mixed = merge([opggCandidate(), ugg, blitzCandidate()]).account.championPool
  expect(mixed.filter((c) => c.queue === 'RANKED_FLEX')).toEqual([
    {
      championId: 'C103',
      championName: 'Champ 103',
      role: 'MIDDLE',
      queue: 'RANKED_FLEX',
      games: 4,
      wins: 3,
      stats: null,
    },
  ])
  expect(mixed.filter((c) => c.queue === 'RANKED_SOLO')).toEqual(blitzPool.filter((c) => c.queue === 'RANKED_SOLO'))
  // op.gg alone: Solo/Duo rows, no stats.
  expect(
    merge([opggCandidate()]).account.championPool.every((c) => c.queue === 'RANKED_SOLO' && c.stats === null),
  ).toBe(true)
  // deeplol and xdx supply no pool: op.gg's (roles taken from the stored matches).
  const op = merge([opggCandidate(), deeplolCandidate(), xdxCandidate()]).account.championPool
  expect(op.every((c) => c.role)).toBe(true)
  expect(op).toEqual(merge([opggCandidate()]).account.championPool)
})

test('non-SR queues (ARAM, URF) keep role null for all 10 participants and never pollute op.gg pool role inference', () => {
  const op = opggCandidate()
  const srMatch = op.matches[0]
  if (!srMatch) throw new Error('expected op.gg fixture match')
  const aramMatch = {
    ...srMatch,
    sourceMatchId: 'aram-1',
    queueId: 450,
    startedAt: '2026-10-17T12:00:00.000Z',
    participants: srMatch.participants.map((p) => ({ ...p, role: 'MIDDLE' as const, visionScore: 0 })),
  }
  const urfMatch = {
    ...srMatch,
    sourceMatchId: 'urf-1',
    queueId: 1900,
    startedAt: '2026-10-17T11:00:00.000Z',
    participants: srMatch.participants.map((p) => ({ ...p, role: null })),
  }
  const mixed = merge([{ ...op, matches: [aramMatch, urfMatch, srMatch] }])
  const aram = mixed.matches.find((m) => m.row.queue === 'ARAM')
  const urf = mixed.matches.find((m) => m.row.queue === 'URF')
  const sr = mixed.matches.find((m) => m.row.queue === 'RANKED_SOLO')
  expect(aram?.row.firstDragon).toBeNull()
  expect(aram?.participants.every((p) => p.role === null)).toBe(true)
  expect(aram?.participants.slice(0, 5).every((p) => p.team === 'BLUE')).toBe(true)
  expect(new Set(aram?.participants.map((p) => p.placement)).size).toBe(10)
  expect(urf?.participants.every((p) => p.role === null)).toBe(true)
  expect(sr?.participants.every((p) => p.role !== null)).toBe(true)
  // op.gg pool fallback infers SR role cleanly from srMatch, ignoring ARAM/URF null roles.
  expect(mixed.account.championPool.every((c) => c.role === 'MIDDLE')).toBe(true)

  // ARAM-only player with op.gg roleless pool: no fake role inferred, pool stays empty instead of invalid null role.
  const aramOnly = merge([{ ...op, matches: [aramMatch] }])
  expect(aramOnly.account.championPool).toEqual([])
})

test('flex rank: per queue, the snapshot with more games wins; sources report unranked Flex as null', () => {
  // Fixture account has no Flex rank: op.gg FLEXRANKED slot is empty, u.gg/Blitz have none.
  expect(opggCandidate().flexRank).toBeNull()
  expect(uggCandidate().flexRank).toBeNull()
  expect(uggCandidate().lastSeasonFlexRank).toBeNull()
  expect(blitzCandidate().flexRank).toBeNull()
  const flex = (tier: 'GOLD' | 'PLATINUM', games: number) => ({
    queue: 'RANKED_FLEX_SR' as const,
    tier,
    division: 'I' as const,
    lp: 10,
    wins: games,
    losses: games,
  })
  const op = { ...opggCandidate(), flexRank: flex('GOLD', 5) }
  const ug = { ...uggCandidate(), flexRank: flex('PLATINUM', 20) }
  const w = merge([op, ug])
  expect(w.account.flexRank?.tier).toBe('PLATINUM')
  // Solo/Duo is untouched by the Flex pick.
  expect(w.account.rank?.queue).toBe('RANKED_SOLO_5x5')
  expect(merge([opggCandidate()]).account.flexRank).toBeNull()
})

test('spells/runes come from any copy of the game when the base has none; null when no source had them', () => {
  const bare = opggCandidate()
  bare.matches = bare.matches.map((m) => ({
    ...m,
    participants: m.participants.map(({ spells: _, keystone: __, subStyle: ___, ...p }) => p),
  }))
  const w = mergeProfile({
    platform: 'KR',
    candidates: [bare, { ...opggCandidate(), source: 'riot' }],
    stored: [],
    champion,
    now,
  })
  const me = w.matches[0]?.participants.find((p) => p.puuid === 'puuid-subject')
  expect(me).toMatchObject({ spells: [12, 4], keystone: 8230, subStyle: 8400 })
  const alone = mergeProfile({ platform: 'KR', candidates: [bare], stored: [], champion, now })
  expect(alone.matches[0]?.participants[0]).toMatchObject({ spells: null, keystone: null, subStyle: null })
})
