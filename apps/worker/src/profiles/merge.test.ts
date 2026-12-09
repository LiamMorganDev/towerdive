import { expect, test } from 'vitest'
import { champion, opggCandidate, SUBJECT, uggCandidate } from './fixtures.ts'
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
  // u.gg's role-split pool wins over op.gg's.
  expect(w.account.championPool.find((c) => c.championId === 'C777')?.role).toBe('MIDDLE')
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
