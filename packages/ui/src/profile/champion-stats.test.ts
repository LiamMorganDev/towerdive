import type { ChampionPoolEntry, ChampionSeasonStats, RankedQueue, Role } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { championRows, gamesByQueue, poolByChampionRole, sortRows, totals } from './champion-stats.ts'

const stats = (games: number, seconds: number | null = games * 1800): ChampionSeasonStats => ({
  kills: 6 * games,
  deaths: 3 * games,
  assists: 6 * games,
  cs: 200 * games,
  damage: 20000 * games,
  gold: 12000 * games,
  doubleKills: 1,
  tripleKills: 0,
  quadraKills: 0,
  pentaKills: games > 10 ? 1 : 0,
  seconds,
})
const e = (
  id: string,
  role: Role,
  queue: RankedQueue,
  games: number,
  wins: number,
  s: ChampionSeasonStats | null = stats(games),
): ChampionPoolEntry => ({ championId: id, championName: id, role, queue, games, wins, stats: s })

const POOL = [
  e('Ahri', 'MIDDLE', 'RANKED_SOLO', 20, 12),
  e('Ahri', 'MIDDLE', 'RANKED_FLEX', 4, 1),
  e('Ahri', 'UTILITY', 'RANKED_SOLO', 2, 2),
  e('Lux', 'UTILITY', 'RANKED_SOLO', 8, 4, null),
  e('Zed', 'MIDDLE', 'RANKED_5S', 3, 3, stats(3, null)),
]

test('sums across queues and roles per champion; role = most played', () => {
  const ahri = championRows(POOL, 'ALL', 'ALL').find((r) => r.championId === 'Ahri')
  expect(ahri).toMatchObject({ role: 'MIDDLE', games: 26, wins: 15, pentaKills: 1, doubleKills: 3 })
  expect(ahri?.avgCs).toBe(200)
  expect(ahri?.csm).toBeCloseTo(200 / 30)
  expect(ahri?.kda).toBe(4)
  // Filters: one queue, one role.
  expect(championRows(POOL, 'RANKED_FLEX', 'ALL').map((r) => [r.championId, r.games])).toEqual([['Ahri', 4]])
  expect(championRows(POOL, 'ALL', 'UTILITY').map((r) => [r.championId, r.games])).toEqual([
    ['Ahri', 2],
    ['Lux', 8],
  ])
})

test('missing stats stay null ("—"); no game time = no CS/min', () => {
  const rows = championRows(POOL, 'ALL', 'ALL')
  const lux = rows.find((r) => r.championId === 'Lux')
  expect([lux?.kda, lux?.avgCs, lux?.csm, lux?.avgDamage, lux?.avgGold]).toEqual([null, null, null, null, null])
  const zed = rows.find((r) => r.championId === 'Zed')
  expect(zed?.avgCs).toBe(200)
  expect(zed?.csm).toBeNull()
})

test('sort: nulls last in both directions; same values tie on games', () => {
  const rows = championRows(POOL, 'ALL', 'ALL')
  expect(sortRows(rows, 'games', 'desc').map((r) => r.championId)).toEqual(['Ahri', 'Lux', 'Zed'])
  expect(sortRows(rows, 'games', 'asc').map((r) => r.championId)).toEqual(['Zed', 'Lux', 'Ahri'])
  expect(sortRows(rows, 'csm', 'desc').map((r) => r.championId)).toEqual(['Ahri', 'Lux', 'Zed'])
  expect(sortRows(rows, 'csm', 'asc').map((r) => r.championId)).toEqual(['Ahri', 'Lux', 'Zed'])
  expect(sortRows(rows, 'kda', 'asc').at(-1)?.championId).toBe('Lux')
  expect(sortRows(rows, 'wr', 'desc')[0]?.championId).toBe('Zed')
})

test('totals, side panel per champion + role, games per queue', () => {
  const t = totals(championRows(POOL, 'ALL', 'ALL'))
  expect(t.games).toBe(37)
  expect(t.wr).toBeCloseTo(22 / 37)
  // KDA over the games with stats only (Lux has none).
  expect(t.kda).toBe(4)
  expect(totals([]).kda).toBeNull()
  expect(poolByChampionRole(POOL).map((r) => [r.championId, r.role, r.games])).toEqual([
    ['Ahri', 'MIDDLE', 24],
    ['Lux', 'UTILITY', 8],
    ['Zed', 'MIDDLE', 3],
    ['Ahri', 'UTILITY', 2],
  ])
  expect(gamesByQueue(POOL)).toEqual({ RANKED_SOLO: 30, RANKED_FLEX: 4, RANKED_5S: 3 })
})
