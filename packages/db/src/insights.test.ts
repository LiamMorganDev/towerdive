import { describe, expect, test } from 'vitest'
import { insights } from './insights.ts'
import type { LeverGame } from './levers.ts'

let n = 0
/** Each new game is one minute older than the last, so array order = newest first. */
function game(o: Partial<LeverGame> = {}): LeverGame {
  const i = n++
  return {
    id: `M${i}`,
    queue: 'RANKED_SOLO',
    championId: 'Ahri',
    championName: 'Ahri',
    role: 'MIDDLE',
    result: 'WIN',
    kills: 5,
    deaths: 3,
    assists: 5,
    cs: 200,
    durationSec: 1500,
    playedAt: new Date(Date.parse('2026-12-09T10:00:00.000Z') - i * 60_000).toISOString(),
    laneOpponentId: 'Zed',
    laneOpponentName: 'Zed',
    teamFirstDragon: true,
    items: [0, 0, 0, 0, 0, 0, 0],
    placement: 3,
    sessionGame: 1,
    side: 'BLUE',
    ...o,
  }
}
const vs = (id: string, results: ('WIN' | 'LOSS')[]) =>
  results.map((result) => game({ laneOpponentId: id, laneOpponentName: id, result }))

describe('insights', () => {
  test('no games (or only remakes) → empty sections', () => {
    const empty = {
      games: 0,
      sides: { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } },
      matchups: { best: [], worst: [] },
      form: { recent: [], streak: null, longestWin: 0, longestLoss: 0, bySessionGame: [] },
    }
    expect(insights([])).toEqual(empty)
    expect(insights([game({ result: 'REMAKE' })])).toEqual(empty)
  })

  test('side split counts each side, skipping remakes', () => {
    const s = insights([
      game(),
      game({ result: 'LOSS' }),
      game({ side: 'RED' }),
      game({ side: 'RED', result: 'LOSS' }),
      game({ side: 'RED', result: 'LOSS' }),
      game({ side: 'RED', result: 'REMAKE' }),
    ])
    expect(s.games).toBe(5)
    expect(s.sides).toEqual({ blue: { games: 2, wins: 1 }, red: { games: 3, wins: 1 } })
  })

  test('matchups need 3+ games, rank best/worst without overlap, and keep the match ids', () => {
    const gs = [
      ...vs('Zed', ['WIN', 'WIN', 'WIN']),
      ...vs('Yasuo', ['LOSS', 'LOSS', 'LOSS', 'WIN']),
      ...vs('Sylas', ['WIN', 'LOSS', 'WIN']),
      ...vs('Vex', ['WIN', 'WIN']), // only 2 games: left out
      game({ laneOpponentId: null }), // unknown opponent: left out
    ]
    const { best, worst } = insights(gs).matchups
    expect(best.map((m) => m.championId)).toEqual(['Zed', 'Sylas'])
    expect(worst.map((m) => m.championId)).toEqual(['Yasuo'])
    expect(worst[0]).toMatchObject({ games: 4, wins: 1, championName: 'Yasuo' })
    expect(best[0]?.matchIds).toHaveLength(3)
  })

  test('at most 3 rows each; ties go to the more-faced opponent', () => {
    const gs = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].flatMap((id, i) =>
      vs(id, i === 7 ? ['LOSS', 'LOSS', 'LOSS', 'LOSS'] : i < 4 ? ['WIN', 'WIN', 'LOSS'] : ['LOSS', 'LOSS', 'WIN']),
    )
    const { best, worst } = insights(gs).matchups
    expect(best).toHaveLength(3)
    expect(worst.map((m) => m.championId)).toEqual(['H', 'E', 'F'])
  })

  test('form: recent newest first, current streak, longest runs', () => {
    // Newest first: W W L L L W W W W L
    const results = ['WIN', 'WIN', 'LOSS', 'LOSS', 'LOSS', 'WIN', 'WIN', 'WIN', 'WIN', 'LOSS'] as const
    const gs = results.map((result) => game({ result }))
    // Input order shouldn't matter; insights sorts by playedAt.
    const f = insights([...gs].reverse()).form
    expect(f.recent).toEqual(results)
    expect(f.streak).toEqual({ result: 'WIN', length: 2 })
    expect(f.longestWin).toBe(4)
    expect(f.longestLoss).toBe(3)
  })

  test('form: a streak covering every game', () => {
    expect(insights([game({ result: 'LOSS' }), game({ result: 'LOSS' })]).form.streak).toEqual({
      result: 'LOSS',
      length: 2,
    })
  })

  test('session buckets fold game 4+ together and drop empty buckets', () => {
    const f = insights([
      game({ sessionGame: 1 }),
      game({ sessionGame: 1, result: 'LOSS' }),
      game({ sessionGame: 2 }),
      game({ sessionGame: 4, result: 'LOSS' }),
      game({ sessionGame: 6, result: 'LOSS' }),
      game({ sessionGame: 5 }),
    ]).form
    expect(f.bySessionGame).toEqual([
      { game: 1, games: 2, wins: 1 },
      { game: 2, games: 1, wins: 1 },
      { game: 4, games: 3, wins: 1 },
    ])
  })
})
