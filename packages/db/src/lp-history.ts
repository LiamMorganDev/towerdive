import { LP_REPORT_MAX_AGE_MS, type LpGame, type LpPoint, type RankQueue } from '@towerdive/shared'
import { ladderPoints, type SnapshotRow } from './season.ts'

/** Points sent per queue (newest kept). */
export const LP_POINTS = 300
/** An unverified report whose match never lands is dropped after this. */
export const LP_REPORT_PENDING_MS = 7 * 86_400_000

/** One of the owner's ranked games of one queue, with when it ended (matches.startedAt + duration). */
export type LpGameRow = LpGame & { endedAt: Date }

/** One stored lp_reports row (minus the player key). */
export type LpReportRow = {
  matchId: string
  queue: RankQueue
  lpDelta: number
  tier: SnapshotRow['tier']
  division: SnapshotRow['division']
  lp: number
  reportedAt: Date
  verified: boolean
}

/** This season's snapshots of one queue (newest season among them), oldest first. */
function seasonRows(snapshots: SnapshotRow[]): SnapshotRow[] {
  const season = Math.max(...snapshots.map((s) => s.season))
  return snapshots.filter((s) => s.season === season).sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime())
}

/** Ranked games ending in (from, to], oldest first. */
const inSpan = (games: LpGameRow[], from: Date, to: Date) =>
  games.filter((g) => g.endedAt > from && g.endedAt <= to).sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime())

const strip = ({ endedAt: _, ...g }: LpGameRow): LpGame => g

/**
 * The Ranked tab's LP line for one queue (SPEC §3.1). Pure. Points are this season's rank snapshots, each with the
 * ranked games since the previous one; a multi-game span whose every game has a verified desktop report splits into
 * one exact point per game. `verified` must hold verified reports only.
 */
export function lpHistory(
  snapshots: SnapshotRow[],
  games: LpGameRow[],
  verified: ReadonlyMap<string, LpReportRow>,
): LpPoint[] {
  const rows = seasonRows(snapshots)
  const first = rows[0]
  if (!first) return []
  const rank = (s: Pick<SnapshotRow, 'tier' | 'division' | 'lp'>) => ({ tier: s.tier, division: s.division, lp: s.lp })
  const out: LpPoint[] = [{ at: first.takenAt.toISOString(), ...rank(first), kind: 'start', delta: null, games: [] }]
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1] as SnapshotRow
    const cur = rows[i] as SnapshotRow
    const span = inSpan(games, prev.takenAt, cur.takenAt)
    const delta = ladderPoints(cur) - ladderPoints(prev)
    const at = cur.takenAt.toISOString()
    if (span.length === 0) {
      // A record-only change with no game and no LP move says nothing on the line.
      if (delta !== 0) out.push({ at, ...rank(cur), kind: 'nogame', delta, games: [] })
      continue
    }
    if (span.length === 1) {
      out.push({ at, ...rank(cur), kind: 'game', delta, games: span.map(strip) })
      continue
    }
    const reports = span.map((g) => verified.get(g.matchId))
    if (reports.every((r) => r !== undefined)) {
      span.forEach((g, k) => {
        const r = reports[k] as LpReportRow
        out.push({ at: g.endedAt.toISOString(), ...rank(r), kind: 'game', delta: r.lpDelta, games: [strip(g)] })
      })
      continue
    }
    out.push({ at, ...rank(cur), kind: 'multi', delta, games: span.map(strip) })
  }
  return out.slice(-LP_POINTS)
}

/**
 * The trust rule for desktop LP reports (docs/ARCHITECTURE.md § LP reports). Pure. A pending report verifies only
 * when its match is stored, the owner played it in this ranked queue (it is in `games`), it ended under 24 h before
 * the report, and its whole snapshot span reconciles: every game in the span has a report, each "rank after" follows
 * from the previous snapshot plus the deltas so far, and the deltas sum to the snapshot diff. A span that doesn't
 * reconcile discards its pending reports; reports past the newest snapshot (or for unstored matches) wait.
 */
export function reconcile(
  snapshots: SnapshotRow[],
  /** The owner's ranked games of this queue, any season. */
  games: LpGameRow[],
  /** Every report of this player for this queue (verified ones count toward a span). */
  reports: LpReportRow[],
  /** Which of the reports' match ids are stored at all. */
  stored: ReadonlySet<string>,
  now: Date,
): { verify: string[]; discard: string[] } {
  const verify: string[] = []
  const discard = new Set<string>()
  const byGame = new Map(games.map((g) => [g.matchId, g]))
  const usable = new Map<string, LpReportRow>()
  for (const r of reports) {
    if (r.verified) {
      usable.set(r.matchId, r)
      continue
    }
    const g = byGame.get(r.matchId)
    if (!stored.has(r.matchId)) {
      if (now.getTime() - r.reportedAt.getTime() > LP_REPORT_PENDING_MS) discard.add(r.matchId)
      continue
    }
    const age = r.reportedAt.getTime() - (g?.endedAt.getTime() ?? 0)
    // Stored but not the owner's game in this queue, or reported long after (or well before) it ended.
    if (!g || age > LP_REPORT_MAX_AGE_MS || age < -10 * 60_000) discard.add(r.matchId)
    else usable.set(r.matchId, r)
  }
  const rows = seasonRows(snapshots)
  const covered = new Set<string>()
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1] as SnapshotRow
    const cur = rows[i] as SnapshotRow
    const span = inSpan(games, prev.takenAt, cur.takenAt)
    const pending = span.filter((g) => usable.get(g.matchId)?.verified === false).map((g) => g.matchId)
    for (const g of span) covered.add(g.matchId)
    if (pending.length === 0) continue
    let at = ladderPoints(prev)
    const ok = span.every((g) => {
      const r = usable.get(g.matchId)
      if (!r) return false
      at += r.lpDelta
      return ladderPoints(r) === at
    })
    if (ok && at === ladderPoints(cur)) verify.push(...pending)
    else for (const id of pending) discard.add(id)
  }
  // A stored game before the first snapshot of the season (or in an older one) has no span to check against.
  const last = rows.at(-1)
  for (const [id, r] of usable) {
    const g = byGame.get(id)
    if (r.verified || covered.has(id) || !g || !last || g.endedAt > last.takenAt) continue
    discard.add(id)
  }
  return { verify, discard: [...discard] }
}
