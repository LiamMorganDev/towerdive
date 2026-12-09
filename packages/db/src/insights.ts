import type { GameRecord, Insights, Matchup } from '@towerdive/shared'
import type { LeverGame } from './levers.ts'

/** A matchup needs at least this many games against the same champion (same bar as the matchup lever). */
const MIN_MATCHUP = 3
/** Rows shown in each of best / worst. */
const MATCHUP_ROWS = 3
const RECENT = 10

const record = (gs: LeverGame[]): GameRecord => ({
  games: gs.length,
  wins: gs.filter((g) => g.result === 'WIN').length,
})

/**
 * Side split, lane matchups and habits & form (SPEC §3.1) from the player's own post-game rows. Pure.
 * Remakes don't count. Low-sample rows (< 10 games) are still returned; the UI tags them.
 */
export function insights(all: LeverGame[]): Insights {
  const games = all.filter((g) => g.result !== 'REMAKE').sort((a, b) => b.playedAt.localeCompare(a.playedAt))
  return {
    games: games.length,
    sides: { blue: record(games.filter((g) => g.side === 'BLUE')), red: record(games.filter((g) => g.side === 'RED')) },
    matchups: matchups(games),
    form: form(games),
  }
}

function matchups(games: LeverGame[]): Insights['matchups'] {
  const rows: Matchup[] = [...Map.groupBy(games, (g) => g.laneOpponentId)]
    .filter((e): e is [string, LeverGame[]] => e[0] !== null && e[1].length >= MIN_MATCHUP)
    .map(([championId, gs]) => ({
      championId,
      championName: gs[0]?.laneOpponentName ?? championId,
      ...record(gs),
      matchIds: gs.map((g) => g.id),
    }))
  const rate = (m: Matchup) => m.wins / m.games
  // Best first; ties go to the more-faced one. Best takes the top half at most, so the lists never overlap.
  const ranked = rows.sort((a, b) => rate(b) - rate(a) || b.games - a.games)
  const best = ranked.slice(0, Math.min(MATCHUP_ROWS, Math.ceil(ranked.length / 2)))
  const worst = ranked
    .slice(best.length)
    .sort((a, b) => rate(a) - rate(b) || b.games - a.games)
    .slice(0, MATCHUP_ROWS)
  return { best, worst }
}

/** `games` newest first. */
function form(games: LeverGame[]): Insights['form'] {
  const results = games.map((g): 'WIN' | 'LOSS' => (g.result === 'WIN' ? 'WIN' : 'LOSS'))
  let longestWin = 0
  let longestLoss = 0
  let run = 0
  results.forEach((r, i) => {
    run = i > 0 && results[i - 1] === r ? run + 1 : 1
    if (r === 'WIN') longestWin = Math.max(longestWin, run)
    else longestLoss = Math.max(longestLoss, run)
  })
  const first = results[0]
  const streakLength = first ? results.findIndex((r) => r !== first) : 0
  return {
    recent: results.slice(0, RECENT),
    streak: first ? { result: first, length: streakLength === -1 ? results.length : streakLength } : null,
    longestWin,
    longestLoss,
    bySessionGame: [1, 2, 3, 4]
      .map((game) => ({ game, ...record(games.filter((g) => Math.min(g.sessionGame, 4) === game)) }))
      .filter((b) => b.games > 0),
  }
}
