import type { Encounter, Encounters, PastRank, Queue, Team } from '@towerdive/shared'
import type { matchParticipants } from './schema.ts'

type ParticipantRow = typeof matchParticipants.$inferSelect

/** One other player in one of the owner's stored games. */
export type EncounterRow = {
  matchId: string
  startedAt: Date
  queue: Queue
  remake: boolean
  ownerTeam: Team
  ownerWin: boolean
  /** The player's Solo/Duo rank when they have a stored towerdive profile. */
  rank?: PastRank | null
  p: Pick<ParticipantRow, 'puuid' | 'gameName' | 'tagLine' | 'profileIconId' | 'championId' | 'championName' | 'team'>
}

/** Players needed on a list, and its cap. */
const MIN_GAMES = 2
const CAP = 50

export const nameKey = (p: EncounterRow['p']) => `${p.gameName}#${p.tagLine}`.toLowerCase()
const byGamesThenRecent = (a: Encounter, b: Encounter) => b.games - a.games || b.lastSeen.localeCompare(a.lastSeen)

/**
 * Encounters tab (SPEC §3.1): every other player across the owner's stored games, keyed by puuid, or by lowercased
 * Riot ID when the row has none (u.gg-only); a null-puuid row joins the puuid player with the same name. Records are
 * the owner's: against-win = the owner won. Remakes count as meetings, not in W–L.
 */
export function encounters(ownerPuuid: string, rows: EncounterRow[]): Encounters {
  const others = rows.filter((r) => r.p.puuid !== ownerPuuid)
  const puuidByName = new Map<string, string>()
  for (const r of others) if (r.p.puuid) puuidByName.set(nameKey(r.p), r.p.puuid)

  const players = new Map<
    string,
    Encounter & { newest: number; iconAt: number; champs: Map<string, Encounter['champions'][number]> }
  >()
  for (const r of others) {
    const puuid = r.p.puuid ?? puuidByName.get(nameKey(r.p)) ?? null
    const key = puuid ?? `name:${nameKey(r.p)}`
    let e = players.get(key)
    if (!e) {
      e = {
        puuid,
        riotId: { gameName: r.p.gameName, tagLine: r.p.tagLine },
        profileIconId: null,
        rank: null,
        games: 0,
        iconAt: -Infinity,
        withGames: 0,
        againstGames: 0,
        remakes: 0,
        with: { wins: 0, losses: 0 },
        against: { wins: 0, losses: 0 },
        lastSeen: r.startedAt.toISOString(),
        champions: [],
        newest: -Infinity,
        champs: new Map(),
      }
      players.set(key, e)
    }
    const t = r.startedAt.getTime()
    if (r.rank) e.rank = { tier: r.rank.tier, division: r.rank.division, lp: r.rank.lp }
    if (r.p.profileIconId !== null && t > e.iconAt) {
      e.iconAt = t
      e.profileIconId = r.p.profileIconId
    }
    if (t > e.newest) {
      e.newest = t
      e.riotId = { gameName: r.p.gameName, tagLine: r.p.tagLine }
      e.lastSeen = r.startedAt.toISOString()
    }
    e.games++
    const same = r.p.team === r.ownerTeam
    if (same) e.withGames++
    else e.againstGames++
    if (r.remake) e.remakes++
    else e[same ? 'with' : 'against'][r.ownerWin ? 'wins' : 'losses']++
    const c = e.champs.get(r.p.championId) ?? { championId: r.p.championId, championName: r.p.championName, games: 0 }
    c.games++
    e.champs.set(r.p.championId, c)
  }

  const all = [...players.values()]
    .map(
      ({ newest: _, iconAt: __, champs, ...e }): Encounter => ({
        ...e,
        champions: [...champs.values()].sort((a, b) => b.games - a.games),
      }),
    )
    .filter((e) => e.games >= MIN_GAMES)
    .sort(byGamesThenRecent)
  const keep = new Set([
    ...all.slice(0, CAP),
    ...all.filter((e) => e.withGames >= MIN_GAMES).slice(0, CAP),
    ...all.filter((e) => e.againstGames >= MIN_GAMES).slice(0, CAP),
  ])
  return {
    games: new Set(rows.map((r) => r.matchId)).size,
    total: all.length,
    players: all.filter((e) => keep.has(e)),
  }
}
