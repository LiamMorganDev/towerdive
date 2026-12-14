import type {
  MatchupRow,
  Platform,
  RiotId,
  Role,
  TierBracket,
  TierRegion,
  TierRoleFilter,
  TierRow,
  VsChampionRow,
  YouChampion,
  YouGame,
  YouMatchup,
} from '@towerdive/shared'
import { and, desc, eq, inArray, isNotNull, max, ne, notInArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from './index.ts'
import { riotIdKey } from './profiles.ts'
import { matches, matchParticipants, matchupStats, riotAccounts, tierStats } from './schema.ts'

/** Tier patches kept: the current one and the one before (SPEC §2 retention, like KEEP_PATCHES for builds). */
export const KEEP_TIER_PATCHES = 2
/** The daily pull's period, for the "next run" estimate the tier list shows. */
export const TIERS_EVERY_MS = 24 * 60 * 60 * 1000
/** "You" stats count these queues (decided 2026-12-10: ranked Solo/Duo + Flex, this season). */
const RANKED = ['RANKED_SOLO', 'RANKED_FLEX'] as const
const INSERT_CHUNK = 1000

const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
/** "16.9" < "16.24": compare dotted patches numerically. */
export const comparePatch = (a: string, b: string) => {
  const [pa, pb] = [a, b].map((p) => p.split('.').map(Number))
  return (pa?.[0] ?? 0) - (pb?.[0] ?? 0) || (pa?.[1] ?? 0) - (pb?.[1] ?? 0)
}

/** Replace every row of one patch in one transaction, so champions a source dropped don't linger. */
export async function replaceTierPatch(
  db: Db,
  patch: string,
  rows: { tiers: TierRow[]; matchups: MatchupRow[] },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(tierStats).where(eq(tierStats.patch, patch))
    await tx.delete(matchupStats).where(eq(matchupStats.patch, patch))
    for (let i = 0; i < rows.tiers.length; i += INSERT_CHUNK) {
      await tx
        .insert(tierStats)
        .values(rows.tiers.slice(i, i + INSERT_CHUNK).map((r) => ({ ...r, updatedAt: new Date(r.updatedAt) })))
    }
    for (let i = 0; i < rows.matchups.length; i += INSERT_CHUNK) {
      await tx
        .insert(matchupStats)
        .values(rows.matchups.slice(i, i + INSERT_CHUNK).map((r) => ({ ...r, updatedAt: new Date(r.updatedAt) })))
    }
  })
}

/** Drop every patch not in `keep`. */
export async function trimTierPatches(db: Db, keep: string[]): Promise<void> {
  await db.delete(tierStats).where(notInArray(tierStats.patch, keep))
  await db.delete(matchupStats).where(notInArray(matchupStats.patch, keep))
}

/** Stored tier patches, newest first. */
export async function tierPatches(db: Db): Promise<string[]> {
  const rows = await db.selectDistinct({ patch: tierStats.patch }).from(tierStats)
  return rows.map((r) => r.patch).sort((a, b) => comparePatch(b, a))
}

/** Every row's place in one patch, for the next patch's rank change. */
export async function tierRanks(
  db: Db,
  patch: string,
): Promise<{ bracket: string; region: string; role: string; championKey: number; rank: number }[]> {
  return db
    .select({
      bracket: tierStats.bracket,
      region: tierStats.region,
      role: tierStats.role,
      championKey: tierStats.championKey,
      rank: tierStats.rank,
    })
    .from(tierStats)
    .where(eq(tierStats.patch, patch))
}

type Scope = { bracket: TierBracket; region: TierRegion; patch?: string | undefined }

const toTierRow = (r: typeof tierStats.$inferSelect): TierRow => ({ ...r, updatedAt: r.updatedAt.toISOString() })
const toMatchupRow = (r: typeof matchupStats.$inferSelect): MatchupRow => ({
  ...r,
  updatedAt: r.updatedAt.toISOString(),
})

/** Tier list rows + the meta the page header and empty state need. */
export async function getTiers(db: Db, q: Scope & { role: TierRoleFilter }) {
  const patches = await tierPatches(db)
  // A patch we don't hold (old link, typo) falls back to the newest.
  const patch = (q.patch && patches.includes(q.patch) ? q.patch : patches[0]) ?? null
  const [last] = await db.select({ at: max(tierStats.updatedAt) }).from(tierStats)
  const lastRun = last?.at ?? null
  const base = {
    patch,
    patches,
    nextRunAt: lastRun ? new Date(lastRun.getTime() + TIERS_EVERY_MS).toISOString() : null,
  }
  if (!patch) return { rows: [], ...base, games: 0, sources: [], fetchedAt: null }
  const scope = and(eq(tierStats.bracket, q.bracket), eq(tierStats.region, q.region), eq(tierStats.patch, patch))
  const all = (await db.select().from(tierStats).where(scope)).map(toTierRow)
  const rows = q.role === 'ALL' ? all : all.filter((r) => r.role === q.role)
  rows.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.rank - b.rank)
  const bySource = new Map<string, number>()
  for (const r of all) for (const s of r.sources) bySource.set(s.source, (bySource.get(s.source) ?? 0) + s.games)
  return {
    rows,
    ...base,
    // Ten champion-role rows per match.
    games: Math.round(all.reduce((s, r) => s + r.games, 0) / 10),
    sources: [...bySource].map(([source, games]) => ({
      source: source as TierRow['sources'][number]['source'],
      games: Math.round(games / 10),
    })),
    fetchedAt: all.length ? new Date(Math.max(...all.map((r) => Date.parse(r.updatedAt)))).toISOString() : null,
  }
}

/** Every stored lane matchup of one champion in one role. */
export async function getMatchups(db: Db, championKey: number, role: Role, q: Scope) {
  const patch = q.patch ?? (await tierPatches(db))[0] ?? null
  if (!patch) return { patch, rows: [] }
  const rows = await db
    .select()
    .from(matchupStats)
    .where(
      and(
        eq(matchupStats.championKey, championKey),
        eq(matchupStats.role, role),
        eq(matchupStats.bracket, q.bracket),
        eq(matchupStats.region, q.region),
        eq(matchupStats.patch, patch),
      ),
    )
  return { patch, rows: rows.map(toMatchupRow) }
}

/** One champion vs another: the stored roles they meet in (Role Order) and the chosen role's row. */
export async function getVs(db: Db, a: number, b: number, role: Role | undefined, q: Scope) {
  const patch = q.patch ?? (await tierPatches(db))[0] ?? null
  if (!patch) return { patch, roles: [] as Role[], role: null, matchup: null }
  const rows = (
    await db
      .select()
      .from(matchupStats)
      .where(
        and(
          eq(matchupStats.championKey, a),
          eq(matchupStats.opponentKey, b),
          eq(matchupStats.bracket, q.bracket),
          eq(matchupStats.region, q.region),
          eq(matchupStats.patch, patch),
        ),
      )
  ).map(toMatchupRow)
  const roles = ROLE_ORDER.filter((r) => rows.some((m) => m.role === r))
  const picked = role ?? [...rows].sort((x, y) => y.games - x.games)[0]?.role ?? null
  return { patch, roles, role: picked, matchup: rows.find((m) => m.role === picked) ?? null }
}

/* ── "You": the player's own ranked games this season ── */

/** One of the player's ranked games as the "you" maths sees it. */
export type YouRow = {
  matchId: string
  championId: string
  role: Role
  win: boolean
  kills: number
  deaths: number
  assists: number
  startedAt: Date
  /** Lane opponent (other team, same role); null when unknown. */
  opponentId: string | null
}

/** Stored puuid for a Riot ID, or null when that profile was never looked up (no refresh is triggered). */
export async function findPuuid(db: Db, platform: Platform, riotId: RiotId): Promise<string | null> {
  const [row] = await db
    .select({ puuid: riotAccounts.puuid })
    .from(riotAccounts)
    .where(and(eq(riotAccounts.platform, platform), eq(riotAccounts.riotIdKey, riotIdKey(riotId))))
  return row?.puuid ?? null
}

/** The player's ranked Solo/Duo + Flex games in `season` (remakes excluded), with lane opponents. */
export async function youRows(db: Db, puuid: string, season: number): Promise<YouRow[]> {
  const opp = alias(matchParticipants, 'opp')
  const rows = await db
    .select({
      matchId: matches.id,
      championId: matchParticipants.championId,
      role: matchParticipants.role,
      win: matchParticipants.win,
      kills: matchParticipants.kills,
      deaths: matchParticipants.deaths,
      assists: matchParticipants.assists,
      startedAt: matches.startedAt,
      opponentId: opp.championId,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .leftJoin(
      opp,
      and(
        eq(opp.matchId, matchParticipants.matchId),
        ne(opp.team, matchParticipants.team),
        eq(opp.role, matchParticipants.role),
      ),
    )
    .where(
      and(
        eq(matchParticipants.puuid, puuid),
        eq(matches.season, season),
        eq(matches.remake, false),
        inArray(matches.queue, [...RANKED]),
        isNotNull(matchParticipants.role),
      ),
    )
    .orderBy(desc(matches.startedAt))
  // A bad row can put two opponents in one role; keep the first per match.
  const seen = new Set<string>()
  return rows.filter((r): r is YouRow => r.role !== null && !seen.has(r.matchId) && Boolean(seen.add(r.matchId)))
}

const record = (rs: YouRow[]) => ({ games: rs.length, wins: rs.filter((r) => r.win).length })

/** Own record per champion × role. Pure. */
export function youChampions(rows: YouRow[]): YouChampion[] {
  return [...Map.groupBy(rows, (r) => `${r.championId}|${r.role}`).values()].map((rs) => ({
    championId: rs[0]?.championId ?? '',
    role: rs[0]?.role ?? 'TOP',
    ...record(rs),
  }))
}

/** Own record as one champion in one role against each lane opponent. Pure. */
export function youMatchups(rows: YouRow[], championId: string, role: Role): YouMatchup[] {
  const mine = rows.filter((r) => r.championId === championId && r.role === role && r.opponentId)
  return [...Map.groupBy(mine, (r) => r.opponentId ?? '').entries()].map(([opponentId, rs]) => ({
    opponentId,
    ...record(rs),
  }))
}

/** Own games as one champion vs one opponent in one role, newest first. Pure. */
export function youVs(rows: YouRow[], championId: string, opponentId: string, role: Role) {
  const rs = rows.filter((r) => r.championId === championId && r.opponentId === opponentId && r.role === role)
  const games: YouGame[] = rs.map((r) => ({
    id: r.matchId,
    result: r.win ? 'WIN' : 'LOSS',
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    playedAt: r.startedAt.toISOString(),
  }))
  return { ...record(rs), matches: games }
}

/** One enemy champion in one of the player's ranked games (one row per enemy participant). */
export type EnemyRow = {
  matchId: string
  /** The player's role that game. */
  role: Role
  win: boolean
  opponentId: string
  /** That enemy's role; null when unknown. */
  opponentRole: Role | null
}

/** Every enemy champion in the player's ranked Solo/Duo + Flex games in `season` (remakes excluded). */
export async function enemyRows(db: Db, puuid: string, season: number): Promise<EnemyRow[]> {
  const opp = alias(matchParticipants, 'opp')
  const rows = await db
    .select({
      matchId: matches.id,
      role: matchParticipants.role,
      win: matchParticipants.win,
      opponentId: opp.championId,
      opponentRole: opp.role,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(opp, and(eq(opp.matchId, matchParticipants.matchId), ne(opp.team, matchParticipants.team)))
    .where(
      and(
        eq(matchParticipants.puuid, puuid),
        eq(matches.season, season),
        eq(matches.remake, false),
        inArray(matches.queue, [...RANKED]),
        isNotNull(matchParticipants.role),
      ),
    )
  return rows.filter((r): r is EnemyRow => r.role !== null)
}

/** Own record against each enemy champion: anywhere on their team, and as your lane opponent in `role`. Pure. */
export function youVsChampions(rows: EnemyRow[], role: Role): VsChampionRow[] {
  return [...Map.groupBy(rows, (r) => r.opponentId).entries()].map(([opponentId, rs]) => {
    // One row per match (a bad row can repeat a champion on one team).
    const games = [...new Map(rs.map((r) => [r.matchId, r])).values()]
    const lane = games.filter((r) => r.role === role && r.opponentRole === role)
    return {
      opponentId,
      games: games.length,
      wins: games.filter((r) => r.win).length,
      laneGames: lane.length,
      laneWins: lane.filter((r) => r.win).length,
    }
  })
}

/** Season (patch major) a tier patch belongs to: "16.24" → 16. */
export const seasonOf = (patch: string) => Number(patch.split('.')[0])
