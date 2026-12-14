import type { MatchupRow, Role, TierRow, VsChampionRow, YouChampion } from '@towerdive/shared'
import { roleLabel } from '../../lib/format.ts'
import { LOW_SAMPLE } from '../../lib/sample.ts'

const wr = (r: { wins: number; games: number }) => (r.games ? r.wins / r.games : 0)
const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const rec = (r: { wins: number; games: number }) => `${r.wins}–${r.games - r.wins}`

/** Matchups with fewer games than this don't count toward suggestions or counters (unless nothing else is left). */
export const MATCHUP_MIN = 100
/** Your pool champion gets this added to its score when you've ≥10 games on it, above its global average. */
export const POOL_BOOST = 0.02

/** An enemy pick as suggestions see it: its matchup rows (from its own side, in its role) and whether it's your lane. */
export type EnemyMatchups = { key: number; id: string; name: string; lane: boolean; rows: MatchupRow[] }

export type PickSuggestion = {
  key: number
  id: string
  score: number
  why: string
  /** "Your pool" tag: shown only before any enemy pick. */
  pool: boolean
}

/** Rows with a real sample, unless that leaves none. */
const solid = <T extends { games: number }>(rows: T[], min = MATCHUP_MIN) => {
  const s = rows.filter((r) => r.games >= min)
  return s.length ? s : rows
}

/**
 * Top 5 picks for your role. Score = global win rate vs your lane opponent (its matchup rows inverted; the tier win rate
 * when there's no matchup or no lane opponent yet) + a pool boost. Matchup rows are lane-only (same role both sides), so
 * the other enemies' rows say nothing about a pick in your role and don't count. `excluded` = banned, picked, unowned
 * or not pickable. Pure.
 */
export function suggestPicks(d: {
  role: Role
  /** Tier rows for `role`. */
  tiers: TierRow[]
  enemies: EnemyMatchups[]
  /** Your record per champion × role this season (null = unknown). */
  you: YouChampion[] | null
  excluded: ReadonlySet<number>
  /** Champion id → key + name, for pool champions without a tier row. */
  champ: (id: string) => { key: number; name: string } | undefined
}): PickSuggestion[] {
  const pool = new Map((d.you ?? []).filter((y) => y.role === d.role).map((y) => [y.championId, y]))
  const tierById = new Map(d.tiers.map((t) => [t.championId, t]))
  const ids = new Set([...tierById.keys(), ...pool.keys()])
  // Per enemy: candidate id → the candidate's win rate vs it (the enemy's rows inverted).
  const vs = d.enemies
    .filter((e) => e.lane)
    .map((e) => ({
      e,
      by: new Map(solid(e.rows).map((r) => [r.opponentId, { wr: 1 - wr(r), games: r.games }])),
    }))
  const bestYou = [...pool.values()].filter((y) => y.games >= LOW_SAMPLE).sort((a, b) => b.games - a.games)[0]
  const out: PickSuggestion[] = []
  for (const id of ids) {
    const t = tierById.get(id)
    const key = t?.championKey ?? d.champ(id)?.key
    if (key === undefined || d.excluded.has(key)) continue
    const base = t ? wr(t) : 0.5
    const lane = vs[0]?.by.get(id)?.wr
    const y = pool.get(id)
    const boosted = !!y && y.games >= LOW_SAMPLE && wr(y) > base
    const score = (lane ?? base) + (boosted ? POOL_BOOST : 0)
    const none = !d.enemies.length
    out.push({ key, id, score, pool: !!y && none, why: whyLine(id, t, y, vs, bestYou?.championId === id, none) })
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 5)
}

/** One line per suggestion, e.g. "Counters Syndra 53.1% · S tier mid", "Your best: 55% in 61 games · 51.2% vs Syndra". */
function whyLine(
  id: string,
  t: TierRow | undefined,
  y: YouChampion | undefined,
  vs: { e: EnemyMatchups; by: Map<string, { wr: number }> }[],
  best: boolean,
  noEnemies: boolean,
): string {
  if (noEnemies) return 'No enemy picks yet · ranked by your pool + tier'
  const facts = vs
    .flatMap(({ e, by }) => {
      const m = by.get(id)
      return m ? [{ e, wr: m.wr }] : []
    })
    .sort((a, b) => Number(b.e.lane) - Number(a.e.lane) || b.wr - a.wr)
  const [first] = facts
  const matchup = (f: { e: EnemyMatchups; wr: number }, lead: boolean) =>
    lead && f.wr >= 0.52 ? `Counters ${f.e.name} ${pct(f.wr)}` : `${pct(f.wr)} vs ${f.e.name}`
  const yours =
    y && y.games >= LOW_SAMPLE
      ? best
        ? `Your best: ${Math.round(wr(y) * 100)}% in ${y.games} games`
        : `You ${rec(y)}`
      : null
  if (yours) return [yours, first && matchup(first, false)].filter(Boolean).join(' · ')
  const tail =
    y && y.games > 0
      ? `you ${y.games} game${y.games === 1 ? '' : 's'}`
      : t
        ? `${t.tier} tier ${roleLabel[t.role].toLowerCase()}`
        : null
  return [first ? matchup(first, true) : null, tail].filter(Boolean).join(' · ') || 'Fits your pool'
}

export type BanSuggestion = { key: number; id: string; why: string }

/**
 * Up to 3 bans: your worst lane opponents in `role` (3+ games, under 50%), then the top-tier threats for the role.
 * `excluded` = banned, ally-hovered or not bannable. Pure.
 */
export function suggestBans(d: {
  role: Role
  vs: VsChampionRow[] | null
  tiers: TierRow[]
  excluded: ReadonlySet<number>
  champ: (id: string) => { key: number; name: string } | undefined
}): BanSuggestion[] {
  const out: BanSuggestion[] = []
  const has = (key: number) => d.excluded.has(key) || out.some((o) => o.key === key)
  const worst = (d.vs ?? [])
    .filter((v) => v.laneGames >= 3 && v.laneWins / v.laneGames < 0.5)
    .sort((a, b) => a.laneWins / a.laneGames - b.laneWins / b.laneGames || b.laneGames - a.laneGames)
  for (const v of worst) {
    const c = d.champ(v.opponentId)
    if (!c || has(c.key) || out.length >= 3) continue
    out.push({
      key: c.key,
      id: v.opponentId,
      why: `You ${v.laneWins}–${v.laneGames - v.laneWins} vs ${c.name} this season`,
    })
  }
  for (const t of [...d.tiers].sort((a, b) => a.rank - b.rank)) {
    if (out.length >= 3) break
    if (has(t.championKey)) continue
    out.push({
      key: t.championKey,
      id: t.championId,
      why: `${t.tier} tier · ${pct(wr(t))} ${roleLabel[t.role].toLowerCase()} this patch`,
    })
  }
  return out
}

export type Counter = { key: number; id: string; wr: number }

/** Scout: the 3 champions an enemy does worst against in its role (their win rate vs it). Pure. */
export function topCounters(rows: MatchupRow[]): Counter[] {
  return solid(rows)
    .map((r) => ({ key: r.opponentKey, id: r.opponentId, wr: 1 - wr(r) }))
    .sort((a, b) => b.wr - a.wr)
    .slice(0, 3)
}
