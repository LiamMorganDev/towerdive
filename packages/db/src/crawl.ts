// Riot crawler storage (docs/DATA_SOURCES.md): ladder sample, sampling, derived match rows, retention.
import type { Platform, RankSnapshot } from '@towerdive/shared'
import { and, eq, inArray, like, notExists, notInArray, notLike, type SQL, sql } from 'drizzle-orm'
import { KEEP_PATCHES } from './builds.ts'
import type { Db } from './index.ts'
import { crawlPlayers, matches, matchParticipants, riotAccounts } from './schema.ts'
import { comparePatch } from './tiers.ts'

type Tier = RankSnapshot['tier']
export type LadderPlayer = { puuid: string; tier: Tier; division: RankSnapshot['division'] | null }
export type SampledPlayer = {
  platform: Platform
  puuid: string
  tier: Tier
  matchCursor: Date | null
  lastCrawledAt: Date | null
}
/** One crawled game, ready to store: the match row (no `crawled` / `tierBracket`, set here) + all 10 participants. */
export type CrawledMatch = {
  row: Omit<typeof matches.$inferInsert, 'crawled' | 'crawledAt' | 'tierBracket'>
  tier: Tier
  participants: Omit<typeof matchParticipants.$inferInsert, 'matchId'>[]
}

/** Sources' start times for one game differ by < 1 s (same window as profiles/merge.ts). */
const SAME_GAME_MS = 60_000
const CHUNK = 2000

/** Upserts one platform's ladder snapshot; `seenAt` marks everyone the sync listed (all-or-nothing, one transaction). */
export async function upsertLadder(db: Db, platform: Platform, players: LadderPlayer[], seenAt: Date): Promise<void> {
  await db.transaction(async (tx) => {
    for (let i = 0; i < players.length; i += CHUNK)
      await tx
        .insert(crawlPlayers)
        .values(players.slice(i, i + CHUNK).map((p) => ({ platform, ...p, ladderSeenAt: seenAt })))
        .onConflictDoUpdate({
          target: [crawlPlayers.platform, crawlPlayers.puuid],
          set: {
            tier: sql`excluded.tier`,
            division: sql`excluded.division`,
            ladderSeenAt: sql`excluded.ladder_seen_at`,
          },
        })
  })
}

/**
 * Per tier, the `perTier` least recently crawled players (never crawled first) among those the platform's latest ladder
 * sync listed: older rows fell off the ladder and are never sampled (and never deleted).
 */
export async function sampleCrawlPlayers(
  db: Db,
  platform: Platform,
  tiers: Tier[],
  perTier: number,
): Promise<SampledPlayer[]> {
  const latest = sql`(select max(${crawlPlayers.ladderSeenAt}) from ${crawlPlayers} where ${crawlPlayers.platform} = ${platform})`
  const out: SampledPlayer[] = []
  for (const tier of tiers)
    out.push(
      ...(await db
        .select({
          platform: crawlPlayers.platform,
          puuid: crawlPlayers.puuid,
          tier: crawlPlayers.tier,
          matchCursor: crawlPlayers.matchCursor,
          lastCrawledAt: crawlPlayers.lastCrawledAt,
        })
        .from(crawlPlayers)
        .where(
          and(eq(crawlPlayers.platform, platform), eq(crawlPlayers.tier, tier), eq(crawlPlayers.ladderSeenAt, latest)),
        )
        .orderBy(sql`${crawlPlayers.lastCrawledAt} asc nulls first`)
        .limit(perTier)),
    )
  return out
}

/** Marks a player crawled; `cursor` (newest ingested game start) only ever moves forward. */
export async function markCrawled(db: Db, platform: Platform, puuid: string, now: Date, cursor: Date | null) {
  await db
    .update(crawlPlayers)
    .set({
      lastCrawledAt: now,
      matchCursor: cursor
        ? sql`greatest(${crawlPlayers.matchCursor}, ${cursor.toISOString()}::timestamptz)`
        : crawlPlayers.matchCursor,
    })
    .where(and(eq(crawlPlayers.platform, platform), eq(crawlPlayers.puuid, puuid)))
}

/** Which of these match ids are stored (any source), with their start times. */
export async function storedMatchStarts(db: Db, ids: string[]): Promise<Map<string, Date>> {
  if (!ids.length) return new Map()
  const rows = await db
    .select({ id: matches.id, startedAt: matches.startedAt })
    .from(matches)
    .where(inArray(matches.id, ids))
  return new Map(rows.map((r) => [r.id, r.startedAt]))
}

/** Whether the platform has any ladder snapshot yet (the first sync runs at once only when it hasn't). */
export async function hasCrawlPlayers(db: Db, platform: Platform): Promise<boolean> {
  const [row] = await db.select({ one: sql`1` }).from(crawlPlayers).where(eq(crawlPlayers.platform, platform)).limit(1)
  return !!row
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
const nameKey = sql<string>`lower(${matchParticipants.gameName} || '#' || ${matchParticipants.tagLine})`

/**
 * Stored ids of the same game under the other id scheme: `opgg:` copies (kind 'opgg') or Riot-id copies (kind 'riot'), same
 * platform, start within a minute, sharing at least one Riot ID. Served by `matches_platform_started`.
 */
export async function sameGameIds(
  db: Db | Tx,
  game: { platform: Platform; startedAt: Date; players: { gameName: string; tagLine: string }[] },
  kind: 'opgg' | 'riot',
): Promise<string[]> {
  const names = game.players.filter((p) => p.gameName).map((p) => `${p.gameName}#${p.tagLine}`.toLowerCase())
  if (!names.length) return []
  const t = game.startedAt.getTime()
  const rows = await db
    .selectDistinct({ id: matches.id })
    .from(matches)
    .innerJoin(matchParticipants, eq(matchParticipants.matchId, matches.id))
    .where(
      and(
        kind === 'opgg' ? like(matches.id, 'opgg:%') : notLike(matches.id, 'opgg:%'),
        eq(matches.platform, game.platform),
        sql`${matches.startedAt} between ${new Date(t - SAME_GAME_MS).toISOString()}::timestamptz and ${new Date(t + SAME_GAME_MS).toISOString()}::timestamptz`,
        inArray(nameKey, names),
      ),
    )
  return rows.map((r) => r.id)
}

/**
 * Stores a crawled game. A stored `opgg:` row for the same game is replaced: the Riot id and fields win. A profile owner's
 * puuid on the old row (op.gg's, not ours) is carried onto the new row so their profile history still finds the game.
 * False (nothing written) when the Riot id is already stored, also when another worker stored it a moment ago.
 */
export async function saveCrawledMatch(db: Db, m: CrawledMatch, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(matches)
      .values({ ...m.row, tierBracket: m.tier, crawled: true, crawledAt: now })
      .onConflictDoNothing()
      .returning({ id: matches.id })
    if (!inserted.length) return false
    const dupes = await sameGameIds(tx, { ...m.row, players: m.participants }, 'opgg')
    const owners = dupes.length
      ? await tx
          .select({
            team: matchParticipants.team,
            championId: matchParticipants.championId,
            puuid: matchParticipants.puuid,
          })
          .from(matchParticipants)
          .innerJoin(riotAccounts, eq(riotAccounts.puuid, matchParticipants.puuid))
          .where(inArray(matchParticipants.matchId, dupes))
      : []
    if (dupes.length) await tx.delete(matches).where(inArray(matches.id, dupes))
    await tx.insert(matchParticipants).values(
      m.participants.map((p) => ({
        ...p,
        matchId: m.row.id,
        puuid: owners.find((o) => o.team === p.team && o.championId === p.championId)?.puuid ?? p.puuid,
      })),
    )
    return true
  })
}

/** Games deleted per statement: keeps each transaction (and the cascade to participants) small. */
const PRUNE_BATCH = 5000

/**
 * Retention: crawled matches (participants cascade) whose patch is not one of the newest KEEP_PATCHES patches among crawled
 * rows, numerically ("16.9" < "16.24"). The kept set comes from our own rows, not Data Dragon, so a patch live in game but not
 * yet in Data Dragon is never pruned. A match any stored profile's puuid played in stays: the profile page reads it by puuid.
 * `scope` narrows both the kept-patch lookup and the delete (tests only; production prunes everything).
 */
export async function pruneCrawled(db: Db, scope?: SQL): Promise<{ kept: string[]; deleted: number }> {
  const crawled = and(eq(matches.crawled, true), scope)
  const patches = (await db.selectDistinct({ patch: matches.patch }).from(matches).where(crawled)).map((r) => r.patch)
  const kept = patches.sort((a, b) => comparePatch(b, a)).slice(0, KEEP_PATCHES)
  if (!kept.length) return { kept, deleted: 0 }
  const referenced = db
    .select({ one: sql`1` })
    .from(matchParticipants)
    .innerJoin(riotAccounts, eq(riotAccounts.puuid, matchParticipants.puuid))
    .where(eq(matchParticipants.matchId, matches.id))
  const stale = and(crawled, notInArray(matches.patch, kept), notExists(referenced))
  let deleted = 0
  for (;;) {
    const ids = (await db.select({ id: matches.id }).from(matches).where(stale).limit(PRUNE_BATCH)).map((r) => r.id)
    if (!ids.length) break
    await db.delete(matches).where(inArray(matches.id, ids))
    deleted += ids.length
    if (ids.length < PRUNE_BATCH) break
  }
  return { kept, deleted }
}
