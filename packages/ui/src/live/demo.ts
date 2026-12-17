import type { LiveGame, LiveParticipant, LiveStatus, Rank } from '@towerdive/shared'

/** Live page previews: `?state=` on any live URL, and the synthetic demo player (Nightlane#EUW) is always in a game. */
export const liveDemoStates = ['game', 'loading', 'none', 'error', 'not_found', 'champSelect', 'gameLoading'] as const
export type LiveDemoState = (typeof liveDemoStates)[number]

const rank = (tier: Rank['tier'], division: Rank['division'], lp: number, wins: number, losses: number): Rank => ({
  queue: 'RANKED_SOLO_5x5',
  tier,
  division,
  lp,
  wins,
  losses,
})
type P = Partial<LiveParticipant> &
  Pick<LiveParticipant, 'team' | 'role' | 'championKey' | 'championId' | 'championName' | 'spells'>
const player = (p: P): LiveParticipant => ({
  keystone: null,
  subStyle: null,
  hidden: false,
  riotId: null,
  rank: null,
  record: null,
  mastery: null,
  subject: false,
  ...p,
})
const id = (gameName: string, tagLine = 'EUW') => ({ gameName, tagLine })

/** The approved mock's sample game, started `minutesAgo` before `now`. */
export function demoLiveGame(now = Date.now(), minutesAgo = 14.5): LiveGame {
  return {
    gameId: 1,
    platform: 'EUW1',
    queueId: 420,
    mapId: 11,
    startedAt: new Date(now - minutesAgo * 60_000).toISOString(),
    bans: [
      ...[238, 157, 11, 17, 53].map((k) => ({ team: 'BLUE' as const, championKey: k })),
      ...[233, 901, 777, 25, 111].map((k) => ({ team: 'RED' as const, championKey: k })),
    ],
    participants: [
      player({
        team: 'BLUE',
        role: 'TOP',
        championKey: 516,
        championId: 'Ornn',
        championName: 'Ornn',
        spells: [4, 12],
        keystone: 8437,
        subStyle: 8300,
        riotId: id('Pebble Wall'),
        rank: rank('EMERALD', 'III', 12, 61, 55),
        record: { games: 34, wins: 20 },
      }),
      player({
        team: 'BLUE',
        role: 'JUNGLE',
        championKey: 234,
        championId: 'Viego',
        championName: 'Viego',
        spells: [11, 4],
        keystone: 8010,
        subStyle: 8100,
        riotId: id('kiwi gank', '0001'),
        rank: rank('EMERALD', 'I', 77, 140, 121),
        record: { games: 61, wins: 35 },
      }),
      player({
        team: 'BLUE',
        role: 'MIDDLE',
        championKey: 103,
        championId: 'Ahri',
        championName: 'Ahri',
        spells: [4, 14],
        keystone: 8112,
        subStyle: 8200,
        riotId: id('Nightlane'),
        rank: rank('DIAMOND', 'IV', 30, 88, 79),
        record: { games: 42, wins: 25 },
        subject: true,
      }),
      player({
        team: 'BLUE',
        role: 'BOTTOM',
        championKey: 222,
        championId: 'Jinx',
        championName: 'Jinx',
        spells: [4, 7],
        keystone: 8008,
        subStyle: 8300,
        riotId: id('Sunset Ferry'),
        rank: rank('EMERALD', 'II', 5, 40, 38),
        mastery: { level: 5, points: 41_000 },
      }),
      player({
        team: 'BLUE',
        role: 'UTILITY',
        championKey: 201,
        championId: 'Braum',
        championName: 'Braum',
        spells: [4, 3],
        keystone: 8439,
        subStyle: 8300,
        riotId: id('Shield Dad'),
        record: { games: 4, wins: 3 },
      }),
      player({
        team: 'RED',
        role: 'TOP',
        championKey: 122,
        championId: 'Darius',
        championName: 'Darius',
        spells: [4, 6],
        keystone: 8010,
        subStyle: 8400,
        riotId: id('Axe Uncle'),
        rank: rank('PLATINUM', 'I', 88, 77, 70),
        record: { games: 12, wins: 5 },
      }),
      player({
        team: 'RED',
        role: 'JUNGLE',
        championKey: 64,
        championId: 'LeeSin',
        championName: 'Lee Sin',
        spells: [11, 4],
        keystone: 8010,
        subStyle: 8100,
        riotId: id('Monk Mode'),
        rank: rank('EMERALD', 'IV', 0, 30, 33),
        record: { games: 8, wins: 6 },
      }),
      player({
        team: 'RED',
        role: 'MIDDLE',
        championKey: 134,
        championId: 'Syndra',
        championName: 'Syndra',
        spells: [4, 12],
        keystone: 8229,
        subStyle: 8300,
        riotId: id('Orb Gremlin', 'GG'),
        rank: rank('DIAMOND', 'III', 51, 102, 90),
        record: { games: 29, wins: 17 },
      }),
      player({
        team: 'RED',
        role: 'BOTTOM',
        championKey: 145,
        championId: 'Kaisa',
        championName: "Kai'Sa",
        spells: [4, 7],
        keystone: 8005,
        subStyle: 8100,
        riotId: id('Void Vacuum'),
        rank: rank('EMERALD', 'II', 66, 90, 84),
        record: { games: 50, wins: 26 },
      }),
      player({
        team: 'RED',
        role: 'UTILITY',
        championKey: 412,
        championId: 'Thresh',
        championName: 'Thresh',
        spells: [4, 3],
        keystone: 8439,
        subStyle: 8400,
        hidden: true,
      }),
    ],
  }
}

/** The demo player's profile button: in game as Ahri. */
export function demoLiveStatus(now = Date.now()): LiveStatus {
  const game = demoLiveGame(now)
  return {
    inGame: true,
    checkedAt: new Date(now).toISOString(),
    queueId: 420,
    startedAt: game.startedAt,
    championKey: 103,
    championName: 'Ahri',
    game: null,
  }
}
