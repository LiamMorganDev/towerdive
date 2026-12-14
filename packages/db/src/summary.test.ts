import { type ChampionPoolEntry, mockProfile, type RankedQueue, type Role } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { insights } from './insights.ts'
import type { LeverGame } from './levers.ts'
import { summaryLine } from './summary.ts'

let n = 0
/** Array order = newest first. */
function game(o: Partial<LeverGame> = {}): LeverGame {
  const i = n++
  return {
    id: `M${i}`,
    queue: 'RANKED_SOLO',
    championId: 'Udyr',
    championName: 'Udyr',
    role: 'JUNGLE',
    result: 'WIN',
    kills: 5,
    deaths: 3,
    assists: 5,
    cs: 200,
    durationSec: 1500,
    playedAt: new Date(Date.parse('2026-12-09T10:00:00.000Z') - i * 60_000).toISOString(),
    laneOpponentId: 'Zed',
    laneOpponentName: 'Zed',
    damage: 20000,
    visionScore: 25,
    teamFirstDragon: true,
    items: [0, 0, 0, 0, 0, 0, 0],
    placement: 3,
    sessionGame: 1,
    side: 'BLUE',
    patch: '16.24',
    ...o,
  }
}
/** `results` newest first, e.g. 'WWLLW'. */
const games = (results: string, o: Partial<LeverGame> = {}) =>
  [...results].map((r) => game({ result: r === 'W' ? 'WIN' : 'LOSS', ...o }))
const pool = (
  championId: string,
  role: Role,
  games: number,
  wins: number,
  queue: RankedQueue = 'RANKED_SOLO',
): ChampionPoolEntry => ({ championId, championName: championId, role, queue, games, wins, stats: null })
const line = (gs: LeverGame[], p: ChampionPoolEntry[] = []) => summaryLine(insights(gs), p)

describe('summaryLine', () => {
  test('no games → null', () => {
    expect(line([])).toBeNull()
    expect(line([game({ result: 'REMAKE' })], [pool('Udyr', 'JUNGLE', 40, 30)])).toBeNull()
  })

  test('the SPEC example: role main, win streak, best champion', () => {
    const s = line(
      [...games('WWWWWL'), ...games('LWLW', { role: 'TOP', championId: 'Ornn', championName: 'Ornn' })],
      [pool('Udyr', 'JUNGLE', 30, 18), pool('Ornn', 'TOP', 12, 6)],
    )
    expect(s?.text).toBe('Jungle main on a 5-win streak, best on Udyr')
    expect(s?.parts.map((p) => p.kind)).toEqual(['role', 'streak', 'champion'])
    expect(s?.parts[0]).toMatchObject({ style: 'main', roles: ['JUNGLE'], games: 6, of: 10 })
    expect(s?.parts[2]).toMatchObject({ championId: 'Udyr', games: 30, wins: 18, source: 'season' })
  })

  test('role share: mostly at 40–59%, flex below 40% names the top two', () => {
    const mid = (r: string) => games(r, { role: 'MIDDLE' })
    const sup = (r: string) => games(r, { role: 'UTILITY' })
    expect(line([...games('WLWLW'), ...mid('LWLWL')])?.parts[0]).toMatchObject({ style: 'mostly', roles: ['JUNGLE'] })
    expect(line([...games('WLWL'), ...mid('WLWL'), ...sup('WL'), ...games('L', { role: 'TOP' })])?.text).toBe(
      // 4 Jungle / 4 Mid tie → Role Order breaks it. Every game is Udyr, so stored games name him.
      'Flex: Jungle & Mid, best on Udyr',
    )
  })

  test('loss streak reads neutrally; streaks under 3 are left out', () => {
    expect(line(games('LLLLWWWWWWW'))?.text).toBe('Jungle main, 4 losses in a row, best on Udyr')
    expect(line(games('WWLWWWWWWWW'))?.text).toBe('Jungle main, best on Udyr')
  })

  test('under 10 games: no "main", no "best on" from stored games', () => {
    const s = line([...games('WLWLWL'), ...games('W', { role: 'MIDDLE' })])
    expect(s?.text).toBe('Jungle in 6 of 7 recent games')
    expect(s?.parts[0]).toMatchObject({ style: 'thin', games: 6, of: 7 })
  })

  test('best on: season pool first (10+ games, one champion across roles), no win-rate floor', () => {
    const gs = games('WLWLWLWLWL')
    // Lux 6+6 across two roles = 12 games at 33%: the only champion with 10+ games, so it's still "best".
    expect(
      line(gs, [pool('Lux', 'MIDDLE', 6, 2), pool('Lux', 'UTILITY', 6, 2), pool('Udyr', 'JUNGLE', 9, 9)])?.text,
    ).toBe('Jungle main, best on Lux')
    // All three ranked queues count: 6 Solo/Duo + 4 Flex games clear the 10-game bar.
    expect(
      line(gs, [pool('Udyr', 'JUNGLE', 6, 6), pool('Udyr', 'JUNGLE', 4, 4, 'RANKED_FLEX'), pool('Lux', 'MIDDLE', 9, 1)])
        ?.text,
    ).toBe('Jungle main, best on Udyr')
    // Ties on win rate go to the more-played champion.
    expect(line(gs, [pool('Ahri', 'MIDDLE', 10, 5), pool('Zed', 'MIDDLE', 20, 10)])?.parts[1]).toMatchObject({
      championId: 'Zed',
    })
  })

  test('best on falls back to stored games when no pool champion has 10+ games', () => {
    const s = line(
      [...games('WWW', { championId: 'Viego', championName: 'Viego' }), ...games('LWLWLWLWLW')],
      [pool('Udyr', 'JUNGLE', 5, 5)],
    )
    expect(s?.text).toBe('Jungle main on a 3-win streak, best on Udyr')
    expect(s?.parts[2]).toMatchObject({ championId: 'Udyr', games: 10, wins: 5, source: 'recent' })
  })
})

test.each(['ready', 'thin', 'empty', 'long'] as const)('mockProfile %s keeps the same summary rules', (variant) => {
  const p = mockProfile(variant)
  expect(p.summary).toEqual(summaryLine(p.insights, p.championPool))
})
