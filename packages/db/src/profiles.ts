import {
  type ChampionPoolEntry,
  HISTORY_GAMES,
  type HistoryRecord,
  type InsightsQueueSlice,
  isSummonersRiftQueue,
  type LpHistory,
  type LpReport,
  type MatchDetail,
  type MatchSummary,
  type Platform,
  type Profile,
  type ProfileSuggestion,
  queueFilterOf,
  type RiotId,
  type SrQueueSliceKey,
  SUMMONERS_RIFT_QUEUES,
  summaryLine,
  teamAward,
} from '@towerdive/shared'
import { and, desc, eq, gte, inArray, isNotNull, like, lt, ne, notInArray, or, sql } from 'drizzle-orm'
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core'
import { sameGameIds } from './crawl.ts'
import { duoPartners } from './duos.ts'
import { type EncounterRow, encounters } from './encounters.ts'
import type { Db } from './index.ts'
import { insights } from './insights.ts'
import { type LeverGame, winLevers } from './levers.ts'
import { LP_REPORT_PENDING_MS, type LpGameRow, type LpReportRow, lpHistory, reconcile } from './lp-history.ts'
import { favourites, lpReports, matches, matchParticipants, rankHistory, riotAccounts, squadMembers } from './schema.ts'
import { type SnapshotRow, seasonCard } from './season.ts'

type AccountRow = typeof riotAccounts.$inferSelect
type MatchRow = typeof matches.$inferSelect
type ParticipantRow = typeof matchParticipants.$inferSelect

/** Everything one refresh writes: the account plus every match it saw (with all 10 players). */
export type ProfileWrite = {
  account: typeof riotAccounts.$inferInsert
  matches: {
    row: typeof matches.$inferInsert
    /** Stored ids for the same game under another id (an "opgg:" id now known by its Riot id). */
    replaces: string[]
    participants: Omit<typeof matchParticipants.$inferInsert, 'matchId'>[]
  }[]
  /** Other puuids this refresh's sources gave for the same Riot ID (op.gg's vs Riot's): rows stored under them move to `account.puuid`. */
  aliases?: string[]
  /** No source gave a season pool: build `account.championPool` from the stored ranked games once the matches are written. */
  derivePool?: boolean
}

/** Seasons of matches kept (current + previous; decided 2026-12-09). Older ones go on every save. */
export const KEEP_SEASONS = 2
/** Match rows returned with a profile. shortcut: one page; add paging when the history list pages server-side. */
const HISTORY = HISTORY_GAMES
/** A gap longer than this between games starts a new session. */
const SESSION_GAP_MS = 60 * 60_000

export const riotIdKey = (id: RiotId) => `${id.gameName}#${id.tagLine}`.toLowerCase()

/** LIKE pattern for a typed prefix: lower-cased like `riotIdKey`, with `\`, `%` and `_` escaped so they match literally. */
export const likePrefix = (prefix: string) => `${prefix.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`

/**
 * Stored profiles on one platform matching `query`: Riot ID prefix first, then fuzzy (pg_trgm word similarity
 * ≥ 0.6, so "shawzyy" finds "shawzzyy"), closest first, ties by most recent refresh.
 */
export async function searchProfiles(
  db: Db,
  platform: Platform,
  query: string,
  limit = 5,
): Promise<ProfileSuggestion[]> {
  const q = query.toLowerCase()
  const prefix = like(riotAccounts.riotIdKey, likePrefix(q))
  // shortcut: a generic prepared-statement plan may skip the prefix/trigram indexes; fine at this table size, re-check with real data.
  const rows = await db
    .select()
    .from(riotAccounts)
    .where(and(eq(riotAccounts.platform, platform), or(prefix, sql`${q} <% ${riotAccounts.riotIdKey}`)))
    .orderBy(desc(prefix), desc(sql`word_similarity(${q}, ${riotAccounts.riotIdKey})`), desc(riotAccounts.refreshedAt))
    .limit(Math.min(limit, 5))
  return rows.map((r) => ({
    platform: r.platform,
    gameName: r.gameName,
    tagLine: r.tagLine,
    profileIconId: r.profileIconId,
    summonerLevel: r.level,
    rank: r.rank && {
      tier: r.rank.tier,
      division: r.rank.division,
      lp: r.rank.lp,
      wins: r.rank.wins,
      losses: r.rank.losses,
    },
    refreshedAt: r.refreshedAt.toISOString(),
  }))
}

async function findAccount(db: Db, platform: Platform, riotId: RiotId) {
  const [row] = await db
    .select()
    .from(riotAccounts)
    .where(and(eq(riotAccounts.platform, platform), eq(riotAccounts.riotIdKey, riotIdKey(riotId))))
  return row
}

/** Stored matches for an account (by Riot ID), so a refresh can skip re-fetching them and dedupe by start time. `kit` = runes/spells stored, `tl` = timeline fields stored or not applicable (else Riot backfills them); `riot` = the owner's row came from Riot. */
export async function storedMatches(
  db: Db,
  platform: Platform,
  riotId: RiotId,
): Promise<{ id: string; startedAt: string; kit: boolean; tl: boolean; riot: boolean; owner: string }[]> {
  const account = await findAccount(db, platform, riotId)
  if (!account) return []
  const rows = await db
    .select({
      id: matches.id,
      startedAt: matches.startedAt,
      keystone: matchParticipants.keystone,
      skillOrder: matchParticipants.skillOrder,
      source: matchParticipants.source,
      queue: matches.queue,
      remake: matches.remake,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(eq(matchParticipants.puuid, account.puuid))
  return rows.map((r) => ({
    id: r.id,
    startedAt: r.startedAt.toISOString(),
    kit: r.keystone !== null,
    // Only a played Summoner's Rift game can have a skill order.
    tl: r.skillOrder !== null || r.remake || !isSummonersRiftQueue(r.queue),
    riot: r.source === 'riot',
    owner: account.puuid,
  }))
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type RankedGames = { solo: LpGameRow[]; flex: LpGameRow[] }

/**
 * The owner's season pool from stored Riot games: ranked Solo/Duo + Flex of `season` (remakes out), per champion + role read from
 * the stored rows. `stats` is null ("—"): rows carry no multikills, so honest full-season totals aren't possible.
 */
export async function seasonPool(db: Db | Tx, puuid: string, season: number): Promise<ChampionPoolEntry[]> {
  const games = sql<number>`count(*)::int`
  const rows = await db
    .select({
      championId: matchParticipants.championId,
      championName: sql<string>`max(${matchParticipants.championName})`,
      role: matchParticipants.role,
      queue: matches.queue,
      games,
      wins: sql<number>`(count(*) filter (where ${matchParticipants.win}))::int`,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(
      and(
        eq(matchParticipants.source, 'riot'),
        eq(matchParticipants.puuid, puuid),
        inArray(matches.queue, ['RANKED_SOLO', 'RANKED_FLEX']),
        eq(matches.remake, false),
        eq(matches.season, season),
        isNotNull(matchParticipants.role),
      ),
    )
    .groupBy(matchParticipants.championId, matchParticipants.role, matches.queue)
    .orderBy(desc(games))
  return rows.flatMap((r) =>
    r.role && (r.queue === 'RANKED_SOLO' || r.queue === 'RANKED_FLEX')
      ? [{ ...r, role: r.role, queue: r.queue, stats: null }]
      : [],
  )
}

/** The owner's ranked Solo/Flex games (remakes out) from `season` on, as LP line games. */
async function rankedGames(db: Db | Tx, puuid: string, season: number): Promise<RankedGames> {
  const rows = await db
    .select({ m: matches, p: matchParticipants })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(
      and(
        eq(matchParticipants.puuid, puuid),
        inArray(matches.queue, ['RANKED_SOLO', 'RANKED_FLEX']),
        eq(matches.remake, false),
        gte(matches.season, season),
      ),
    )
  const out: RankedGames = { solo: [], flex: [] }
  for (const { m, p } of rows)
    out[m.queue === 'RANKED_SOLO' ? 'solo' : 'flex'].push({
      matchId: m.id,
      championId: p.championId,
      championName: p.championName,
      role: p.role,
      result: p.win ? 'WIN' : 'LOSS',
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.cs,
      damage: p.damage,
      items: p.items,
      durationSec: m.durationSec,
      playedAt: m.startedAt.toISOString(),
      endedAt: new Date(m.startedAt.getTime() + m.durationSec * 1000),
    })
  return out
}

const reportsOf = (platform: Platform, key: string) =>
  and(eq(lpReports.platform, platform), eq(lpReports.riotIdKey, key))

/** `POST /lp-reports`: stores a desktop LP report unverified; the first report per game wins. */
export async function insertLpReport(db: Db, r: LpReport, now: Date): Promise<void> {
  await db
    .insert(lpReports)
    .values({
      platform: r.platform,
      riotIdKey: riotIdKey(r),
      matchId: `${r.platform}_${r.gameId}`,
      queue: r.queue,
      lpDelta: r.lpDelta,
      tier: r.tier,
      division: r.division,
      lp: r.lp,
      endedAt: new Date(r.endedAt),
      reportedAt: now,
    })
    .onConflictDoNothing()
}

/** Verifies or discards the player's pending LP reports against stored matches and snapshots (lp-history.ts). */
async function reconcileLpReports(tx: Tx, a: ProfileWrite['account'], season: number): Promise<void> {
  const where = reportsOf(a.platform, a.riotIdKey)
  const all = await tx.select().from(lpReports).where(where)
  if (!all.some((r) => !r.verified)) return
  const ids = all.map((r) => r.matchId)
  const stored = new Set(
    (await tx.select({ id: matches.id }).from(matches).where(inArray(matches.id, ids))).map((r) => r.id),
  )
  const snaps = await tx.select().from(rankHistory).where(eq(rankHistory.puuid, a.puuid))
  const games = await rankedGames(tx, a.puuid, season - 1)
  for (const [key, queue] of [
    ['solo', 'RANKED_SOLO_5x5'],
    ['flex', 'RANKED_FLEX_SR'],
  ] as const) {
    const { verify, discard } = reconcile(
      snaps.filter((s) => s.queue === queue),
      games[key],
      all.filter((r) => r.queue === queue),
      stored,
      a.refreshedAt,
    )
    if (verify.length)
      await tx
        .update(lpReports)
        .set({ verified: true })
        .where(and(where, inArray(lpReports.matchId, verify)))
    if (discard.length) await tx.delete(lpReports).where(and(where, inArray(lpReports.matchId, discard)))
  }
}

/** `excluded.<column>` of a participant column, for `ON CONFLICT DO UPDATE`. */
const incoming = (c: { name: string }) => sql.raw(`excluded."${c.name}"`)
const mp = matchParticipants
/** The stored value of the same player (match + champion + team, not slot: sources order slots differently) before this statement. */
const stored = (c: { name: string }, extra = '') =>
  sql.raw(
    `(select o."${c.name}" from match_participants o where o.match_id = excluded.match_id and o.champion_id = excluded.champion_id and o.team = excluded.team${extra} limit 1)`,
  )
/**
 * Participant upsert: profile fields are overwritten; the crawler's timeline fields (written by the Riot crawler, never by a
 * profile refresh) survive when the refresh brings none. A crawled game keeps its Riot puuids (lane_opponent_puuid is one)
 * except a stored profile's own, which the profile page looks the game up by.
 */
const keep = (c: AnyPgColumn) => sql`coalesce(${incoming(c)}, ${stored(c)})`
const participantUpsert = {
  puuid: sql`case when exists (select 1 from riot_accounts a where a.puuid = excluded.puuid) then excluded.puuid else coalesce(${stored(mp.puuid, " and o.source = 'riot'")}, excluded.puuid) end`,
  gameName: incoming(mp.gameName),
  tagLine: incoming(mp.tagLine),
  profileIconId: incoming(mp.profileIconId),
  championId: incoming(mp.championId),
  championName: incoming(mp.championName),
  team: incoming(mp.team),
  role: incoming(mp.role),
  win: incoming(mp.win),
  kills: incoming(mp.kills),
  deaths: incoming(mp.deaths),
  assists: incoming(mp.assists),
  cs: incoming(mp.cs),
  damage: incoming(mp.damage),
  gold: incoming(mp.gold),
  visionScore: incoming(mp.visionScore),
  items: incoming(mp.items),
  spells: incoming(mp.spells),
  keystone: incoming(mp.keystone),
  subStyle: incoming(mp.subStyle),
  placement: incoming(mp.placement),
  primaryStyle: keep(mp.primaryStyle),
  perks: keep(mp.perks),
  shards: keep(mp.shards),
  skillOrder: keep(mp.skillOrder),
  itemPurchases: keep(mp.itemPurchases),
  goldAt15: keep(mp.goldAt15),
  csAt15: keep(mp.csAt15),
  xpAt15: keep(mp.xpAt15),
  laneOpponentPuuid: keep(mp.laneOpponentPuuid),
  laneOpponentChampionId: keep(mp.laneOpponentChampionId),
  source: keep(mp.source),
}

export async function saveProfile(db: Db, w: ProfileWrite): Promise<void> {
  await db.transaction(async (tx) => {
    const a = { ...w.account }
    // A Riot ID can move to another account (name change); the old holder loses the lookup key.
    const [prior] = await tx
      .delete(riotAccounts)
      .where(
        and(
          eq(riotAccounts.platform, a.platform),
          eq(riotAccounts.riotIdKey, a.riotIdKey),
          ne(riotAccounts.puuid, a.puuid),
        ),
      )
      .returning({
        puuid: riotAccounts.puuid,
        lastSeasonRank: riotAccounts.lastSeasonRank,
        lastSeasonFlexRank: riotAccounts.lastSeasonFlexRank,
      })
    // Only a confirmed alias may carry a saved rank across a change of puuid. Explicit null still clears it.
    if (prior && w.aliases?.includes(prior.puuid)) {
      if (a.lastSeasonRank === undefined) a.lastSeasonRank = prior.lastSeasonRank
      if (a.lastSeasonFlexRank === undefined) a.lastSeasonFlexRank = prior.lastSeasonFlexRank
    }
    // Same player under another puuid (op.gg's vs Riot's, either way): their rows follow the account. Keyed by the profile's
    // puuid: participants, rank snapshots, squad members, favourites. Not by LCU / crawler puuids: user_riot_links* (desktop), crawl_players.
    const wanted = (w.aliases ?? []).filter((x) => x !== a.puuid)
    // A stored account with another Riot ID is a different player (a renamed or taken name): leave its rows alone.
    const foreign = wanted.length
      ? await tx
          .select({ puuid: riotAccounts.puuid })
          .from(riotAccounts)
          .where(
            and(
              inArray(riotAccounts.puuid, wanted),
              or(ne(riotAccounts.platform, a.platform), ne(riotAccounts.riotIdKey, a.riotIdKey)),
            ),
          )
      : []
    const aliases = wanted.filter((x) => !foreign.some((f) => f.puuid === x))
    if (aliases.length) {
      await tx.delete(riotAccounts).where(inArray(riotAccounts.puuid, aliases))
      await tx.update(matchParticipants).set({ puuid: a.puuid }).where(inArray(matchParticipants.puuid, aliases))
      // rank_history's key is (puuid, queue, takenAt): a snapshot the new puuid already has at that instant wins.
      await tx
        .delete(rankHistory)
        .where(
          and(
            inArray(rankHistory.puuid, aliases),
            sql`exists (select 1 from rank_history r where r.puuid = ${a.puuid} and r.queue = rank_history.queue and r.taken_at = rank_history.taken_at)`,
          ),
        )
      await tx.update(rankHistory).set({ puuid: a.puuid }).where(inArray(rankHistory.puuid, aliases))
      await tx.update(squadMembers).set({ puuid: a.puuid }).where(inArray(squadMembers.puuid, aliases))
      await tx.update(favourites).set({ puuid: a.puuid }).where(inArray(favourites.puuid, aliases))
    }
    await tx.insert(riotAccounts).values(a).onConflictDoUpdate({ target: riotAccounts.puuid, set: a })
    for (const written of w.matches) {
      // An op.gg-only game the crawler already stored under its Riot id lands on that row (no duplicate); its crawler fields survive.
      const same = written.row.id.startsWith('opgg:')
        ? (await sameGameIds(tx, { ...written.row, players: written.participants }, 'riot'))[0]
        : undefined
      const m = same
        ? {
            ...written,
            row: { ...written.row, id: same },
            replaces: [...written.replaces.filter((x) => x !== same), written.row.id],
          }
        : written
      if (m.replaces.length) await tx.delete(matches).where(inArray(matches.id, m.replaces))
      await tx.insert(matches).values(m.row).onConflictDoUpdate({ target: matches.id, set: m.row })
      await tx
        .insert(matchParticipants)
        .values(m.participants.map((p) => ({ ...p, matchId: m.row.id })))
        .onConflictDoUpdate({ target: [matchParticipants.matchId, matchParticipants.slot], set: participantUpsert })
      // A refresh always lists all 10; drop slots a shorter list no longer has.
      await tx
        .delete(matchParticipants)
        .where(and(eq(matchParticipants.matchId, m.row.id), gte(matchParticipants.slot, m.participants.length)))
    }
    const [{ season } = { season: null }] = await tx
      .select({ season: sql<number | null>`max(${matches.season})` })
      .from(matches)
    if (w.derivePool && season !== null)
      await tx
        .update(riotAccounts)
        .set({ championPool: await seasonPool(tx, a.puuid, season) })
        .where(eq(riotAccounts.puuid, a.puuid))
    // Season card: per queue, a rank snapshot only when the rank or record changed (or a new season began).
    for (const rank of [a.rank, a.flexRank]) {
      if (!rank || season === null) continue
      const { queue, ...r } = rank
      const [last] = await tx
        .select()
        .from(rankHistory)
        .where(and(eq(rankHistory.puuid, a.puuid), eq(rankHistory.queue, queue)))
        .orderBy(desc(rankHistory.takenAt))
        .limit(1)
      const same =
        last &&
        last.season === season &&
        last.tier === r.tier &&
        last.division === r.division &&
        last.lp === r.lp &&
        last.wins === r.wins &&
        last.losses === r.losses
      if (!same) await tx.insert(rankHistory).values({ puuid: a.puuid, queue, season, takenAt: a.refreshedAt, ...r })
    }
    if (season !== null) await reconcileLpReports(tx, a, season)
    // Retention: current + previous season across the whole table (participants cascade).
    if (season !== null) {
      await tx.delete(matches).where(lt(matches.season, season - (KEEP_SEASONS - 1)))
      await tx.delete(rankHistory).where(lt(rankHistory.season, season - (KEEP_SEASONS - 1)))
      // LP reports go with their match; pending ones whose match never landed go after a week.
      await tx
        .delete(lpReports)
        .where(
          or(
            and(
              eq(lpReports.verified, true),
              notInArray(lpReports.matchId, tx.select({ id: matches.id }).from(matches)),
            ),
            lt(lpReports.reportedAt, new Date(a.refreshedAt.getTime() - LP_REPORT_PENDING_MS)),
          ),
        )
    }
  })
}

export async function getProfile(
  db: Db,
  platform: Platform,
  riotId: RiotId,
  now = new Date(),
): Promise<Profile | null> {
  const account = await findAccount(db, platform, riotId)
  if (!account) return null
  const mine = await db
    .select({ m: matches, p: matchParticipants })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(eq(matchParticipants.puuid, account.puuid))
    .orderBy(desc(matches.startedAt))
    .limit(HISTORY)
  // Analytics (Insights, Win Levers, header summary) read up to HISTORY Summoner's Rift games only,
  // so non-SR queues neither pollute nor starve SR analytics when a player plays mostly ARAM/rotating modes.
  const srMine =
    mine.length === HISTORY && mine.some((r) => !isSummonersRiftQueue(r.m.queue))
      ? await db
          .select({ m: matches, p: matchParticipants })
          .from(matchParticipants)
          .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
          .where(and(eq(matchParticipants.puuid, account.puuid), inArray(matches.queue, [...SUMMONERS_RIFT_QUEUES])))
          .orderBy(desc(matches.startedAt))
          .limit(HISTORY)
      : mine.filter((r) => isSummonersRiftQueue(r.m.queue))
  const matchIds = [...new Set([...mine.map((r) => r.m.id), ...srMine.map((r) => r.m.id)])]
  const everyone = matchIds.length
    ? await db.select().from(matchParticipants).where(inArray(matchParticipants.matchId, matchIds))
    : []
  const history = await db.select().from(rankHistory).where(eq(rankHistory.puuid, account.puuid))
  // Ranked tab: this season's ranked games and the player's verified desktop LP reports.
  const season = history.length ? Math.max(...history.map((h) => h.season)) : null
  const lp = {
    games: season === null ? { solo: [], flex: [] } : await rankedGames(db, account.puuid, season),
    verified: new Map(
      (
        await db
          .select()
          .from(lpReports)
          .where(and(reportsOf(account.platform, account.riotIdKey), eq(lpReports.verified, true)))
      ).map((r) => [r.matchId, r]),
    ),
  }
  // Encounters read every stored game (not the HISTORY window): the owner's rows joined to the other 9 players.
  const other = alias(matchParticipants, 'other')
  const met = await db
    .select({
      matchId: matches.id,
      startedAt: matches.startedAt,
      queue: matches.queue,
      remake: matches.remake,
      ownerTeam: matchParticipants.team,
      ownerWin: matchParticipants.win,
      rank: riotAccounts.rank,
      p: {
        puuid: other.puuid,
        gameName: other.gameName,
        tagLine: other.tagLine,
        // Rows stored before icons were kept fall back to the player's own stored profile, when there is one.
        profileIconId: sql<number | null>`coalesce(${other.profileIconId}, ${riotAccounts.profileIconId})`,
        championId: other.championId,
        championName: other.championName,
        team: other.team,
      },
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(other, and(eq(other.matchId, matchParticipants.matchId), ne(other.slot, matchParticipants.slot)))
    .leftJoin(riotAccounts, eq(riotAccounts.puuid, other.puuid))
    .where(eq(matchParticipants.puuid, account.puuid))
  // Match history header: every stored game, not just the HISTORY rows the list shows.
  const record = await db
    .select({
      queue: matches.queue,
      championId: matchParticipants.championId,
      games: sql<number>`count(*)::int`,
      wins: sql<number>`count(*) filter (where not ${matches.remake} and ${matchParticipants.win})::int`,
      losses: sql<number>`count(*) filter (where not ${matches.remake} and not ${matchParticipants.win})::int`,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(eq(matchParticipants.puuid, account.puuid))
    .groupBy(matches.queue, matchParticipants.championId)
  return toProfile(account, mine, everyone, now, history, met, srMine, lp, record)
}

/** Builds the API profile from stored rows. Pure, so the derived fields are unit-tested without a database. */
export function toProfile(
  account: AccountRow,
  mine: { m: MatchRow; p: ParticipantRow }[],
  everyone: ParticipantRow[],
  now: Date,
  history: SnapshotRow[] = [],
  met: EncounterRow[] = [],
  srMine?: { m: MatchRow; p: ParticipantRow }[],
  lp: { games: RankedGames; verified: ReadonlyMap<string, LpReportRow> } = {
    games: { solo: [], flex: [] },
    verified: new Map(),
  },
  historyRecord: HistoryRecord[] = [],
): Profile {
  const byMatch = Map.groupBy(everyone, (p) => p.matchId)
  const srRows = (srMine ?? mine).filter((r) => isSummonersRiftQueue(r.m.queue))
  const allSession = sessionGames(mine.map((r) => r.m))
  const srSession = sessionGames(srRows.map((r) => r.m))
  const toGame = ({ m, p }: { m: MatchRow; p: ParticipantRow }, session: Map<string, number>): LeverGame => {
    const participants = byMatch.get(m.id)
    // Role-less modes (ARAM, URF, rotating) have no lane opponent: never pair two null-role enemies.
    const opp = p.role !== null ? participants?.find((x) => x.team !== p.team && x.role === p.role) : undefined
    const teammates = participants?.filter((x) => x.team === p.team) ?? []
    const teamKills = teammates.length ? teammates.reduce((s, x) => s + x.kills, 0) : undefined
    const teamDamage = teammates.length ? teammates.reduce((s, x) => s + x.damage, 0) : undefined
    const teamGold = teammates.length ? teammates.reduce((s, x) => s + x.gold, 0) : undefined
    return {
      id: m.id,
      queue: m.queue,
      championId: p.championId,
      championName: p.championName,
      role: p.role,
      result: m.remake ? 'REMAKE' : p.win ? 'WIN' : 'LOSS',
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.cs,
      damage: p.damage,
      gold: p.gold,
      ...(teamKills !== undefined && { teamKills }),
      ...(teamDamage !== undefined && { teamDamage }),
      ...(teamGold !== undefined && { teamGold }),
      visionScore: p.visionScore,
      durationSec: m.durationSec,
      playedAt: m.startedAt.toISOString(),
      laneOpponentId: opp?.championId ?? null,
      laneOpponentName: opp?.championName ?? '',
      teamFirstDragon: m.firstDragon === null ? null : m.firstDragon === p.team,
      items: p.items,
      spells: p.spells,
      keystone: p.keystone,
      subStyle: p.subStyle,
      placement: p.placement,
      award: participants && teamAward(p, participants, m.winningTeam, m.remake),
      sessionGame: session.get(m.id) ?? 1,
      side: p.team,
      patch: m.patch,
    }
  }
  const srGames = srRows.map((r) => toGame(r, srSession))
  const summaries: MatchSummary[] = mine.map((r) => {
    const {
      side: _,
      patch: __,
      gold: ___,
      teamKills: ____,
      teamDamage: _____,
      teamGold: ______,
      ...g
    } = toGame(r, isSummonersRiftQueue(r.m.queue) ? srSession : allSession)
    return g
  })
  const stats = insights(srGames)
  const byQueue = insightsByQueue(srGames)
  return {
    puuid: account.puuid,
    riotId: { gameName: account.gameName, tagLine: account.tagLine },
    platform: account.platform,
    level: account.level,
    profileIconId: account.profileIconId,
    rank: account.rank ?? null,
    flexRank: account.flexRank ?? null,
    championPool: account.championPool,
    levers: winLevers(srGames),
    insights: stats,
    ...(byQueue && { insightsByQueue: byQueue }),
    summary: summaryLine(stats, account.championPool),
    season: seasonCard(
      account.rank ?? null,
      history.filter((h) => h.queue === 'RANKED_SOLO_5x5'),
      account.lastSeasonRank ?? null,
    ),
    flexSeason: seasonCard(
      account.flexRank ?? null,
      history.filter((h) => h.queue === 'RANKED_FLEX_SR'),
      account.lastSeasonFlexRank ?? null,
    ),
    lpHistory: {
      solo: lpHistory(
        history.filter((h) => h.queue === 'RANKED_SOLO_5x5'),
        lp.games.solo,
        lp.verified,
      ),
      flex: lpHistory(
        history.filter((h) => h.queue === 'RANKED_FLEX_SR'),
        lp.games.flex,
        lp.verified,
      ),
    } satisfies LpHistory,
    encounters: encounters(account.puuid, met),
    duos: duoPartners(account.puuid, met),
    matches: summaries,
    historyRecord,
    refreshedAt: account.refreshedAt.toISOString(),
    asOf: now.toISOString(),
    synthetic: false,
  }
}

const SR_SLICE_KEYS: SrQueueSliceKey[] = ['RANKED_SOLO', 'RANKED_FLEX', 'NORMAL', 'CLASH']

/** Per-SR-queue Insights + Levers slices when 2+ SR queue groups have decided games. */
function insightsByQueue(srGames: LeverGame[]): Partial<Record<SrQueueSliceKey, InsightsQueueSlice>> | undefined {
  const decided = srGames.filter((g) => g.result !== 'REMAKE')
  const groups = new Map<SrQueueSliceKey, LeverGame[]>()
  for (const g of decided) {
    const key = queueFilterOf(g.queue) as SrQueueSliceKey
    if (!SR_SLICE_KEYS.includes(key)) continue
    const list = groups.get(key)
    if (list) list.push(g)
    else groups.set(key, [g])
  }
  if (groups.size < 2) return undefined
  const out: Partial<Record<SrQueueSliceKey, InsightsQueueSlice>> = {}
  for (const key of SR_SLICE_KEYS) {
    const gs = groups.get(key)
    if (gs && gs.length > 0) out[key] = { insights: insights(gs), levers: winLevers(gs) }
  }
  return out
}

/** 1-based game number within its session; sessions split on a gap over SESSION_GAP_MS. */
function sessionGames(ms: MatchRow[]): Map<string, number> {
  const out = new Map<string, number>()
  const asc = [...ms].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
  let n = 0
  let lastEnd = -Infinity
  for (const m of asc) {
    n = m.startedAt.getTime() - lastEnd > SESSION_GAP_MS ? 1 : n + 1
    lastEnd = m.startedAt.getTime() + m.durationSec * 1000
    out.set(m.id, n)
  }
  return out
}

/** 10-player detail for a match the account played in. */
export async function getMatchDetail(
  db: Db,
  platform: Platform,
  riotId: RiotId,
  matchId: string,
): Promise<MatchDetail | null> {
  const account = await findAccount(db, platform, riotId)
  if (!account) return null
  const [m] = await db.select().from(matches).where(eq(matches.id, matchId))
  if (!m) return null
  const ps = await db
    .select()
    .from(matchParticipants)
    .where(eq(matchParticipants.matchId, matchId))
    .orderBy(matchParticipants.slot)
  if (!ps.some((p) => p.puuid === account.puuid)) return null
  return {
    id: m.id,
    winningTeam: m.winningTeam,
    durationSec: m.durationSec,
    participants: ps.map((p) => ({
      gameName: p.gameName,
      tagLine: p.tagLine,
      championId: p.championId,
      championName: p.championName,
      team: p.team,
      role: p.role,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.cs,
      damage: p.damage,
      gold: p.gold,
      visionScore: p.visionScore,
      items: p.items,
      spells: p.spells,
      keystone: p.keystone,
      subStyle: p.subStyle,
      placement: p.placement,
      award: teamAward(p, ps, m.winningTeam, m.remake),
      isPlayer: p.puuid === account.puuid,
    })),
  }
}
