// Stored data for the live game page (SPEC §3.1): each player's own record on their champion, and champion role shares.
import type { Role } from '@towerdive/shared'
import { and, count, eq, inArray, max, sql, sum } from 'drizzle-orm'
import type { Db } from './index.ts'
import { matches, matchParticipants, riotAccounts, tierStats } from './schema.ts'

const RANKED = ['RANKED_SOLO', 'RANKED_FLEX', 'RANKED_5S'] as const
export type LiveRecord = { games: number; wins: number; roles: Partial<Record<Role, number>> }

/**
 * Ranked Solo/Duo, Flex + 5s games on the given champion this season (newest stored season, no remakes), per puuid.
 * A puuid without a towerdive profile maps to null.
 */
export async function liveRecords(
  db: Db,
  players: { puuid: string; championId: string }[],
): Promise<Map<string, LiveRecord | null>> {
  const out = new Map<string, LiveRecord | null>(players.map((p) => [p.puuid, null]))
  if (!players.length) return out
  const puuids = players.map((p) => p.puuid)
  const known = await db
    .select({ puuid: riotAccounts.puuid })
    .from(riotAccounts)
    .where(inArray(riotAccounts.puuid, puuids))
  if (!known.length) return out
  const [s] = await db.select({ season: max(matches.season) }).from(matches)
  const rows = s?.season
    ? await db
        .select({
          puuid: matchParticipants.puuid,
          championId: matchParticipants.championId,
          role: matchParticipants.role,
          games: count(),
          wins: sum(sql<number>`case when ${matchParticipants.win} then 1 else 0 end`),
        })
        .from(matchParticipants)
        .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
        .where(
          and(
            inArray(
              matchParticipants.puuid,
              known.map((k) => k.puuid),
            ),
            eq(matches.season, s.season),
            eq(matches.remake, false),
            inArray(matches.queue, [...RANKED]),
          ),
        )
        .groupBy(matchParticipants.puuid, matchParticipants.championId, matchParticipants.role)
    : []
  for (const k of known) {
    const champ = players.find((p) => p.puuid === k.puuid)?.championId
    const record: LiveRecord = { games: 0, wins: 0, roles: {} }
    for (const row of rows) {
      if (row.puuid !== k.puuid || row.championId !== champ) continue
      record.games += row.games
      record.wins += Number(row.wins)
      if (row.role) record.roles[row.role] = row.games
    }
    out.set(k.puuid, record)
  }
  return out
}

/** Games per role for each champion key (Emerald+, global, every stored patch), for guessing live game roles. */
export async function championRoleGames(db: Db, keys: number[]): Promise<Map<number, Partial<Record<Role, number>>>> {
  const out = new Map<number, Partial<Record<Role, number>>>()
  if (!keys.length) return out
  const rows = await db
    .select({ key: tierStats.championKey, role: tierStats.role, games: sum(tierStats.games) })
    .from(tierStats)
    .where(
      and(inArray(tierStats.championKey, keys), eq(tierStats.bracket, 'EMERALD_PLUS'), eq(tierStats.region, 'GLOBAL')),
    )
    .groupBy(tierStats.championKey, tierStats.role)
  for (const r of rows) out.set(r.key, { ...out.get(r.key), [r.role]: Number(r.games ?? 0) })
  return out
}
