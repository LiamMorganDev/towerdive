import { type LpGame, type LpPoint, type Rank, tierSchema } from '@towerdive/shared'

export type RankedQueue = 'solo' | 'flex'
export type RankedRange = '30d' | 'season'
export const QUEUE_NAME: Record<RankedQueue, string> = { solo: 'Solo/Duo', flex: 'Flex' }

const DIVS = ['IV', 'III', 'II', 'I'] as const
const MASTER = tierSchema.options.indexOf('MASTER')
const DAY = 86_400_000

/** Same ladder as @towerdive/db ladderPoints(): 400 per tier, 100 per division, Master+ on one LP scale. */
export function ladder(r: Pick<Rank, 'tier' | 'division' | 'lp'>): number {
  const t = tierSchema.options.indexOf(r.tier)
  if (t >= MASTER) return MASTER * 400 + r.lp
  return t * 400 + DIVS.indexOf(r.division ?? 'IV') * 100 + r.lp
}

/** A ladder value as a rank: tier index, division name ("" from Master), LP within it. */
export function rankAt(points: number): { tier: Rank['tier']; division: Rank['division']; lp: number } {
  const t = Math.min(Math.floor(points / 400), MASTER)
  const tier = tierSchema.options[t] ?? 'IRON'
  if (t >= MASTER) return { tier, division: null, lp: points - MASTER * 400 }
  return { tier, division: DIVS[Math.floor((points % 400) / 100)] ?? 'IV', lp: points % 100 }
}

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
/** "Gold II", "Master". */
export const rankLabel = (r: Pick<Rank, 'tier' | 'division'>) =>
  r.division ? `${cap(r.tier)} ${r.division}` : cap(r.tier)
/** "G II" for the chart's y-axis and division rules; Master+ gets its full short name. */
export const rankShort = (r: Pick<Rank, 'tier' | 'division'>) =>
  r.division ? `${r.tier.charAt(0)} ${r.division}` : cap(r.tier)
/** "▲ +21" style: sign with a true minus. */
export const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`
export const arrow = (n: number) => (n >= 0 ? '▲' : '▼')

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const fullFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
/** "7 Sept" (local date). */
export const dayLabel = (iso: string) => dayFmt.format(new Date(iso))
/** "Wed 9 Dec, 20:14" (local). */
export const dateTimeLabel = (iso: string) => `${fullFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}`

/** The queue's points in range: Season = all, 30 days = points from `asOf` − 30 days on. */
export function inRange(points: LpPoint[], range: RankedRange, asOf: string): LpPoint[] {
  if (range === 'season') return points
  const from = Date.parse(asOf) - 30 * DAY
  return points.filter((p) => Date.parse(p.at) >= from)
}

/** The queue a profile opens on: Solo/Duo, or Flex when only Flex is ranked. */
export const defaultQueue = (rank: Rank | null, flexRank: Rank | null): RankedQueue =>
  !rank && flexRank ? 'flex' : 'solo'

export type RangeStats = {
  games: LpGame[]
  wins: number
  losses: number
  peak: LpPoint | null
  start: LpPoint | null
  /** Ladder points from the first to the last point in range; null under 2 points. */
  net: number | null
}

export function rangeStats(points: LpPoint[]): RangeStats {
  const games = points.flatMap((p) => p.games)
  const wins = games.filter((g) => g.result === 'WIN').length
  const start = points[0] ?? null
  // Strict > keeps the earliest of equal peaks.
  const peak = points.reduce<LpPoint | null>((a, p) => (!a || ladder(p) > ladder(a) ? p : a), null)
  const last = points.at(-1)
  return {
    games,
    wins,
    losses: games.length - wins,
    peak,
    start,
    net: start && last && points.length >= 2 ? ladder(last) - ladder(start) : null,
  }
}

/** Games with an exact LP: single-game points only (verified desktop reports or a 1-game snapshot span). */
export const exactGames = (points: LpPoint[]): { game: LpGame; delta: number }[] =>
  points.flatMap((p) =>
    p.kind === 'game' && p.delta !== null && p.games[0] ? [{ game: p.games[0], delta: p.delta }] : [],
  )

export type LpSide = {
  /** Mean LP per game, rounded; null without games. */
  avg: number | null
  /** Rolling mean (window 10) after each game, for the sparkline. */
  trend: number[]
  /** "rising: +19 → +22", "steady around −18". */
  note: string
}

function side(deltas: number[]): LpSide {
  if (!deltas.length) return { avg: null, trend: [], note: 'No games yet' }
  const avg = Math.round(deltas.reduce((a, d) => a + d, 0) / deltas.length)
  const trend = deltas.map((_, i) => {
    const w = deltas.slice(Math.max(0, i - 9), i + 1)
    return w.reduce((a, d) => a + d, 0) / w.length
  })
  const from = Math.round(trend[Math.min(9, trend.length - 1)] ?? avg)
  const to = Math.round(trend.at(-1) ?? avg)
  // Gains: bigger is better; losses: a smaller drop is better, so "rising" reads the same for both.
  const note =
    deltas.length < 10 || Math.abs(to - from) < 2
      ? `steady around ${signed(avg)}`
      : `${to > from ? 'rising' : 'falling'}: ${signed(from)} → ${signed(to)}`
  return { avg, trend, note }
}

export function perWinLoss(points: LpPoint[]): { win: LpSide; loss: LpSide; games: number } {
  const ex = exactGames(points)
  return {
    win: side(ex.filter((e) => e.game.result === 'WIN').map((e) => e.delta)),
    loss: side(ex.filter((e) => e.game.result === 'LOSS').map((e) => e.delta)),
    games: ex.length,
  }
}

export type ChampionLp = { championId: string; championName: string; games: number; net: number }

/** Net exact LP per champion: climbing = net > 0, top 3 by net; dropping = net ≤ 0, worst 3 first. */
export function byChampion(points: LpPoint[]): { climbing: ChampionLp[]; dropping: ChampionLp[] } {
  const m = new Map<string, ChampionLp>()
  for (const { game, delta } of exactGames(points)) {
    const c = m.get(game.championId) ?? {
      championId: game.championId,
      championName: game.championName,
      games: 0,
      net: 0,
    }
    c.games++
    c.net += delta
    m.set(game.championId, c)
  }
  const rows = [...m.values()].sort((a, b) => b.net - a.net || b.games - a.games)
  return {
    climbing: rows.filter((r) => r.net > 0).slice(0, 3),
    dropping: rows
      .filter((r) => r.net <= 0)
      .reverse()
      .slice(0, 3),
  }
}

export type Day = { at: string; games: number; wins: number; net: number }

/** Streak, last 10 (oldest first) and best/worst local day by net LP. Days count exact-LP games only. */
export function form(points: LpPoint[]): {
  streak: { result: 'WIN' | 'LOSS'; length: number } | null
  last10: ('WIN' | 'LOSS')[]
  best: Day | null
  worst: Day | null
} {
  const games = points.flatMap((p) => p.games)
  const last = games.at(-1)
  let length = 0
  for (let i = games.length - 1; i >= 0 && games[i]?.result === last?.result; i--) length++
  const days = new Map<string, Day>()
  for (const { game, delta } of exactGames(points)) {
    const d = new Date(game.playedAt)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    const day = days.get(key) ?? { at: game.playedAt, games: 0, wins: 0, net: 0 }
    day.games++
    if (game.result === 'WIN') day.wins++
    day.net += delta
    days.set(key, day)
  }
  const list = [...days.values()]
  return {
    streak: last ? { result: last.result, length } : null,
    last10: games.slice(-10).map((g) => g.result),
    best: list.reduce<Day | null>((a, d) => (!a || d.net > a.net ? d : a), null),
    worst: list.reduce<Day | null>((a, d) => (!a || d.net < a.net ? d : a), null),
  }
}

/** Division changes along the line: index of the point that crossed, its rank, up or down. */
export function divisionChanges(points: LpPoint[]) {
  const out: { i: number; up: boolean; tier: Rank['tier']; division: Rank['division'] }[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as LpPoint
    const b = points[i] as LpPoint
    if (a.tier !== b.tier || a.division !== b.division)
      out.push({ i, up: ladder(b) > ladder(a), tier: b.tier, division: b.division })
  }
  return out
}

/** The previous rank of a single-game point crosses a division: "Promoted" / "Demoted". */
export function crossing(p: LpPoint): 'Promoted' | 'Demoted' | null {
  if (p.delta === null || p.delta === 0) return null
  const before = rankAt(ladder(p) - p.delta)
  if (before.tier === p.tier && before.division === p.division) return null
  return p.delta > 0 ? 'Promoted' : 'Demoted'
}
