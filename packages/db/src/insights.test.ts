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
const vs = (id: string, results: ('WIN' | 'LOSS')[]) =>
  results.map((result) => game({ laneOpponentId: id, laneOpponentName: id, result }))

const zeroLine = { games: 0, deaths: 0, kda: 0, csPerMin: 0, minutes: 0, firstDragon: { known: 0, taken: 0 } }

describe('insights', () => {
  test('no games (or only remakes) → empty sections', () => {
    const empty = {
      games: 0,
      summary: {
        totalDurationSec: 0,
        avgKills: 0,
        avgDeaths: 0,
        avgAssists: 0,
        kda: 0,
        kp: 0,
        dmgShare: null,
        dpm: 0,
        csPerMin: 0,
        gpm: 0,
        vspm: 0,
      },
      recent20: null,
      pool: { championsPlayed: 0, mainFocusPct: 0, top3FocusPct: 0, top5FocusPct: 0, topChampions: [], classes: [] },
      sides: { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } },
      matchups: { best: [], worst: [] },
      form: { recent: [], streak: null, longestWin: 0, longestLoss: 0, bySessionGame: [] },
      winConditions: { wins: zeroLine, losses: zeroLine },
      playstyle: { role: null, traits: [], axes: [] },
      roles: [],
      patches: [],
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

  test('win conditions average wins vs losses, with first dragon known/taken', () => {
    const s = insights([
      game({ kills: 10, assists: 5, deaths: 1, cs: 300, durationSec: 1200, teamFirstDragon: true }),
      game({ kills: 6, assists: 4, deaths: 3, cs: 100, durationSec: 1800, teamFirstDragon: null }),
      game({ result: 'LOSS', kills: 1, assists: 2, deaths: 7, cs: 150, durationSec: 1800, teamFirstDragon: false }),
      game({ result: 'LOSS', kills: 2, assists: 1, deaths: 5, cs: 90, durationSec: 1200, teamFirstDragon: true }),
      game({ result: 'REMAKE', deaths: 99 }),
    ]).winConditions
    expect(s.wins).toEqual({
      games: 2,
      deaths: 2,
      kda: 25 / 4,
      csPerMin: 400 / 50,
      minutes: 25,
      firstDragon: { known: 1, taken: 1 },
    })
    expect(s.losses).toEqual({
      games: 2,
      deaths: 6,
      kda: 6 / 12,
      csPerMin: 240 / 50,
      minutes: 25,
      firstDragon: { known: 2, taken: 1 },
    })
  })

  test('KDA with zero deaths divides by 1; no losses → zeros, never NaN', () => {
    const s = insights([game({ kills: 4, assists: 6, deaths: 0 })])
    expect(s.winConditions.wins.kda).toBe(10)
    expect(s.winConditions.losses).toEqual(zeroLine)
  })

  test('roles in role order with champions by games, wins, name; same champ in two roles counts in each', () => {
    const s = insights([
      game({ id: 'u', role: 'UTILITY', championId: 'Lulu', championName: 'Lulu' }),
      game({ id: 't', role: 'TOP', championId: 'Ahri', championName: 'Ahri', result: 'LOSS' }),
      game({ id: 'z', role: 'MIDDLE', championId: 'Zed', championName: 'Zed' }),
      game({ id: 'a', role: 'MIDDLE', championId: 'Ahri', championName: 'Ahri', result: 'LOSS' }),
      game({ id: 'y', role: 'MIDDLE', championId: 'Yone', championName: 'Yone' }),
      game({ id: 'o1', role: 'MIDDLE', championId: 'Orianna', championName: 'Orianna' }),
      game({ id: 'o2', role: 'MIDDLE', championId: 'Orianna', championName: 'Orianna' }),
      game({ id: 'rm', role: 'MIDDLE', championId: 'Orianna', championName: 'Orianna', result: 'REMAKE' }),
    ]).roles
    expect(s.map((r) => [r.role, r.games, r.wins])).toEqual([
      ['TOP', 1, 0],
      ['MIDDLE', 5, 4],
      ['UTILITY', 1, 1],
    ])
    expect(s[1]?.champions.map((c) => [c.championName, c.games, c.wins])).toEqual([
      ['Orianna', 2, 2],
      ['Yone', 1, 1],
      ['Zed', 1, 1],
      ['Ahri', 1, 0],
    ])
    expect(s[0]?.champions).toEqual([{ championId: 'Ahri', championName: 'Ahri', games: 1, wins: 0, matchIds: ['t'] }])
    // Newest first; the remake is left out everywhere.
    expect(s[1]?.matchIds).toEqual(['z', 'a', 'y', 'o1', 'o2'])
    expect(s[1]?.champions[0]?.matchIds).toEqual(['o1', 'o2'])
  })

  test('patches newest first by number (16.10 > 16.9), KDA over the patch totals', () => {
    const s = insights([
      game({ id: 'p1', patch: '16.9', kills: 2, assists: 2, deaths: 2 }),
      game({ id: 'p2', patch: '16.10', kills: 6, assists: 0, deaths: 0, result: 'LOSS' }),
      game({ id: 'p3', patch: '16.9', kills: 4, assists: 2, deaths: 2 }),
      game({ id: 'p4', patch: '15.24', kills: 1, assists: 1, deaths: 1 }),
      game({ id: 'p5', patch: '16.10', result: 'REMAKE' }),
    ]).patches
    expect(s).toEqual([
      { patch: '16.10', games: 1, wins: 0, kda: 6, matchIds: ['p2'] },
      { patch: '16.9', games: 2, wins: 2, kda: 10 / 4, matchIds: ['p1', 'p3'] },
      { patch: '15.24', games: 1, wins: 1, kda: 2, matchIds: ['p4'] },
    ])
  })

  test('non-SR queues (ARAM, URF, rotating) are excluded from every insights section', () => {
    const sr = [
      game({ id: 'sr1', queue: 'RANKED_SOLO', result: 'WIN', role: 'MIDDLE' }),
      game({ id: 'sr2', queue: 'SWIFTPLAY', result: 'LOSS', role: 'TOP', side: 'RED' }),
    ]
    const mixed = [
      ...sr,
      game({ id: 'a1', queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '', result: 'WIN' }),
      game({ id: 'u1', queue: 'URF', role: null, laneOpponentId: null, laneOpponentName: '', result: 'LOSS' }),
      game({ id: 'm1', queue: 'ARAM_MAYHEM', role: null, laneOpponentId: null, laneOpponentName: '', result: 'WIN' }),
    ]
    expect(insights(mixed)).toEqual(insights(sr))
    expect(insights([game({ queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '' })]).games).toBe(0)
  })

  test('playstyle: six role-calibrated axes, win/loss splits, and traits only at 10+ games', () => {
    const midGames = Array.from({ length: 10 }, (_, i) =>
      game({
        role: 'MIDDLE',
        result: i < 6 ? 'WIN' : 'LOSS',
        kills: i < 6 ? 8 : 3,
        deaths: i < 6 ? 2 : 5,
        assists: 7,
        cs: 225,
        damage: 28_000,
        gold: 13_000,
        visionScore: 22,
        durationSec: 1800,
        teamKills: 24,
        teamDamage: 95_000,
        teamGold: 55_000,
      }),
    )
    const p = insights(midGames).playstyle
    expect(p.role).toBe('MIDDLE')
    expect(p.axes.map((a) => a.id)).toEqual(['combat', 'damage', 'farming', 'survival', 'vision', 'economy'])
    for (const ax of p.axes) {
      expect(ax.score).toBeGreaterThanOrEqual(0)
      expect(ax.score).toBeLessThanOrEqual(100)
      expect(ax.winRaw).not.toBe('—')
      expect(ax.lossRaw).not.toBe('—')
    }
    expect(p.traits.length).toBeGreaterThan(0)
    expect(p.traits.length).toBeLessThanOrEqual(2)

    // Under 10 games → no standout trait chips, single-side losses → "—"
    const thin = insights([game({ role: 'UTILITY', result: 'WIN', cs: 30, gold: 8500, visionScore: 60 })]).playstyle
    expect(thin.role).toBe('UTILITY')
    expect(thin.traits).toEqual([])
    expect(thin.axes.find((a) => a.id === 'farming')?.note).toContain('gold/min')
    expect(thin.axes.every((a) => a.lossRaw === '—')).toBe(true)
  })
})
