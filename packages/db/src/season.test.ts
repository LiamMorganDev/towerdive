import type { Rank } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { ladderPoints, type SnapshotRow, seasonCard } from './season.ts'

const snap = (
  at: string,
  tier: Rank['tier'],
  division: Rank['division'],
  lp: number,
  season = 16,
  wins = 10,
  losses = 10,
): SnapshotRow => ({ queue: 'RANKED_SOLO_5x5', season, takenAt: new Date(at), tier, division, lp, wins, losses })
const rank = (tier: Rank['tier'], division: Rank['division'], lp: number): Rank => ({
  queue: 'RANKED_SOLO_5x5',
  tier,
  division,
  lp,
  wins: 20,
  losses: 18,
})

test('ladderPoints: divisions are 100 apart, tiers 400, Master+ share one scale', () => {
  expect(ladderPoints(rank('IRON', 'IV', 0))).toBe(0)
  expect(ladderPoints(rank('GOLD', 'I', 50)) - ladderPoints(rank('GOLD', 'II', 50))).toBe(100)
  expect(ladderPoints(rank('PLATINUM', 'IV', 0)) - ladderPoints(rank('GOLD', 'I', 99))).toBe(1)
  expect(ladderPoints(rank('GRANDMASTER', null, 300))).toBe(ladderPoints(rank('MASTER', null, 300)))
  expect(ladderPoints(rank('MASTER', null, 0)) - ladderPoints(rank('DIAMOND', 'I', 100))).toBe(0)
})

test('no snapshots: empty card, last season kept', () => {
  const last = { tier: 'GOLD' as const, division: 'II' as const, lp: 74 }
  expect(seasonCard(null, [], last)).toEqual({
    snapshots: 0,
    start: null,
    peak: null,
    lpChange: null,
    lastSeason: last,
  })
})

test('one snapshot: start = peak, no movement yet', () => {
  const c = seasonCard(rank('GOLD', 'II', 40), [snap('2026-12-01T10:00:00Z', 'GOLD', 'II', 40)], null)
  expect(c.snapshots).toBe(1)
  expect(c.peak).toEqual(c.start)
  expect(c.start?.at).toBe('2026-12-01T10:00:00.000Z')
  expect(c.lpChange).toBeNull()
})

test('peak is the highest snapshot (earliest on ties); movement is net ladder LP since the first', () => {
  const c = seasonCard(
    rank('PLATINUM', 'IV', 12),
    [
      snap('2026-12-05T10:00:00Z', 'PLATINUM', 'III', 20),
      snap('2026-12-01T10:00:00Z', 'GOLD', 'II', 40),
      snap('2026-12-07T10:00:00Z', 'PLATINUM', 'III', 20),
      snap('2026-12-09T10:00:00Z', 'PLATINUM', 'IV', 12),
    ],
    null,
  )
  expect(c.snapshots).toBe(4)
  expect(c.start).toMatchObject({ tier: 'GOLD', division: 'II', lp: 40 })
  expect(c.peak).toMatchObject({ tier: 'PLATINUM', division: 'III', lp: 20, at: '2026-12-05T10:00:00.000Z' })
  // Gold II 40 → Plat IV 12: 60 to Gold I 0, 100 to Plat IV 0, then 12.
  expect(c.lpChange).toBe(172)
})

test('only the newest season counts', () => {
  const c = seasonCard(
    rank('SILVER', 'I', 0),
    [snap('2025-11-01T10:00:00Z', 'DIAMOND', 'I', 90, 15), snap('2026-01-20T10:00:00Z', 'SILVER', 'I', 0, 16)],
    null,
  )
  expect(c.snapshots).toBe(1)
  expect(c.peak?.tier).toBe('SILVER')
})

test('unranked now: peak from snapshots, no movement', () => {
  const c = seasonCard(
    null,
    [snap('2026-12-01T10:00:00Z', 'GOLD', 'II', 40), snap('2026-12-02T10:00:00Z', 'GOLD', 'I', 10)],
    null,
  )
  expect(c.peak).toMatchObject({ tier: 'GOLD', division: 'I' })
  expect(c.lpChange).toBeNull()
})

test('a drop is negative', () => {
  const c = seasonCard(
    rank('GOLD', 'III', 80),
    [snap('2026-12-01T10:00:00Z', 'GOLD', 'II', 40), snap('2026-12-02T10:00:00Z', 'GOLD', 'III', 80)],
    null,
  )
  expect(c.lpChange).toBe(-60)
})
