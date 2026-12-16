import type { Rank } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { type LpGameRow, type LpReportRow, lpHistory, reconcile } from './lp-history.ts'
import type { SnapshotRow } from './season.ts'

const snap = (at: string, tier: Rank['tier'], division: Rank['division'], lp: number, season = 16): SnapshotRow => ({
  queue: 'RANKED_SOLO_5x5',
  season,
  takenAt: new Date(at),
  tier,
  division,
  lp,
  wins: 10,
  losses: 10,
})
const game = (id: string, ended: string, result: 'WIN' | 'LOSS' = 'WIN'): LpGameRow => ({
  matchId: id,
  championId: 'Ahri',
  championName: 'Ahri',
  role: 'MIDDLE',
  result,
  kills: 5,
  deaths: 3,
  assists: 7,
  cs: 200,
  damage: 20_000,
  items: [0, 0, 0, 0, 0, 0, 0],
  durationSec: 1800,
  playedAt: new Date(Date.parse(ended) - 1_800_000).toISOString(),
  endedAt: new Date(ended),
})
const report = (
  id: string,
  lpDelta: number,
  tier: Rank['tier'],
  division: Rank['division'],
  lp: number,
  o: Partial<LpReportRow> = {},
): LpReportRow => ({
  matchId: id,
  queue: 'RANKED_SOLO_5x5',
  lpDelta,
  tier,
  division,
  lp,
  reportedAt: new Date('2026-12-10T21:00:00Z'),
  verified: false,
  ...o,
})
const NOW = new Date('2026-12-10T22:00:00Z')

// Gold II 40 → (win +21, win +20, loss −18) → Gold II 63.
const SNAPS = [snap('2026-12-10T18:00:00Z', 'GOLD', 'II', 40), snap('2026-12-10T21:30:00Z', 'GOLD', 'II', 63)]
const GAMES = [
  game('EUW1_1', '2026-12-10T19:00:00Z'),
  game('EUW1_2', '2026-12-10T19:40:00Z'),
  game('EUW1_3', '2026-12-10T20:20:00Z', 'LOSS'),
]
const REPORTS = [
  report('EUW1_1', 21, 'GOLD', 'II', 61),
  report('EUW1_2', 20, 'GOLD', 'II', 81),
  report('EUW1_3', -18, 'GOLD', 'II', 63),
]
const STORED = new Set(['EUW1_1', 'EUW1_2', 'EUW1_3'])

test('start, single game, no-game and multi points from snapshots', () => {
  const pts = lpHistory(
    [
      snap('2026-12-01T10:00:00Z', 'GOLD', 'III', 90),
      snap('2026-12-02T10:00:00Z', 'GOLD', 'II', 12),
      snap('2026-12-03T10:00:00Z', 'GOLD', 'II', 22),
      snap('2026-12-04T10:00:00Z', 'GOLD', 'II', 40),
    ],
    [game('a', '2026-12-01T20:00:00Z'), game('b', '2026-12-03T20:00:00Z'), game('c', '2026-12-03T21:00:00Z', 'LOSS')],
    new Map(),
  )
  expect(pts.map((p) => [p.kind, p.delta, p.games.length])).toEqual([
    ['start', null, 0],
    ['game', 22, 1],
    ['nogame', 10, 0],
    ['multi', 18, 2],
  ])
  // Promotion: Gold III → Gold II.
  expect(pts[1]).toMatchObject({ tier: 'GOLD', division: 'II', lp: 12 })
})

test('a multi span splits into exact games only when every game has a verified report', () => {
  const verified = new Map(REPORTS.map((r) => [r.matchId, { ...r, verified: true }]))
  const split = lpHistory(SNAPS, GAMES, verified)
  expect(split.map((p) => [p.kind, p.delta, p.lp])).toEqual([
    ['start', null, 40],
    ['game', 21, 61],
    ['game', 20, 81],
    ['game', -18, 63],
  ])
  verified.delete('EUW1_2')
  expect(lpHistory(SNAPS, GAMES, verified).map((p) => p.kind)).toEqual(['start', 'multi'])
})

test('older seasons are ignored and Master+ reads as one LP scale', () => {
  const pts = lpHistory(
    [
      snap('2026-01-01T10:00:00Z', 'GOLD', 'II', 40, 15),
      snap('2026-12-01T10:00:00Z', 'DIAMOND', 'I', 80),
      snap('2026-12-02T10:00:00Z', 'MASTER', null, 15),
    ],
    [game('m', '2026-12-01T20:00:00Z')],
    new Map(),
  )
  expect(pts.map((p) => [p.kind, p.delta])).toEqual([
    ['start', null],
    ['game', 35],
  ])
})

test('reconcile: a span whose deltas sum to the snapshot diff verifies', () => {
  expect(reconcile(SNAPS, GAMES, REPORTS, STORED, NOW)).toEqual({
    verify: ['EUW1_1', 'EUW1_2', 'EUW1_3'],
    discard: [],
  })
})

test('reconcile: a tampered delta (wrong sum) discards the whole span', () => {
  const bad = [...REPORTS.slice(0, 2), report('EUW1_3', 30, 'GOLD', 'I', 11)]
  expect(reconcile(SNAPS, GAMES, bad, STORED, NOW)).toEqual({ verify: [], discard: ['EUW1_1', 'EUW1_2', 'EUW1_3'] })
})

test('reconcile: a right sum with an inconsistent rank after is discarded', () => {
  const bad = [report('EUW1_1', 21, 'GOLD', 'I', 61), ...REPORTS.slice(1)]
  expect(reconcile(SNAPS, GAMES, bad, STORED, NOW).verify).toEqual([])
})

test('reconcile: a game the owner did not play (wrong puuid or queue) is discarded', () => {
  const other = report('EUW1_9', 21, 'GOLD', 'II', 61)
  const r = reconcile(SNAPS, GAMES, [...REPORTS, other], new Set([...STORED, 'EUW1_9']), NOW)
  expect(r.discard).toEqual(['EUW1_9'])
  expect(r.verify).toEqual(['EUW1_1', 'EUW1_2', 'EUW1_3'])
})

test('reconcile: a report over 24 h after the game is discarded, and so is its span', () => {
  const late = [{ ...(REPORTS[0] as LpReportRow), reportedAt: new Date('2026-12-12T10:00:00Z') }, ...REPORTS.slice(1)]
  expect(reconcile(SNAPS, GAMES, late, STORED, NOW)).toEqual({
    verify: [],
    discard: ['EUW1_1', 'EUW1_2', 'EUW1_3'],
  })
})

test('reconcile: pending until the match is stored and the next snapshot exists; stale unstored ones go', () => {
  const r = reconcile(SNAPS.slice(0, 1), GAMES, REPORTS, STORED, NOW)
  expect(r).toEqual({ verify: [], discard: [] })
  const unstored = reconcile(SNAPS, [], [report('EUW1_7', 20, 'GOLD', 'II', 60)], new Set(), NOW)
  expect(unstored).toEqual({ verify: [], discard: [] })
  const stale = reconcile(SNAPS, [], [report('EUW1_7', 20, 'GOLD', 'II', 60)], new Set(), new Date('2026-12-30'))
  expect(stale.discard).toEqual(['EUW1_7'])
})

test('reconcile: a span with a game nobody reported cannot verify', () => {
  expect(reconcile(SNAPS, GAMES, REPORTS.slice(0, 2), STORED, NOW)).toEqual({
    verify: [],
    discard: ['EUW1_1', 'EUW1_2'],
  })
})
