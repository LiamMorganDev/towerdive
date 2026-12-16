import { type LpGame, type LpPoint, mockProfile } from '@towerdive/shared'
import { expect, test } from 'vitest'
import {
  byChampion,
  crossing,
  divisionChanges,
  form,
  inRange,
  ladder,
  perWinLoss,
  rangeStats,
  rankAt,
  rankShort,
} from './ranked-model.ts'

const g = (id: string, champ: string, result: 'WIN' | 'LOSS', playedAt: string): LpGame => ({
  matchId: id,
  championId: champ,
  championName: champ,
  role: 'MIDDLE',
  result,
  kills: 1,
  deaths: 1,
  assists: 1,
  cs: 100,
  damage: 1000,
  items: [0, 0, 0, 0, 0, 0, 0],
  durationSec: 1500,
  playedAt,
})
const pt = (at: string, lp: number, kind: LpPoint['kind'], delta: number | null, games: LpGame[]): LpPoint => ({
  at,
  ...rankAt(1200 + lp),
  kind,
  delta,
  games,
})

const LINE: LpPoint[] = [
  pt('2026-12-01T10:00:00Z', 80, 'start', null, []),
  pt('2026-12-01T20:00:00Z', 101, 'game', 21, [g('a', 'Ahri', 'WIN', '2026-12-01T19:30:00Z')]),
  pt('2026-12-02T20:00:00Z', 83, 'game', -18, [g('b', 'Yasuo', 'LOSS', '2026-12-02T19:30:00Z')]),
  pt('2026-12-03T20:00:00Z', 121, 'multi', 38, [
    g('c', 'Ahri', 'WIN', '2026-12-03T18:00:00Z'),
    g('d', 'Ahri', 'WIN', '2026-12-03T19:00:00Z'),
  ]),
  pt('2026-12-04T20:00:00Z', 131, 'nogame', 10, []),
]

test('ladder and rankAt round-trip, Master+ on one scale', () => {
  expect(rankAt(ladder({ tier: 'GOLD', division: 'II', lp: 47 }))).toEqual({ tier: 'GOLD', division: 'II', lp: 47 })
  expect(rankAt(2800 + 350)).toEqual({ tier: 'MASTER', division: null, lp: 350 })
  expect(rankShort({ tier: 'GOLD', division: 'II' })).toBe('G II')
})

test('range stats: record from games, peak, net, exact-only panels', () => {
  const s = rangeStats(LINE)
  expect([s.wins, s.losses, s.net, s.peak?.lp]).toEqual([3, 1, 51, 31])
  expect(perWinLoss(LINE)).toMatchObject({ games: 2, win: { avg: 21 }, loss: { avg: -18 } })
  // Multi-point games don't count toward LP by champion.
  expect(byChampion(LINE)).toEqual({
    climbing: [{ championId: 'Ahri', championName: 'Ahri', games: 1, net: 21 }],
    dropping: [{ championId: 'Yasuo', championName: 'Yasuo', games: 1, net: -18 }],
  })
})

test('form: streak over every game, best/worst day by exact LP', () => {
  const f = form(LINE)
  expect(f.streak).toEqual({ result: 'WIN', length: 2 })
  expect(f.last10).toEqual(['WIN', 'LOSS', 'WIN', 'WIN'])
  expect([f.best?.net, f.worst?.net]).toEqual([21, -18])
})

test('division changes and promotion on a point', () => {
  expect(divisionChanges(LINE).map((c) => [c.i, c.up, c.division])).toEqual([
    [1, true, 'III'],
    [2, false, 'IV'],
    [3, true, 'III'],
  ])
  expect(crossing(LINE[1] as LpPoint)).toBe('Promoted')
  expect(crossing(LINE[4] as LpPoint)).toBe(null)
})

test('30-day range drops older points; the demo line has both queues', () => {
  expect(inRange(LINE, '30d', '2027-01-02T12:00:00Z')).toHaveLength(2)
  const p = mockProfile('ready')
  expect(p.lpHistory.solo.length).toBeGreaterThan(30)
  expect(p.lpHistory.flex.length).toBeGreaterThan(5)
})
