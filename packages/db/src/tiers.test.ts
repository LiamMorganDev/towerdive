import { expect, test } from 'vitest'
import { comparePatch, seasonOf, type YouRow, youChampions, youMatchups, youVs } from './tiers.ts'

let n = 0
const row = (o: Partial<YouRow> = {}): YouRow => ({
  matchId: `M${n++}`,
  championId: 'Aatrox',
  role: 'TOP',
  win: true,
  kills: 4,
  deaths: 2,
  assists: 6,
  startedAt: new Date(Date.parse('2026-12-09T12:00:00Z') - n * 3_600_000),
  opponentId: 'Darius',
  ...o,
})

const rows = [
  row(),
  row({ win: false }),
  row({ opponentId: 'Garen' }),
  row({ opponentId: null }),
  row({ role: 'JUNGLE', opponentId: 'Vi' }),
  row({ championId: 'Garen', opponentId: 'Darius', win: false }),
]

test('youChampions: record per champion × role', () => {
  expect(youChampions(rows)).toEqual([
    { championId: 'Aatrox', role: 'TOP', games: 4, wins: 3 },
    { championId: 'Aatrox', role: 'JUNGLE', games: 1, wins: 1 },
    { championId: 'Garen', role: 'TOP', games: 1, wins: 0 },
  ])
})

test('youMatchups: one champion + role vs each known lane opponent', () => {
  expect(youMatchups(rows, 'Aatrox', 'TOP')).toEqual([
    { opponentId: 'Darius', games: 2, wins: 1 },
    { opponentId: 'Garen', games: 1, wins: 1 },
  ])
})

test('youVs: the games themselves, in stored order', () => {
  const v = youVs(rows, 'Aatrox', 'Darius', 'TOP')
  expect(v).toMatchObject({ games: 2, wins: 1 })
  expect(v.matches.map((m) => m.result)).toEqual(['WIN', 'LOSS'])
  expect(v.matches[0]).toMatchObject({ kills: 4, deaths: 2, assists: 6 })
  expect(youVs(rows, 'Aatrox', 'Teemo', 'TOP')).toEqual({ games: 0, wins: 0, matches: [] })
})

test('patches compare numerically; season = patch major', () => {
  expect(['16.9', '16.24', '15.24'].sort((a, b) => comparePatch(b, a))).toEqual(['16.24', '16.9', '15.24'])
  expect(seasonOf('16.24')).toBe(16)
})
