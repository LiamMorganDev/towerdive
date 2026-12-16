// Riot API gap-fill (SPEC §2 PoC): only asks Riot for what the scrapers didn't supply.
import type { RiotClient, RiotMatch, Platform as RiotPlatform } from '@towerdive/riot'
import {
  isSummonersRiftQueue,
  type MatchCandidate,
  type Platform,
  type ProfileCandidate,
  profileCandidateSchema,
  queueById,
  type Rank,
  type RankQueue,
  type RiotId,
  type Role,
} from '@towerdive/shared'
import { queueRank } from './rank.ts'

const ROLE: Record<string, Role> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MIDDLE: 'MIDDLE',
  BOTTOM: 'BOTTOM',
  UTILITY: 'UTILITY',
}
/** Old games re-fetched per refresh for their spells/runes (bounded so a long history doesn't spend the rate limit at once). */
export const BACKFILL = 10
const team = (id: number) => (id === 100 ? 'BLUE' : 'RED')
const kit = (perks: RiotMatch['info']['participants'][number]['perks']) => {
  const keystone = perks?.styles[0]?.selections[0]?.perk
  const subStyle = perks?.styles[1]?.style
  return keystone !== undefined && subStyle !== undefined ? { keystone, subStyle } : {}
}

/** match-v5 → candidate; null for queues outside 5v5 PvP history (Arena, Co-op vs AI, Custom…). */
export function parseRiotMatch(m: RiotMatch): MatchCandidate | null {
  const i = m.info
  const queue = queueById[i.queueId as keyof typeof queueById]
  if (!queue || i.participants.length !== 10) return null
  const sr = isSummonersRiftQueue(queue)
  const first = sr ? i.teams.find((t) => t.objectives?.dragon?.first) : undefined
  return {
    riotMatchId: m.metadata.matchId,
    sourceMatchId: m.metadata.matchId,
    queueId: i.queueId,
    patch: i.gameVersion.split('.').slice(0, 2).join('.'),
    startedAt: new Date(i.gameCreation).toISOString(),
    durationSec: i.gameDuration,
    remake: i.participants.some((p) => p.gameEndedInEarlySurrender),
    firstDragon: first ? team(first.teamId) : null,
    participants: i.participants.map((p) => ({
      puuid: p.puuid,
      gameName: p.riotIdGameName,
      tagLine: p.riotIdTagline,
      profileIconId: p.profileIcon ?? null,
      championKey: p.championId,
      team: team(p.teamId),
      role: sr ? (ROLE[p.teamPosition] ?? null) : null,
      win: p.win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.totalMinionsKilled + p.neutralMinionsKilled,
      damage: p.totalDamageDealtToChampions,
      gold: p.goldEarned,
      visionScore: p.visionScore,
      items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
      ...(p.summoner1Id !== undefined && p.summoner2Id !== undefined && { spells: [p.summoner1Id, p.summoner2Id] }),
      ...kit(p.perks),
    })),
  }
}

/**
 * Fills the scrapers' gaps from the Riot API: puuid, level/icon, rank (only if no scraper had them), and matches
 * Riot lists that no scraper returned and we haven't stored. Null when Riot doesn't know the Riot ID either.
 * shortcut: op.gg-only games carry no Riot id, so Riot re-fetches them once; they're stored under the Riot id after.
 */
export async function riotGapFill(
  riot: RiotClient,
  platform: Platform,
  riotId: RiotId,
  scraped: ProfileCandidate[],
  knownMatchIds: ReadonlySet<string>,
  depth: number,
  /** Stored Riot match ids without spells/runes, newest first: up to BACKFILL are re-fetched per refresh. */
  backfill: readonly string[] = [],
): Promise<ProfileCandidate | null> {
  const p = platform.toLowerCase() as RiotPlatform
  // Always our own key's puuid: Riot encrypts puuids per key, so a scraped one (op.gg's too) gets a 400 from Riot.
  const acct = await riot.accountByRiotId(p, riotId.gameName, riotId.tagLine)
  if (!acct) return null
  const puuid = acct.puuid
  const id = { gameName: acct.gameName, tagLine: acct.tagLine }
  const needSummoner = !scraped.some((c) => c.level) || !scraped.some((c) => c.profileIconId !== null)
  const summoner = needSummoner ? await riot.summonerByPuuid(p, puuid) : null

  // Per queue, only when no scraper has an opinion; xdx's can be a split old, so it doesn't stop Riot's fresh fetch.
  const needRank = scraped.every((c) => c.source === 'xdx' || c.rank === undefined)
  const needFlex = scraped.every((c) => c.source === 'xdx' || c.flexRank === undefined)
  const entries = needRank || needFlex ? await riot.leagueEntriesByPuuid(p, puuid) : []
  const rankIn = (queue: RankQueue): Rank | null => {
    const e = entries.find((x) => x.queueType === queue)
    return e ? queueRank(queue, e.tier, e.rank, e.leaguePoints, e.wins, e.losses) : null
  }
  const rank = needRank ? rankIn('RANKED_SOLO_5x5') : undefined
  const flexRank = needFlex ? rankIn('RANKED_FLEX_SR') : undefined

  // deeplol's detail has no puuids and no vision score: Riot still fetches (and so upgrades) those games.
  const have = new Set([
    ...knownMatchIds,
    ...scraped.flatMap((c) => (c.source === 'deeplol' ? [] : c.matches.flatMap((m) => m.riotMatchId ?? []))),
  ])
  // Riot lists at most 100 ids per call.
  const count = Math.min(depth, 100)
  const [rankedIds, allIds] = await Promise.all([
    riot.matchIdsByPuuid(p, puuid, { type: 'ranked', count }),
    riot.matchIdsByPuuid(p, puuid, { count }),
  ])
  const num = (x: string) => Number(x.split('_')[1])
  // Both the newest overall and the newest ranked games, so ARAM-heavy history never starves SR analytics.
  const ids = [...new Set([...allIds, ...rankedIds])].sort((a, b) => num(b) - num(a))
  const fresh = ids.filter((x) => !have.has(x))
  const old = backfill.filter((x) => !fresh.includes(x)).slice(0, BACKFILL)
  const matches: MatchCandidate[] = []
  for (const mid of [...fresh, ...old]) {
    const m = parseRiotMatch(await riot.match(p, mid))
    if (m) matches.push(m)
  }
  return profileCandidateSchema.parse({
    source: 'riot',
    puuid,
    riotId: id,
    level: summoner?.summonerLevel ?? null,
    profileIconId: summoner?.profileIconId ?? null,
    rank,
    flexRank,
    matches,
  })
}
