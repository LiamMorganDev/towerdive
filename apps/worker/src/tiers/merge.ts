import {
  CRAWLER_MIN_GAMES,
  type MatchupCandidate,
  type MatchupRow,
  matchupRowSchema,
  type TierCandidate,
  type TierLetter,
  type TierRow,
  tierRowSchema,
} from '@towerdive/shared'

/** A role a source lists for under this share of the champion's games is an off-role pick; dropped. */
export const ROLE_SHARE_MIN = 0.05
/** Win rate is shrunk toward 50% as if every champion had this many extra games at 50%. */
export const SHRINK_GAMES = 1000
/** Score weights: win rate in points (52% → +2), pick share and ban rate in fractions (10% pick → +1.5). */
export const PICK_WEIGHT = 15
export const BAN_WEIGHT = 5
/** Percentile cut-offs (top share of the role) for each tier; the rest is D. */
export const TIER_CUTS: [TierLetter, number][] = [
  ['S+', 0.03],
  ['S', 0.15],
  ['A', 0.35],
  ['B', 0.65],
  ['C', 0.85],
]
const TIER_ORDER: TierLetter[] = ['S+', 'S', 'A', 'B', 'C', 'D']
/** A counter needs this many games, and at least COUNTER_MIN_SHARE of the champion's games in the role. */
export const COUNTER_MIN_GAMES = 20
export const COUNTER_MIN_SHARE = 0.01
/** Matchups under this many games aren't stored at all. */
export const STORE_MATCHUP_MIN = 5

export type ChampionIds = (key: number) => string

/** Win rate shrunk toward 50% by sample size. */
export const shrunkWinRate = (wins: number, games: number) => (wins + SHRINK_GAMES / 2) / (games + SHRINK_GAMES)

/** The tier formula (docs/BUILD_SOURCES.md "Tier formula"). `pickShare` and `banRate` are 0–1. */
export function tierScore(r: { wins: number; games: number; pickShare: number; banRate: number | null }): number {
  return 100 * (shrunkWinRate(r.wins, r.games) - 0.5) + PICK_WEIGHT * r.pickShare + BAN_WEIGHT * (r.banRate ?? 0)
}

/** Tier for the row at 0-based `index` of `n` rows sorted by score, best first. */
export function tierAt(index: number, n: number): TierLetter {
  const q = index / Math.max(n, 1)
  return TIER_CUTS.find(([, cut]) => q < cut)?.[0] ?? 'D'
}

type Scope = { bracket: string; region: string; role: string }
const scopeKey = (s: Scope) => `${s.bracket}|${s.region}|${s.role}`
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0)

/** Previous-patch place per champion, keyed `${bracket}|${region}|${role}|${championKey}`. */
export type PrevRanks = Map<string, number>
export const prevRankKey = (s: Scope & { championKey: number }) => `${scopeKey(s)}|${s.championKey}`

/**
 * Merge every source's rows for ONE patch into tier and matchup rows (games-weighted: games and wins are summed
 * across sources). Pick / ban rate come from op.gg; lane leads @15 from the crawler when it is primary for that pairing, else the source with the most games that has them.
 * The crawler (`riot`) is the only source of a tier row / matchup pairing once it has CRAWLER_MIN_GAMES games there.
 */
export function mergeTiers(
  patch: string,
  input: { tiers: TierCandidate[]; matchups: MatchupCandidate[] },
  championId: ChampionIds,
  prevRanks: PrevRanks = new Map(),
  now = new Date(),
): { tiers: TierRow[]; matchups: MatchupRow[] } {
  const updatedAt = now.toISOString()
  const cands = input.tiers.filter((c) => c.patch === patch && c.games > 0)

  // Off-role picks: per source × bracket × region × champion, drop roles under ROLE_SHARE_MIN of its games.
  const totals = new Map<string, number>()
  const champKey = (c: TierCandidate) => `${c.source}|${c.bracket}|${c.region}|${c.championKey}`
  for (const c of cands) totals.set(champKey(c), (totals.get(champKey(c)) ?? 0) + c.games)
  const onRole = cands.filter((c) => c.games / (totals.get(champKey(c)) ?? 1) >= ROLE_SHARE_MIN)

  // Matchups: summed across sources; lane leads only from the source that has them. Off-role ones are dropped.
  const kept = new Set(onRole.map(prevRankKey))
  const mGroups = Map.groupBy(
    input.matchups.filter((m) => m.patch === patch && kept.has(prevRankKey(m))),
    (m) => `${prevRankKey(m)}|${m.opponentKey}`,
  )
  const matchups: MatchupRow[] = []
  // Every source's games per pairing (riot included): counters are judged on these, not on the games shown.
  const pooledOf = new Map<MatchupRow, number>()
  for (const ms of mGroups.values()) {
    const [first] = ms
    const riot = ms.find((m) => m.source === 'riot' && m.games >= CRAWLER_MIN_GAMES)
    const used = riot ? [riot] : ms
    const games = sum(used, (m) => m.games)
    if (!first || games < STORE_MATCHUP_MIN) continue
    const lane =
      riot?.goldAt15 != null ? riot : ms.filter((m) => m.goldAt15 !== null).sort((a, b) => b.games - a.games)[0]
    const row = matchupRowSchema.parse({
      championKey: first.championKey,
      championId: championId(first.championKey),
      opponentKey: first.opponentKey,
      opponentId: championId(first.opponentKey),
      role: first.role,
      bracket: first.bracket,
      region: first.region,
      patch,
      games,
      wins: sum(used, (m) => m.wins),
      goldAt15: lane?.goldAt15 ?? null,
      xpAt15: lane?.xpAt15 ?? null,
      csAt15: lane?.csAt15 ?? null,
      updatedAt,
    })
    matchups.push(row)
    pooledOf.set(
      row,
      sum(ms, (m) => m.games),
    )
  }
  const matchupsOf = Map.groupBy(matchups, (m) => prevRankKey(m))

  const tiers: TierRow[] = []
  for (const scoped of Map.groupBy(onRole, scopeKey).values()) {
    const champs = [...Map.groupBy(scoped, (c) => c.championKey).values()].map((cs) => {
      const opgg = cs.find((c) => c.source === 'opgg')
      const riot = cs.find((c) => c.source === 'riot' && c.games >= CRAWLER_MIN_GAMES)
      const used = riot ? [riot] : cs // pick / ban rate still come from op.gg: the crawler has none
      return {
        first: cs[0] as TierCandidate,
        // Every source's games: the champion's pick share and counter floor stay on one scale across champions.
        pooled: sum(cs, (c) => c.games),
        games: sum(used, (c) => c.games),
        wins: sum(used, (c) => c.wins),
        pickRate: opgg?.pickRate ?? null,
        banRate: opgg?.banRate ?? null,
        sources: used.map((c) => ({ source: c.source, games: c.games })),
      }
    })
    // Each match has one champion per side in a role, so matches in the role = games / 2.
    const roleMatches = sum(champs, (c) => c.pooled) / 2
    const scored = champs
      // Win rate and its shrink use the games actually used (riot alone when primary); pick share uses the pooled ones.
      .map((c) => ({ ...c, score: tierScore({ ...c, pickShare: c.pooled / roleMatches }) }))
      .sort((a, b) => b.score - a.score)
      .map((c, i, all) => ({ ...c, tier: tierAt(i, all.length) }))
      // Shown order: tier, then win rate.
      .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || b.wins / b.games - a.wins / a.games)
    scored.forEach((c, i) => {
      const s = c.first
      const prev = prevRanks.get(prevRankKey(s))
      const counters = (matchupsOf.get(prevRankKey(s)) ?? [])
        .filter((m) => (pooledOf.get(m) ?? m.games) >= Math.max(COUNTER_MIN_GAMES, COUNTER_MIN_SHARE * c.pooled))
        .sort((a, b) => a.wins / a.games - b.wins / b.games)
        .slice(0, 3)
        .map((m) => ({ championKey: m.opponentKey, championId: m.opponentId, games: m.games, wins: m.wins }))
      tiers.push(
        tierRowSchema.parse({
          championKey: s.championKey,
          championId: championId(s.championKey),
          role: s.role,
          bracket: s.bracket,
          region: s.region,
          patch,
          games: c.games,
          wins: c.wins,
          pickRate: c.pickRate,
          banRate: c.banRate,
          tier: c.tier,
          score: c.score,
          rank: i + 1,
          rankDelta: prev === undefined ? null : prev - (i + 1),
          counters,
          sources: c.sources,
          updatedAt,
        }),
      )
    })
  }
  return { tiers, matchups }
}
