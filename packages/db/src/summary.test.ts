import { type ChampionPoolEntry, mockProfile, type RankedQueue, type Role, summaryLine } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { insights } from './insights.ts'
import type { LeverGame } from './levers.ts'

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
    spells: null,
    keystone: null,
    subStyle: null,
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

/** `results` on one champion (id = name), newest first. */
const on = (champion: string, results: string, o: Partial<LeverGame> = {}) =>
  games(results, { championId: champion, championName: champion, ...o })
/** Five champions at 20% each: no OTP / two-trick. */
const spread = (o: Partial<LeverGame> = {}) =>
  ['Udyr', 'Viego', 'Lillia', 'Nidalee', 'Elise'].flatMap((c, i) => on(c, i % 2 ? 'LW' : 'WL', o))

describe('summaryLine', () => {
  test('no games → null', () => {
    expect(line([])).toBeNull()
    expect(line([game({ result: 'REMAKE' })], [pool('Udyr', 'JUNGLE', 40, 30)])).toBeNull()
  })

  test('role identity: or nothing ≥ 90%, main 60–89%, mostly 40–59%, else flex or fluid', () => {
    const role = (gs: LeverGame[]) => line(gs)?.parts[0]
    expect(role(spread())).toMatchObject({ style: 'only', text: 'Jungle or nothing' })
    expect(role([...spread(), ...on('Ahri', 'WW', { role: 'MIDDLE' })])).toMatchObject({ style: 'main' })
    expect(role([...spread(), ...on('Ahri', 'WLWLWLWLWL', { role: 'MIDDLE' })])).toMatchObject({
      text: 'Mostly Jungle',
    })
    // 4 Jungle / 4 Mid tie → Role Order breaks it; 2 Support + 1 Top stay under the fluid bar.
    const mid = (r: string) => on('Ahri', r, { role: 'MIDDLE' })
    expect(
      role([
        ...on('Udyr', 'WLWL'),
        ...mid('WLWL'),
        ...on('Lulu', 'WL', { role: 'UTILITY' }),
        ...on('Ornn', 'L', { role: 'TOP' }),
      ]),
    ).toMatchObject({ style: 'flex', roles: ['JUNGLE', 'MIDDLE'], text: 'Flex: Jungle & Mid' })
    // 30/30/20/20 → four roles at 15%+.
    expect(
      role([
        ...on('Udyr', 'WLW'),
        ...mid('WLW'),
        ...on('Lulu', 'WL', { role: 'UTILITY' }),
        ...on('Ornn', 'LW', { role: 'TOP' }),
      ]),
    ).toMatchObject({ style: 'fluid', text: 'Role fluid' })
  })

  test('under 10 games: thin role, no stored-games champion clause', () => {
    const s = line([...games('WLWLWL'), ...games('W', { role: 'MIDDLE' })])
    expect(s?.text).toBe('Jungle in 6 of 7 recent games')
    expect(s?.parts[0]).toMatchObject({ style: 'thin', games: 6, of: 7 })
  })

  test('streaks: win reads on from the role, loss neutrally, under 3 left out', () => {
    expect(line([...on('Udyr', 'WWWWW'), ...on('Viego', 'LWLWL')])?.text).toBe(
      'Jungle or nothing on a 5-win streak, Udyr OTP',
    )
    expect(line(spread({ result: 'LOSS' }))?.parts[1]).toMatchObject({ kind: 'streak', text: '10 losses in a row' })
    expect(line(spread())?.parts.map((p) => p.kind)).toEqual(['role'])
  })

  test('OTP: one champion in half the stored games', () => {
    const s = line([
      ...on('Irelia', 'WWLWW', { role: 'TOP' }),
      ...on('Riven', 'LWL', { role: 'TOP' }),
      ...on('Ahri', 'WL', { role: 'MIDDLE' }),
    ])
    expect(s?.text).toBe('Top main, Irelia OTP')
    expect(s?.parts[1]).toMatchObject({ kind: 'champion', style: 'otp', championId: 'Irelia', games: 5, wins: 4 })
  })

  test('two-trick: top two 60%+, the second 25%+', () => {
    const s = line([...on('Udyr', 'WLWL'), ...on('Viego', 'LWL'), ...on('Lillia', 'WL'), ...on('Nidalee', 'L')])
    expect(s?.parts[1]).toMatchObject({ style: 'duo', championId: 'Udyr', partner: { championId: 'Viego' } })
    expect(s?.text).toBe('Jungle or nothing, Udyr & Viego two-trick')
  })

  test('picked up this patch: 5+ games, 25%+ of the newest patch, none before it', () => {
    const old = spread({ patch: '16.23' })
    const s = line([...on('Kayn', 'WLWLW'), ...on('Udyr', 'LW'), ...old, ...on('Udyr', 'LW', { patch: '16.23' })])
    expect(s?.parts.at(-1)).toMatchObject({ style: 'new', championId: 'Kayn', games: 5 })
    expect(s?.text).toBe('Jungle or nothing, picked up Kayn this patch')
    // Kayn played before the newest patch → not new.
    expect(
      line([...on('Kayn', 'WLWLW'), ...old, ...on('Kayn', 'L', { patch: '16.23' })])?.parts.at(-1),
    ).not.toMatchObject({ style: 'new' })
  })

  test('best on: season pool first, skips champions that are a small slice of the pool', () => {
    // Trundle 9-1 is only 8% of 130 season games → Irelia (55%) over Riven (50%).
    const s = line(spread(), [
      pool('Trundle', 'JUNGLE', 10, 9),
      pool('Irelia', 'TOP', 80, 44),
      pool('Riven', 'TOP', 40, 20),
    ])
    expect(s?.text).toBe('Jungle or nothing, best on Irelia')
    expect(s?.parts[1]).toMatchObject({ style: 'best', source: 'season', games: 80, wins: 44 })
    // One champion across roles and queues counts once: Lux 6+6 = 12 games clears the bar.
    expect(
      line(spread(), [
        pool('Lux', 'MIDDLE', 6, 2),
        pool('Lux', 'UTILITY', 6, 2, 'RANKED_FLEX'),
        pool('Zed', 'MIDDLE', 9, 9),
      ])?.text,
    ).toBe('Jungle or nothing, best on Lux')
    // Ties on win rate go to the more-played champion.
    expect(line(spread(), [pool('Ahri', 'MIDDLE', 10, 5), pool('Zed', 'MIDDLE', 20, 10)])?.parts[1]).toMatchObject({
      championId: 'Zed',
    })
  })

  test('best on falls back to stored games (10+ games, 15%+ of them)', () => {
    const gs = [
      ...on('Udyr', 'WLWLWLWLWL'),
      ...on('Viego', 'WWWWWWWWWW'),
      ...on('Lillia', 'WLWLWLWLWL'),
      ...on('Kayn', 'LLLLLLLLLL'),
    ]
    const s = line(gs, [pool('Udyr', 'JUNGLE', 5, 5)])
    expect(s?.parts.at(-1)).toMatchObject({ style: 'best', championId: 'Viego', source: 'recent' })
  })

  test('wide pool when nothing else fits: 12+ champions', () => {
    const gs = [...'ABCDEFGHIJKL'].flatMap((c) => on(`Champ${c}`, 'W'))
    expect(line(gs.map((g, i) => ({ ...g, result: i % 2 ? 'LOSS' : 'WIN' })))?.parts.at(-1)).toMatchObject({
      kind: 'pool',
      champions: 12,
      text: '12-champion pool',
    })
  })
})

test.each(['ready', 'thin', 'empty', 'long'] as const)('mockProfile %s keeps the same summary rules', (variant) => {
  const p = mockProfile(variant)
  expect(p.summary).toEqual(summaryLine(p.insights, p.championPool))
})
