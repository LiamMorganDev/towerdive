import {
  computeInsightsPool,
  computeInsightsSummary,
  computePlaystyle,
  type GameRecord,
  type Insights,
  isSummonersRiftQueue,
  type Matchup,
  type Role,
  type StatLine,
} from '@towerdive/shared'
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
 * Side split, lane matchups and habits & form (SPEC §3.1) from the player's own post-game Summoner's Rift rows. Pure.
 * Remakes and non-SR queues don't count. Low-sample rows (< 10 games) are still returned; the UI tags them.
 */
export function insights(all: LeverGame[]): Insights {
  const games = all
    .filter((g) => g.result !== 'REMAKE' && isSummonersRiftQueue(g.queue))
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
  const { summary, recent20 } = computeInsightsSummary(games)
  return {
    games: games.length,
    summary,
    recent20,
    pool: computeInsightsPool(games),
    sides: { blue: record(games.filter((g) => g.side === 'BLUE')), red: record(games.filter((g) => g.side === 'RED')) },
    matchups: matchups(games),
    form: form(games),
    winConditions: {
      wins: statLine(games.filter((g) => g.result === 'WIN')),
      losses: statLine(games.filter((g) => g.result === 'LOSS')),
    },
    playstyle: computePlaystyle(games),
    roles: roles(games),
    patches: patches(games),
  }
}

const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const sum = (gs: LeverGame[], f: (g: LeverGame) => number) => gs.reduce((a, g) => a + f(g), 0)
/** (kills + assists) / max(deaths, 1) over the set's totals. */
const kda = (gs: LeverGame[]) =>
  (sum(gs, (g) => g.kills) + sum(gs, (g) => g.assists)) /
  Math.max(
    sum(gs, (g) => g.deaths),
    1,
  )

function statLine(gs: LeverGame[]): StatLine {
  const n = gs.length || 1 // empty set → all zeros, not NaN
  const minutes = sum(gs, (g) => g.durationSec) / 60
  const known = gs.filter((g) => g.teamFirstDragon !== null)
  return {
    games: gs.length,
    deaths: sum(gs, (g) => g.deaths) / n,
    kda: kda(gs),
    csPerMin: minutes ? sum(gs, (g) => g.cs) / minutes : 0,
    minutes: minutes / n,
    firstDragon: { known: known.length, taken: known.filter((g) => g.teamFirstDragon).length },
  }
}

const byPlayed = (a: { games: number; wins: number }, b: { games: number; wins: number }) =>
  b.games - a.games || b.wins - a.wins

function roles(games: LeverGame[]): Insights['roles'] {
  const byRole = Map.groupBy(games, (g) => g.role)
  return ROLE_ORDER.flatMap((role) => {
    const gs = byRole.get(role)
    if (!gs) return []
    const champions = [...Map.groupBy(gs, (g) => g.championId)]
      .map(([championId, cs]) => ({
        championId,
        championName: cs[0]?.championName ?? championId,
        ...record(cs),
        matchIds: cs.map((g) => g.id),
      }))
      .sort((a, b) => byPlayed(a, b) || a.championName.localeCompare(b.championName))
    return [{ role, ...record(gs), matchIds: gs.map((g) => g.id), champions }]
  })
}

/** Dotted patch numbers compared part by part, so 16.10 > 16.9. */
const comparePatch = (a: string, b: string) => {
  const [pa, pb] = [a, b].map((p) => p.split('.').map(Number))
  for (let i = 0; i < Math.max(pa?.length ?? 0, pb?.length ?? 0); i++) {
    const d = (pa?.[i] ?? 0) - (pb?.[i] ?? 0)
    if (d) return d
  }
  return 0
}

function patches(games: LeverGame[]): Insights['patches'] {
  return [...Map.groupBy(games, (g) => g.patch)]
    .map(([patch, gs]) => ({ patch, ...record(gs), kda: kda(gs), matchIds: gs.map((g) => g.id) }))
    .sort((a, b) => comparePatch(b.patch, a.patch))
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
