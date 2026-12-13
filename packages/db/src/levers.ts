import { isSummonersRiftQueue, type MatchSummary, type Team, type WinLever } from '@towerdive/shared'

/** One of the player's games as the lever/insights maths sees it: the summary plus side, patch, gold and team totals. */
export type LeverGame = MatchSummary & {
  side: Team
  patch: string
  gold?: number
  teamKills?: number
  teamDamage?: number
  teamGold?: number
}

/** A matchup lever needs at least this many games against the same champion. */
const MIN_MATCHUP = 3
const LONG_GAME_SEC = 30 * 60

const mostCommon = (xs: string[]) => [...Map.groupBy(xs, (x) => x)].sort((a, b) => b[1].length - a[1].length)[0]?.[0]

/**
 * Win levers (SPEC §3.1 Insights) from the player's own post-game Summoner's Rift rows. Remakes and non-SR queues don't count.
 * Each lever is a subset of games; a subset that's empty or every game says nothing and is dropped.
 * Low-sample levers (< 10 games) are still returned; the UI tags them.
 */
export function winLevers(all: LeverGame[]): WinLever[] {
  const games = all.filter((g) => g.result !== 'REMAKE' && isSummonersRiftQueue(g.queue))
  if (games.length === 0) return []
  const wins = (gs: LeverGame[]) => gs.filter((g) => g.result === 'WIN').length
  const overall = wins(games) / games.length
  const lever = (
    id: string,
    label: string,
    [lifts, drags]: [string, string],
    test: (g: LeverGame) => boolean,
    display: WinLever['display'] = 'rate',
  ): WinLever => {
    const proving = games.filter(test)
    const w = wins(proving)
    return {
      id,
      label,
      note: proving.length && w / proving.length >= overall ? lifts : drags,
      display,
      games: proving.length,
      wins: w,
      matchIds: proving.map((g) => g.id),
    }
  }

  const champ = mostCommon(games.map((g) => g.championId))
  const champName = games.find((g) => g.championId === champ)?.championName
  const role = mostCommon(games.flatMap((g) => (g.role ? [g.role] : [])))
  // Worst record against a lane opponent faced at least MIN_MATCHUP times; ties go to the more-faced one.
  const nemesis = [...Map.groupBy(games, (g) => g.laneOpponentId)]
    .filter(([id, gs]) => id !== null && gs.length >= MIN_MATCHUP)
    .map(([id, gs]) => ({ id, name: gs[0]?.laneOpponentName, rate: wins(gs) / gs.length, n: gs.length }))
    .sort((a, b) => a.rate - b.rate || b.n - a.n)[0]

  return [
    lever(
      'deaths-le-4',
      'Deaths ≤ 4',
      ['You win when you stay alive', 'Staying alive isn’t enough'],
      (g) => g.deaths <= 4,
    ),
    lever(
      'first-dragon',
      'Your team takes first dragon',
      ['Early drakes convert for you', 'Drakes don’t convert yet'],
      (g) => g.teamFirstDragon === true,
    ),
    lever('blue-side', 'On blue side', ['Blue side suits you', 'Red side treats you better'], (g) => g.side === 'BLUE'),
    lever(
      `on-${champ}`,
      `On ${champName}`,
      ['Your comfort pick carries', 'Comfort pick, not your best one'],
      (g) => g.championId === champ,
    ),
    ...(role
      ? [
          lever(
            'off-role',
            'Off your main role',
            ['You flex well', 'Your main role is where you win'],
            (g) => g.role !== null && g.role !== role,
          ),
        ]
      : []),
    lever(
      'session-4-plus',
      'Game 4+ in a session',
      ['You warm up late', 'Late in a session you slip'],
      (g) => g.sessionGame >= 4,
    ),
    lever(
      'long-games',
      'Games over 30 min',
      ['Long games go your way', 'You win more when it ends early'],
      (g) => g.durationSec > LONG_GAME_SEC,
    ),
    ...(nemesis
      ? [
          lever(
            `vs-${nemesis.id}`,
            `vs ${nemesis.name}`,
            ['You’ve got their number', 'Your toughest lane opponent'],
            (g) => g.laneOpponentId === nemesis.id,
            'record',
          ),
        ]
      : []),
  ]
    .filter((l) => l.games > 0 && l.games < games.length)
    .sort((a, b) => b.games - a.games)
}
