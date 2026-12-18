// Live game check (SPEC §3.1): spectator-v5, then ranks, stored records and mastery for the live page.
import type { LiveRecord } from '@towerdive/db'
import type { RiotClient, RiotLiveParticipant, Platform as RiotPlatform } from '@towerdive/riot'
import type { LiveGame, LiveJob, LiveParticipant, LiveStatus, Platform, Rank, RiotId, Role } from '@towerdive/shared'
import type { ChampionLookup } from '../profiles/merge.ts'
import { soloRank } from '../profiles/rank.ts'
import { PlayerNotFound } from '../profiles/refresh.ts'
import { guessRoles } from './roles.ts'

export type LiveDeps = {
  riot: RiotClient
  champions: () => Promise<ChampionLookup>
  /** Stored account puuid for a Riot ID (Riot's, or op.gg's until a Riot refresh switched it): the key stored records use. */
  findPuuid: (platform: Platform, riotId: RiotId) => Promise<string | null>
  /** Our key's puuid per platform + Riot ID, kept between polls (LIVE_PUUID_TTL_SEC). */
  puuids?:
    | {
        get(platform: Platform, riotId: RiotId): Promise<string | null>
        set(platform: Platform, riotId: RiotId, puuid: string): Promise<unknown>
      }
    | undefined
  records: (players: { puuid: string; championId: string }[]) => Promise<Map<string, LiveRecord | null>>
  roleGames: (keys: number[]) => Promise<Map<number, Partial<Record<Role, number>>>>
  now?: () => Date
}

const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const team = (id: number) => (id === 100 ? 'BLUE' : 'RED')

/** "Name#TAG" → parts; the tag is after the last "#". */
function parseRiotId(s: string | null | undefined) {
  const i = s?.lastIndexOf('#') ?? -1
  return s && i > 0 ? { gameName: s.slice(0, i), tagLine: s.slice(i + 1) } : null
}
const isHidden = (p: RiotLiveParticipant) => !p.puuid || !parseRiotId(p.riotId)

export async function checkLive(job: LiveJob, deps: LiveDeps): Promise<LiveStatus> {
  const { platform, riotId, full } = job
  const p = platform.toLowerCase() as RiotPlatform
  const checkedAt = (deps.now?.() ?? new Date()).toISOString()
  // Our own key's puuid: Riot encrypts puuids per key, so the stored (scraped) one gets a 400 from spectator.
  // Cached between polls so they skip account-v1; a cached puuid spectator rejects (key changed…) gets a fresh lookup.
  const cached = await deps.puuids?.get(platform, riotId).catch(() => null)
  let puuid = cached
  let g = cached ? await deps.riot.activeGame(p, cached).catch(() => undefined) : undefined
  if (g === undefined) {
    puuid = (await deps.riot.accountByRiotId(p, riotId.gameName, riotId.tagLine))?.puuid
    if (!puuid) throw new PlayerNotFound(`not found: ${riotId.gameName}#${riotId.tagLine}`)
    if (puuid !== cached) await deps.puuids?.set(platform, riotId, puuid).catch(() => undefined)
    g = await deps.riot.activeGame(p, puuid)
  }
  if (!g) return { inGame: false, checkedAt }

  const champ = await deps.champions()
  const me = g.participants.find((x) => x.puuid === puuid)
  const startedAt = g.gameStartTime > 0 ? new Date(g.gameStartTime).toISOString() : null
  const queueId = g.gameQueueConfigId ?? null
  const status = {
    inGame: true as const,
    checkedAt,
    queueId,
    startedAt,
    championKey: me?.championId ?? 0,
    championName: me ? champ(me.championId).name : 'Unknown champion',
  }
  if (!full) return { ...status, game: null }

  const seen = g.participants.filter((x) => !isHidden(x)) as (RiotLiveParticipant & { puuid: string })[]
  // Stored match rows use the account's puuid: map each player's puuid to it by Riot ID so their records are found.
  const stored = await Promise.all(
    seen.map((x) => deps.findPuuid(platform, parseRiotId(x.riotId) as RiotId).catch(() => null)),
  )
  const storedOf = new Map(seen.map((x, i) => [x.puuid, stored[i] ?? x.puuid]))
  const dbPuuid = (x: string) => storedOf.get(x) ?? x
  const [ranks, records] = await Promise.all([
    Promise.all(
      seen.map((x) =>
        deps.riot.leagueEntriesByPuuid(p, x.puuid).then(
          (es) => {
            const s = es.find((e) => e.queueType === 'RANKED_SOLO_5x5')
            return s ? soloRank(s.tier, s.rank, s.leaguePoints, s.wins, s.losses) : null
          },
          () => null, // one failed rank shouldn't sink the page
        ),
      ),
    ),
    deps.records(seen.map((x) => ({ puuid: dbPuuid(x.puuid), championId: champ(x.championId).id }))),
  ])
  const rankOf = new Map<string, Rank | null>(seen.map((x, i) => [x.puuid, ranks[i] ?? null]))
  // Mastery only where there's no record to show (decision 7C).
  const needMastery = seen.filter((x) => !records.get(dbPuuid(x.puuid))?.games)
  const mastery = new Map(
    await Promise.all(
      needMastery.map(
        async (x) => [x.puuid, await deps.riot.mastery(p, x.puuid, x.championId).catch(() => null)] as const,
      ),
    ),
  )

  const rift = g.mapId === 11
  const roleGames = rift ? await deps.roleGames([...new Set(g.participants.map((x) => x.championId))]) : new Map()
  const roles = new Map<RiotLiveParticipant, Role | null>()
  for (const id of [100, 200]) {
    const t = g.participants.filter((x) => x.teamId === id)
    const guessed = rift
      ? guessRoles(
          t.map((x) => ({
            history: !isHidden(x) && x.puuid ? records.get(dbPuuid(x.puuid))?.roles : undefined,
            championKey: x.championId,
            spells: [x.spell1Id, x.spell2Id] as [number, number],
          })),
          roleGames,
        )
      : t.map(() => null)
    t.forEach((x, i) => {
      roles.set(x, guessed[i] ?? null)
    })
  }

  const participants: LiveParticipant[] = g.participants.map((x) => {
    const c = champ(x.championId)
    const hidden = isHidden(x)
    const record = hidden || !x.puuid ? null : records.get(dbPuuid(x.puuid))
    const m = !hidden && x.puuid ? mastery.get(x.puuid) : null
    return {
      team: team(x.teamId),
      role: roles.get(x) ?? null,
      championKey: x.championId,
      championId: c.id,
      championName: c.name,
      spells: [x.spell1Id, x.spell2Id],
      keystone: x.perks?.perkIds[0] ?? null,
      subStyle: x.perks?.perkSubStyle ?? null,
      hidden,
      riotId: hidden ? null : parseRiotId(x.riotId),
      rank: hidden || !x.puuid ? null : (rankOf.get(x.puuid) ?? null),
      record: record ? { games: record.games, wins: record.wins } : null,
      mastery: m ? { level: m.championLevel, points: m.championPoints } : null,
      subject: x.puuid === puuid,
    }
  })
  // Keep known lanes opposite each other. Fill only the gaps with unassigned players.
  const ordered = ['BLUE', 'RED'].flatMap((side) => {
    const players = participants.filter((p) => p.team === side)
    if (players.length !== ROLE_ORDER.length) return players
    const unknown = players.filter((p) => !p.role)
    return ROLE_ORDER.flatMap((role) => players.find((p) => p.role === role) ?? unknown.shift() ?? [])
  })
  const game: LiveGame = {
    gameId: g.gameId,
    platform,
    queueId,
    mapId: g.mapId,
    startedAt,
    bans: g.bannedChampions
      .filter((b) => b.championId > 0)
      .sort((a, b) => a.pickTurn - b.pickTurn)
      .map((b) => ({ team: team(b.teamId), championKey: b.championId })),
    participants: ordered,
  }
  return { ...status, game }
}
