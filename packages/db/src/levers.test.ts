import { describe, expect, test } from 'vitest'
import { type LeverGame, winLevers } from './levers.ts'

let n = 0
function game(o: Partial<LeverGame> = {}): LeverGame {
  return {
    id: `M${n++}`,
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
    playedAt: '2026-12-09T10:00:00.000Z',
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
const byId = (ls: ReturnType<typeof winLevers>) => Object.fromEntries(ls.map((l) => [l.id, l]))

describe('winLevers', () => {
  test('no games (or only remakes) → no levers', () => {
    expect(winLevers([])).toEqual([])
    expect(winLevers([game({ result: 'REMAKE' })])).toEqual([])
  })

  test('counts each lever’s games and wins, skips remakes, sorts by games', () => {
    const gs = [
      // 4 low-death blue wins on Ahri with first dragon vs Zed
      ...Array.from({ length: 4 }, () => game()),
      // 3 losses: red side, many deaths, no first dragon, Syndra, game 4 in a session, 35 min, vs Yasuo
      ...Array.from({ length: 3 }, () =>
        game({
          result: 'LOSS',
          deaths: 8,
          side: 'RED',
          teamFirstDragon: false,
          championId: 'Syndra',
          championName: 'Syndra',
          sessionGame: 4,
          durationSec: 2100,
          laneOpponentId: 'Yasuo',
          laneOpponentName: 'Yasuo',
        }),
      ),
      game({ result: 'REMAKE', deaths: 0 }),
    ]
    const ls = winLevers(gs)
    const l = byId(ls)
    expect(l['deaths-le-4']).toMatchObject({ games: 4, wins: 4, note: 'You win when you stay alive' })
    expect(l['first-dragon']).toMatchObject({ games: 4, wins: 4 })
    expect(l['blue-side']).toMatchObject({ games: 4, wins: 4 })
    expect(l['on-Ahri']).toMatchObject({ label: 'On Ahri', games: 4, wins: 4 })
    expect(l['session-4-plus']).toMatchObject({ games: 3, wins: 0, note: 'Late in a session you slip' })
    expect(l['long-games']).toMatchObject({ games: 3, wins: 0 })
    expect(l['vs-Yasuo']).toMatchObject({ label: 'vs Yasuo', display: 'record', games: 3, wins: 0 })
    expect(l['vs-Yasuo']?.matchIds).toHaveLength(3)
    // Every game is MIDDLE → "off-role" is empty and dropped.
    expect(l['off-role']).toBeUndefined()
    expect(ls.map((x) => x.games)).toEqual([...ls.map((x) => x.games)].sort((a, b) => b - a))
  })

  test('drops levers that cover every game; unknown first dragon / opponent never count', () => {
    const gs = Array.from({ length: 5 }, (_, i) =>
      game({ result: i % 2 ? 'LOSS' : 'WIN', teamFirstDragon: null, laneOpponentId: null, laneOpponentName: '?' }),
    )
    const l = byId(winLevers(gs))
    expect(l['first-dragon']).toBeUndefined()
    expect(l['on-Ahri']).toBeUndefined() // all games on Ahri
    expect(Object.keys(l).some((k) => k.startsWith('vs-'))).toBe(false)
  })

  test('matchup lever needs 3 games against one champion and picks the worst record', () => {
    const vs = (id: string, result: 'WIN' | 'LOSS') => game({ laneOpponentId: id, laneOpponentName: id, result })
    const gs = [
      ...['WIN', 'WIN', 'LOSS'].map((r) => vs('Zed', r as 'WIN')),
      ...['LOSS', 'LOSS', 'WIN'].map((r) => vs('Yone', r as 'WIN')),
      vs('Vex', 'LOSS'),
      vs('Vex', 'LOSS'),
    ]
    const l = byId(winLevers(gs))
    expect(l['vs-Yone']).toMatchObject({ games: 3, wins: 1 })
    expect(l['vs-Vex']).toBeUndefined()
    expect(l['vs-Zed']).toBeUndefined()
  })

  test('low sample: levers under 10 games still come back (the UI tags them)', () => {
    const l = byId(winLevers([game(), game({ result: 'LOSS', deaths: 9 })]))
    expect(l['deaths-le-4']).toMatchObject({ games: 1, wins: 1 })
  })

  test('off-role is games outside the most-played role', () => {
    const gs = [game(), game(), game({ role: 'JUNGLE', result: 'LOSS' })]
    expect(byId(winLevers(gs))['off-role']).toMatchObject({
      games: 1,
      wins: 0,
      note: 'Your main role is where you win',
    })
  })

  test('non-SR queues (ARAM, URF, Brawl) never pollute win levers', () => {
    expect(
      winLevers([
        game({ queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '', teamFirstDragon: null }),
        game({ queue: 'URF', role: null, laneOpponentId: null, laneOpponentName: '', result: 'LOSS', deaths: 12 }),
      ]),
    ).toEqual([])
    const srOnly = [
      game({ deaths: 2, result: 'WIN' }),
      game({ deaths: 2, result: 'WIN' }),
      game({ deaths: 9, result: 'LOSS', role: 'TOP' }),
    ]
    const withNonSr = [
      ...srOnly,
      game({ queue: 'ARAM', role: null, laneOpponentId: null, deaths: 1, result: 'LOSS', side: 'RED' }),
      game({ queue: 'URF', role: null, laneOpponentId: null, deaths: 15, result: 'WIN', side: 'BLUE' }),
      game({ queue: 'BRAWL', role: null, laneOpponentId: null, deaths: 8, result: 'LOSS' }),
    ]
    expect(winLevers(withNonSr)).toEqual(winLevers(srOnly))
  })
})
