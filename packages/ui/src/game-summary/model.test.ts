import { type LcuEndOfGame, type MatchSummary, mockProfile, type Profile } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { EOG_FIXTURES } from './fixtures.ts'
import {
  type LeverRow,
  leadLine,
  leverRows,
  lpReportOf,
  lpText,
  matchIdOf,
  metBefore,
  multiKillName,
  queueName,
  rankMove,
  summaryKind,
} from './model.ts'

const eog = (o: Partial<LcuEndOfGame> = {}): LcuEndOfGame => ({ ...EOG_FIXTURES['eog-win'].eog, ...o })

describe('summaryKind', () => {
  test('skips remakes and custom / practice / tutorial games', () => {
    expect(summaryKind(eog())).toBe('rift')
    expect(summaryKind(eog({ earlySurrender: true }))).toBe('skip')
    expect(summaryKind(eog({ durationSec: 240 }))).toBe('skip')
    expect(summaryKind(EOG_FIXTURES['eog-remake'].eog)).toBe('skip')
    for (const gameType of ['CUSTOM_GAME', 'PRACTICE_GAME', 'TUTORIAL_GAME'])
      expect(summaryKind(eog({ gameType }))).toBe('skip')
  })
  test('other modes get the card only', () => {
    expect(summaryKind(eog({ gameMode: 'ARAM', queueId: 450 }))).toBe('card')
    expect(summaryKind(EOG_FIXTURES['eog-arena'].eog)).toBe('card')
    // Non-SR rotating modes on CLASSIC map still get card only (no SR debrief).
    for (const queueId of [900, 1020, 1400, 1900, 2300, 2400, 720]) {
      expect(summaryKind(eog({ gameMode: 'CLASSIC', queueId }))).toBe('card')
    }
    expect(summaryKind(eog({ queueId: null }))).toBe('rift')
  })
})

test('labels', () => {
  expect([undefined, 0, 2, 3, 4, 5].map(multiKillName)).toEqual([
    null,
    null,
    null,
    'Triple kill',
    'Quadra kill',
    'Pentakill',
  ])
  expect(queueName(eog())).toBe('Ranked Solo/Duo')
  expect(queueName(eog({ queueId: null, gameMode: 'CHERRY' }))).toBe('Arena')
  expect(queueName(eog({ queueId: 9999, gameMode: 'NEXUSBLITZ' }))).toBe('Nexusblitz')
  expect(lpText(21)).toBe('+21 LP')
  expect(lpText(-18)).toBe('−18 LP')
  expect(lpText(null)).toBeNull()
  const r = (tier: string, division: string | null, lp: number) => ({ tier, division, lp, wins: 1, losses: 1 })
  expect(rankMove(r('PLATINUM', 'I', 9), 21)).toBe('Promoted')
  expect(rankMove(r('PLATINUM', 'III', 87), -18)).toBe('Demoted')
  expect(rankMove(r('PLATINUM', 'II', 88), 21)).toBeNull()
  expect(rankMove(r('GOLD', 'IV', 80), -25), 'tier demotion').toBe('Demoted')
  expect(rankMove(r('MASTER', null, 12), 17), 'Diamond I → Master').toBe('Promoted')
  expect(rankMove(r('GRANDMASTER', null, 400), 20), 'within Master+').toBeNull()
  expect(rankMove(r('PLATINUM', 'I', 9), null)).toBeNull()
  expect(rankMove(null, 21)).toBeNull()
  expect(matchIdOf(EOG_FIXTURES['eog-win'])).toBe('EUW1_8071948858')
  expect(
    matchIdOf({ ...EOG_FIXTURES['eog-win'], account: { ...EOG_FIXTURES['eog-win'].account, platform: null } }),
  ).toBe(null)
})

const base = mockProfile('ready')
const g = (id: string, o: Partial<MatchSummary> = {}): MatchSummary => ({
  ...(base.matches[0] as MatchSummary),
  id,
  result: 'WIN',
  ...o,
})

describe('leverRows', () => {
  // 10 decided games + a remake; this game (x) is a 3-death loss on red side.
  const m = g('x', { result: 'LOSS', deaths: 3, teamFirstDragon: false })
  const games = [m, ...Array.from({ length: 9 }, (_, i) => g(`g${i}`, { result: i < 6 ? 'WIN' : 'LOSS' }))]
  const profile: Profile = {
    ...base,
    insights: {
      ...base.insights,
      games: 10,
      sides: { blue: { games: 4, wins: 3 }, red: { games: 6, wins: 3 } },
    },
    matches: [
      ...games,
      g('remake', { result: 'REMAKE' }),
      g('aram1', { queue: 'ARAM', role: null, result: 'LOSS' }),
      g('urf1', { queue: 'URF', role: null, result: 'WIN' }),
    ],
    levers: [
      {
        id: 'blue-side',
        label: 'On blue side',
        note: '',
        games: 4,
        wins: 3,
        display: 'rate',
        matchIds: ['g0', 'g1', 'g2', 'g6'],
      },
      {
        id: 'deaths-le-4',
        label: 'Deaths ≤ 4',
        note: '',
        games: 5,
        wins: 3,
        display: 'rate',
        matchIds: ['x', 'g0', 'g1', 'g2', 'g6'],
      },
      {
        id: 'first-dragon',
        label: 'Your team takes first dragon',
        note: '',
        games: 3,
        wins: 3,
        display: 'rate',
        matchIds: ['g0', 'g1', 'g2'],
      },
    ],
  }
  const rows = leverRows(profile, m, 'RED')
  test('reads the side of each lever this game is on, in the mock order', () => {
    expect(rows.map((r) => r.id)).toEqual(['deaths-le-4', 'first-dragon', 'blue-side'])
    expect(rows[0]).toMatchObject({
      label: 'Deaths ≤ 4',
      happened: 'Stayed at 3 deaths',
      games: 5,
      wins: 3,
      held: true,
    })
    // Complement over decided games (the remake doesn't count): 7 games, 3 wins.
    expect(rows[1]).toMatchObject({
      label: 'Without first dragon',
      happened: 'Enemy took first dragon',
      games: 7,
      wins: 3,
      held: false,
    })
    expect(rows[2]).toMatchObject({ label: 'On red side', happened: 'Red side', games: 6, wins: 3, held: false })
  })

  test('computes complement from profile.insights on ARAM-heavy profiles where profile.matches has few SR games', () => {
    const aramHeavy: Profile = {
      ...base,
      insights: {
        ...base.insights,
        games: 30,
        sides: { blue: { games: 15, wins: 10 }, red: { games: 15, wins: 8 } },
      },
      matches: [
        m,
        ...Array.from({ length: 4 }, (_, i) => g(`sr${i}`, { result: 'WIN' })),
        ...Array.from({ length: 20 }, (_, i) => g(`aram${i}`, { queue: 'ARAM', role: null, result: 'LOSS' })),
      ],
      levers: [
        {
          id: 'first-dragon',
          label: 'Your team takes first dragon',
          note: '',
          games: 12,
          wins: 9,
          display: 'rate',
          matchIds: ['sr0', 'sr1'],
        },
      ],
    }
    const out = leverRows(aramHeavy, m, 'RED')
    // Complement uses insights (30 games, 18 wins) minus lever (12 games, 9 wins) = 18 games, 9 wins.
    expect(out[0]).toMatchObject({ label: 'Without first dragon', games: 18, wins: 9, held: false })
  })
})

const row = (o: Partial<LeverRow>): LeverRow => ({
  id: 'x',
  happened: '',
  label: '',
  games: 10,
  wins: 5,
  held: true,
  phrase: '',
  clause: '',
  subject: '',
  ...o,
})

describe('leadLine (the mock games)', () => {
  test('win: the first two levers held make the script', () => {
    const m = g('sion', { result: 'WIN', deaths: 4 })
    const rows = [
      row({ phrase: 'Four deaths', clause: 'stay at 4 deaths or fewer', games: 19, wins: 13 }),
      row({ phrase: 'first drake', games: 18, wins: 13 }),
      row({ phrase: 'your main role', games: 23, wins: 17 }),
      row({ phrase: 'blue side', games: 22, wins: 13 }),
      row({ phrase: 'a long game', games: 22, wins: 12, held: false }),
    ]
    expect(leadLine(rows, m)).toEqual({
      lead: 'Four deaths and first drake: that’s your winning script.',
      sub: 'You win 68% of games where you stay at 4 deaths or fewer (19 games).',
    })
  })
  test('loss: the misses, and the one lever held', () => {
    const m = g('tahm', { result: 'LOSS', kills: 21, deaths: 4 })
    const rows = [
      row({ subject: 'Your 4 deaths were', games: 19, wins: 13 }),
      row({
        id: 'first-dragon',
        phrase: 'no first drake',
        label: 'Without first dragon',
        games: 27,
        wins: 13,
        held: false,
      }),
      row({ id: 'off-role', phrase: 'off-role', label: 'Off-role', games: 22, wins: 9, held: false }),
      row({ id: 'blue-side', phrase: 'red side', label: 'On red side', games: 23, wins: 13, held: false }),
      row({ phrase: 'a long game', label: 'Games over 30 min', games: 22, wins: 12, held: false }),
    ]
    expect(leadLine(rows, m)).toEqual({
      lead: '21 kills and still a loss: off-role, red side, no first drake.',
      sub: 'Your 4 deaths were the one lever you held. Off-role you win 41% (22 games).',
    })
  })
  test('off-script win, all-held loss, no levers', () => {
    const win = g('w', { result: 'WIN' })
    expect(leadLine([row({ held: false, clause: 'play off-role', games: 22, wins: 9 })], win)?.lead).toBe(
      'Off-script and still a win: only 0 of your 1 levers went your way.',
    )
    expect(leadLine([row({}), row({}), row({})], g('l', { result: 'LOSS', kills: 2, deaths: 7 }))?.lead).toBe(
      '3 of 3 levers held and it still slipped. Some games just go like that.',
    )
    expect(leadLine([], win)).toBeNull()
  })
})

test('metBefore keeps players met in 2+ games, teammates first', () => {
  const detail = {
    id: 'x',
    winningTeam: 'BLUE' as const,
    durationSec: 1800,
    participants: Array.from({ length: 10 }, (_, i) => ({
      gameName: i === 0 ? 'Me' : `P${i}`,
      tagLine: 'EUW',
      championId: 'Ahri',
      championName: 'Ahri',
      team: i < 5 ? ('BLUE' as const) : ('RED' as const),
      role: 'MIDDLE' as const,
      kills: 0,
      deaths: 0,
      assists: 0,
      cs: 0,
      damage: 0,
      gold: 0,
      visionScore: 0,
      items: [0, 0, 0, 0, 0, 0, 0],
      spells: null,
      keystone: null,
      subStyle: null,
      placement: i + 1,
      isPlayer: i === 0,
    })),
  }
  const enc = (gameName: string, games: number) => ({
    puuid: null,
    riotId: { gameName, tagLine: 'euw' },
    profileIconId: null,
    rank: null,
    games,
    withGames: 2,
    againstGames: 1,
    remakes: 0,
    with: { wins: 2, losses: 0 },
    against: { wins: 1, losses: 1 },
    lastSeen: '2026-12-10T00:00:00.000Z',
    champions: [],
  })
  const profile = { ...base, encounters: { games: 40, total: 3, players: [enc('P7', 2), enc('P2', 2), enc('P3', 1)] } }
  const rows = metBefore(profile, detail)
  expect(rows.map((r) => [r.player.gameName, r.teammate, r.text])).toEqual([
    ['P2', true, 'With 2W 0L · 2 games'],
    ['P7', false, 'Against 1W 1L · 1 game'],
  ])
})

test('lpReportOf: ranked Solo/Flex games with a counted LP only', () => {
  const win = EOG_FIXTURES['eog-win']
  expect(lpReportOf(win)).toMatchObject({
    platform: win.account.platform,
    gameId: win.eog.gameId,
    queue: 'RANKED_SOLO_5x5',
    lpDelta: 21,
    tier: 'PLATINUM',
    division: 'II',
    lp: 88,
  })
  expect(lpReportOf({ ...win, eog: eog({ queueId: 440 }) })?.queue).toBe('RANKED_FLEX_SR')
  expect(lpReportOf({ ...win, eog: eog({ lpDelta: null }) })).toBe(null)
  expect(lpReportOf({ ...win, eog: eog({ queueId: 400 }) })).toBe(null)
  expect(lpReportOf({ ...win, account: { ...win.account, platform: null } })).toBe(null)
})
