import type { LcuChampSelectDetail, MatchupRow, Role, TierRow } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { compAxes, laneVerdict, stageOf, stepOf } from './model.ts'
import { guessRoles, mainRole, offRole, roleShares } from './roles.ts'
import { pickReason, suggestBans, suggestPicks, topCounters } from './suggest.ts'

const KEY: Record<string, number> = {
  Ahri: 103,
  Syndra: 134,
  Galio: 3,
  Orianna: 61,
  LeeSin: 64,
  Darius: 122,
  Fizz: 105,
}
const champ = (id: string) => (KEY[id] ? { key: KEY[id], name: id } : undefined)

const tier = (id: string, role: Role, games: number, wins = games / 2, o: Partial<TierRow> = {}) =>
  ({
    championKey: KEY[id] ?? 1,
    championId: id,
    role,
    games,
    wins,
    tier: 'A',
    rank: 1,
    ...o,
  }) as TierRow

const mu = (champion: string, opponent: string, games: number, wins: number) =>
  ({
    championKey: KEY[champion] ?? 1,
    championId: champion,
    opponentKey: KEY[opponent] ?? 1,
    opponentId: opponent,
    games,
    wins,
  }) as MatchupRow

describe('roles', () => {
  const shares = roleShares([
    tier('Darius', 'TOP', 900),
    tier('Darius', 'JUNGLE', 100),
    tier('LeeSin', 'JUNGLE', 1000),
    tier('Syndra', 'MIDDLE', 800),
    tier('Syndra', 'BOTTOM', 200),
    tier('Galio', 'MIDDLE', 500),
    tier('Galio', 'UTILITY', 500),
  ])

  test('best fit over role shares, distinct roles', () => {
    const g = guessRoles([122, 64, 134, 3], shares, new Map())
    expect(Object.fromEntries(g)).toEqual({ 122: 'TOP', 64: 'JUNGLE', 134: 'MIDDLE', 3: 'UTILITY' })
  })

  test('ties go to Role Order; unknown champions take what is left', () => {
    expect(guessRoles([3], shares, new Map()).get(3)).toBe('MIDDLE')
    expect(guessRoles([999], shares, new Map()).get(999)).toBe('TOP')
  })

  test('a user-set role wins and the rest re-fit around it', () => {
    const g = guessRoles([134, 3], shares, new Map([[3, 'MIDDLE' as Role]]))
    expect(g.get(3)).toBe('MIDDLE')
    expect(g.get(134)).toBe('BOTTOM')
  })

  test('off-role under 20% of games, with the main role and its share', () => {
    expect(offRole(shares, 134, 'BOTTOM')).toBeNull() // 20% is on-role
    expect(offRole(shares, 122, 'JUNGLE')).toEqual({ mostly: 'TOP', share: 0.9 })
    expect(offRole(shares, 122, 'TOP')).toBeNull()
    expect(offRole(shares, 999, 'TOP')).toBeNull()
    expect(mainRole(shares, 3)).toBe('MIDDLE')
  })
})

describe('suggestPicks', () => {
  const tiers = [
    tier('Ahri', 'MIDDLE', 1000, 520, { tier: 'S' }),
    tier('Galio', 'MIDDLE', 1000, 500),
    tier('Orianna', 'MIDDLE', 1000, 505),
  ]
  const you = [
    { championId: 'Ahri', role: 'MIDDLE' as Role, games: 61, wins: 34 },
    { championId: 'Orianna', role: 'MIDDLE' as Role, games: 4, wins: 2 },
  ]

  test('no enemies: tier + pool boost, pool tagged', () => {
    const s = suggestPicks({ role: 'MIDDLE', tiers, enemies: [], you, excluded: new Set(), champ })
    expect(s.map((x) => x.id)).toEqual(['Ahri', 'Orianna', 'Galio'])
    expect(s[0]).toMatchObject({ pool: true, why: 'You 34–27' })
    expect(s[1]).toMatchObject({ pool: false, why: 'A tier · 50.5% mid' })
    expect(pickReason([])).toBe('No enemy picks yet · ranked by your pool + tier')
  })

  test('vs enemies: lane matchup inverted, other roles ignored, excluded skipped, one fact each', () => {
    const enemies = [
      { key: 134, id: 'Syndra', name: 'Syndra', lane: true, rows: [mu('Syndra', 'Galio', 400, 180)] },
      { key: 64, id: 'LeeSin', name: 'Lee Sin', lane: false, rows: [mu('LeeSin', 'Galio', 300, 140)] },
    ]
    const s = suggestPicks({ role: 'MIDDLE', tiers, enemies, you, excluded: new Set([61]), champ })
    expect(s.map((x) => x.id)).toEqual(['Galio', 'Ahri'])
    expect(s[0]?.why).toBe('Counters Syndra 55.0%')
    expect(s[1]).toMatchObject({ pool: true, why: 'You 34–27' })
    expect(pickReason(enemies)).toBe('Ranked by your pool + win rate vs Syndra')
  })

  test('enemies out but no lane opponent: tier + pool order, no off-role matchups', () => {
    const enemies = [{ key: 64, id: 'LeeSin', name: 'Lee Sin', lane: false, rows: [mu('LeeSin', 'Galio', 300, 100)] }]
    const s = suggestPicks({ role: 'MIDDLE', tiers, enemies, you, excluded: new Set(), champ })
    expect(s.map((x) => x.id)).toEqual(['Ahri', 'Orianna', 'Galio'])
    expect(s[2]?.why).toBe('A tier · 50.0% mid')
    expect(pickReason(enemies)).toBe('Ranked by your pool + tier')
  })
})

test('suggestBans: your worst lane opponents (3+ games, under 50%), then top tier', () => {
  const b = suggestBans({
    role: 'MIDDLE',
    vs: [
      { opponentId: 'Fizz', games: 7, wins: 1, laneGames: 7, laneWins: 1 },
      { opponentId: 'Syndra', games: 2, wins: 0, laneGames: 2, laneWins: 0 },
      { opponentId: 'Orianna', games: 5, wins: 4, laneGames: 5, laneWins: 4 },
    ],
    tiers: [tier('Galio', 'MIDDLE', 1000, 526, { tier: 'S', rank: 1 }), tier('Ahri', 'MIDDLE', 900, 450, { rank: 2 })],
    excluded: new Set([103]),
    champ,
  })
  expect(b).toEqual([
    { key: 105, id: 'Fizz', why: 'You 1–6 vs Fizz this season' },
    { key: 3, id: 'Galio', why: 'S tier · 52.6% mid this patch' },
  ])
})

test('topCounters: the enemy’s worst matchups, solid samples first', () => {
  const c = topCounters([
    mu('Syndra', 'Fizz', 500, 230),
    mu('Syndra', 'Galio', 500, 240),
    mu('Syndra', 'Ahri', 500, 260),
    mu('Syndra', 'Orianna', 20, 2),
  ])
  expect(c.map((x) => [x.id, x.wr.toFixed(2)])).toEqual([
    ['Fizz', '0.54'],
    ['Galio', '0.52'],
    ['Ahri', '0.48'],
  ])
})

describe('stage + comp', () => {
  const d = (o: Partial<LcuChampSelectDetail>) =>
    ({
      timerPhase: 'BAN_PICK',
      locked: false,
      banAction: { id: 1, championId: 0, isInProgress: true, completed: false },
      ...o,
    }) as LcuChampSelectDetail
  test('stage from timer, ban action and lock', () => {
    expect(stageOf(d({ timerPhase: 'PLANNING' }))).toBe('plan')
    expect(stageOf(d({}))).toBe('ban')
    expect(stageOf(d({ banAction: { id: 1, championId: 7, isInProgress: false, completed: true } }))).toBe('pick')
    expect(stageOf(d({ banAction: null, locked: true }))).toBe('locked')
    expect(stageOf(d({ timerPhase: 'FINALIZATION' }))).toBe('final')
    expect([stepOf('plan'), stepOf('ban'), stepOf('locked'), stepOf('final')]).toEqual([-1, 0, 1, 2])
  })
  test('comp axes: damage split, frontline, CC + engage from the map', () => {
    const ornn = { key: 516, tags: ['Tank'], info: { attack: 5, defense: 9, magic: 3 } }
    const ahri = { key: 103, tags: ['Mage'], info: { attack: 3, defense: 4, magic: 8 } }
    const [ad, ap, front, cc, engage] = compAxes([ornn, ahri])
    expect(ad).toBeCloseTo(8 / 19)
    expect(ap).toBeCloseTo(11 / 19)
    expect(front).toBeCloseTo((0.6 + 9 / 25 + 4 / 25) / 2.5)
    expect(cc).toBeCloseTo(5 / 15)
    expect(engage).toBeCloseTo(4 / 15)
    expect(compAxes([])).toEqual([0, 0, 0, 0, 0])
  })
})

describe('lane verdict (gold @15 bands)', () => {
  test('≥ +250 = you win early, ≤ −250 = they win early, between = even', () => {
    expect(laneVerdict('Syndra', 318, null)).toEqual({
      band: 'ahead',
      verdict: 'You win early',
      tip: "Syndra's your lane. You win this lane early. Press the lead.",
    })
    expect(laneVerdict('Syndra', 250, null).band).toBe('ahead')
    expect(laneVerdict('Syndra', -412, null)).toEqual({
      band: 'behind',
      verdict: 'They win early',
      tip: "Syndra's your lane. They win it early. Farm safe, play for later.",
    })
    expect(laneVerdict('Syndra', -250, null).band).toBe('behind')
    expect(laneVerdict('Syndra', -181, null)).toEqual({
      band: 'even',
      verdict: 'Even early',
      tip: "Syndra's your lane. Even early. Play your game.",
    })
    expect(laneVerdict('Syndra', 249, null).band).toBe('even')
  })
  test('your record joins the tip only when you have played the matchup', () => {
    expect(laneVerdict('Syndra', -181, { games: 8, wins: 3 }).tip).toBe(
      "Syndra's your lane. Even early. Play your game. You're 3–5 here.",
    )
    expect(laneVerdict('Syndra', -181, { games: 0, wins: 0 }).tip).toBe(
      "Syndra's your lane. Even early. Play your game.",
    )
  })
  test('no gold @15 = no band, record-based line', () => {
    expect(laneVerdict('Syndra', null, null)).toEqual({
      band: null,
      verdict: null,
      tip: "Syndra's your lane. No games into this one yet, so it's all fresh.",
    })
    expect(laneVerdict('Syndra', null, { games: 8, wins: 3 }).tip).toBe(
      "Syndra's your lane. You're 3–5 in this one, so play for the 6.",
    )
    expect(laneVerdict('Syndra', null, { games: 4, wins: 3 }).tip).toBe(
      "Syndra's your lane. You're 3–1 in this one. Play your game.",
    )
  })
})
