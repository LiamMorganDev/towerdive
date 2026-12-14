import {
  type PastRank,
  type Rank,
  type RankQueue,
  type RankSnapshot,
  type SeasonCard,
  tierSchema,
} from '@towerdive/shared'

const DIVISIONS = ['IV', 'III', 'II', 'I'] as const
const MASTER = tierSchema.options.indexOf('MASTER')

/**
 * A rank's place on Riot's own Solo/Duo ladder: 400 LP per tier, 100 per division, then LP.
 * Master, Grandmaster and Challenger share one LP scale from Master 0. Not a rating: it only orders Riot's ranks.
 */
export function ladderPoints(r: Pick<Rank, 'tier' | 'division' | 'lp'>): number {
  const tier = tierSchema.options.indexOf(r.tier)
  if (tier >= MASTER) return MASTER * 400 + r.lp
  return tier * 400 + DIVISIONS.indexOf(r.division ?? 'IV') * 100 + r.lp
}

/** One stored rank_history row, minus the puuid. */
export type SnapshotRow = Omit<RankSnapshot, 'at'> & { queue: RankQueue; season: number; takenAt: Date }

/**
 * Season card (SPEC §3.1) from the player's own rank snapshots. Pure.
 * "This season" = the newest season among the snapshots; older rows are ignored.
 */
export function seasonCard(rank: Rank | null, history: SnapshotRow[], lastSeason: PastRank | null): SeasonCard {
  const season = Math.max(...history.map((h) => h.season))
  const rows = history
    .filter((h) => h.season === season)
    .sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime())
    .map(
      (h): RankSnapshot => ({
        tier: h.tier,
        division: h.division,
        lp: h.lp,
        wins: h.wins,
        losses: h.losses,
        at: h.takenAt.toISOString(),
      }),
    )
  const start = rows[0] ?? null
  // Ascending, so a strict > keeps the earliest of equal peaks.
  const peak = rows.reduce<RankSnapshot | null>((p, r) => (!p || ladderPoints(r) > ladderPoints(p) ? r : p), null)
  return {
    snapshots: rows.length,
    start,
    peak,
    lpChange: rank && start && rows.length >= 2 ? ladderPoints(rank) - ladderPoints(start) : null,
    lastSeason,
  }
}
