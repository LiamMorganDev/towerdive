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
import { participantExtras } from '../crawl/timeline.ts'
import { bySlot, type ChampionLookup, withRoles } from './merge.ts'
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
/** Timelines fetched per refresh (newest Summoner's Rift games first): each costs a call, so older games fill in via backfill. */
export const TIMELINES = 20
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

/** Account-level Riot calls are best-effort: a failure falls back to the scrapers' value instead of losing the matches. */
const soft = <T>(call: Promise<T>): Promise<T | undefined> =>
  call.catch((e) => {
    console.warn('riot gap fill:', String(e))
    return undefined
  })

/**
 * Riot is primary (profiles are on-demand: pass the normal-priority client): our own puuid, level/icon and Solo/Flex rank
 * always, plus every match Riot lists that no scraper returned and we haven't stored, each with its timeline (skill order,
 * purchases, @15, lane opponent; SR games only, the newest TIMELINES; a failed timeline keeps the match without them). Null when Riot doesn't know the Riot ID.
 * shortcut: op.gg-only games carry no Riot id, so Riot re-fetches them once; they're stored under the Riot id after.
 */
export async function riotGapFill(
  riot: RiotClient,
  platform: Platform,
  riotId: RiotId,
  scraped: ProfileCandidate[],
  knownMatchIds: ReadonlySet<string>,
  depth: number,
  champion: ChampionLookup,
  /** Stored Riot match ids without spells/runes, newest first: up to BACKFILL are re-fetched per refresh. */
  backfill: readonly string[] = [],
  /** Timelines to fetch this refresh: 0 for a light (live-triggered) one; skipped games come back via backfill. */
  maxTimelines = TIMELINES,
): Promise<ProfileCandidate | null> {
  const p = platform.toLowerCase() as RiotPlatform
  // Always our own key's puuid: Riot encrypts puuids per key, so a scraped one (op.gg's too) gets a 400 from Riot.
  const acct = await riot.accountByRiotId(p, riotId.gameName, riotId.tagLine)
  if (!acct) return null
  const puuid = acct.puuid
  const id = { gameName: acct.gameName, tagLine: acct.tagLine }
  const [summoner, entries] = await Promise.all([
    soft(riot.summonerByPuuid(p, puuid)),
    soft(riot.leagueEntriesByPuuid(p, puuid)),
  ])
  if (summoner === null) return null // the Riot account never played League
  // Without a level the merge would throw after every match call is spent: fail first (retryable).
  if (summoner === undefined && !scraped.some((c) => c.level)) throw new Error('riot summoner unavailable')
  // No entry for a queue = unranked: a real answer (null), not a gap. Only a failed call (undefined) leaves it to the scrapers.
  const rankIn = (queue: RankQueue): Rank | null | undefined => {
    if (!entries) return undefined
    const e = entries.find((x) => x.queueType === queue)
    return e ? queueRank(queue, e.tier, e.rank, e.leaguePoints, e.wins, e.losses) : null
  }

  // deeplol's detail has no puuids and no vision score: Riot still fetches (and so upgrades) those games.
  const have = new Set([
    ...knownMatchIds,
    ...scraped.flatMap((c) => (c.source === 'deeplol' ? [] : c.matches.flatMap((m) => m.riotMatchId ?? []))),
  ])
  // Riot lists at most 100 ids per call.
  const count = Math.min(depth, 100)
  const [rankedIds = [], allIds = []] = await Promise.all([
    soft(riot.matchIdsByPuuid(p, puuid, { type: 'ranked', count })),
    soft(riot.matchIdsByPuuid(p, puuid, { count })),
  ])
  const num = (x: string) => Number(x.split('_')[1])
  // Both the newest overall and the newest ranked games, so ARAM-heavy history never starves SR analytics.
  const ids = [...new Set([...allIds, ...rankedIds])].sort((a, b) => num(b) - num(a))
  const fresh = ids.filter((x) => !have.has(x))
  const old = backfill.filter((x) => !fresh.includes(x)).slice(0, BACKFILL)
  const matches: MatchCandidate[] = []
  let timelines = 0
  // Backfill first: its timeline-only games would otherwise wait behind a deep history's cap.
  for (const mid of [...old, ...fresh]) {
    // One game failing (404, 5xx) skips only that game.
    const raw = await riot.match(p, mid).catch((e) => {
      console.warn(`riot gap fill ${mid}:`, String(e))
      return null
    })
    const m = raw && parseRiotMatch(raw)
    if (!raw || !m) continue
    const sr = isSummonersRiftQueue(queueById[m.queueId as keyof typeof queueById])
    const tl = sr && timelines++ < maxTimelines ? await riot.timeline(p, mid).catch(() => null) : null
    const ps = sr ? withRoles(m.participants) : m.participants.map((x) => ({ ...x, role: null }))
    // Slot order, like the crawler, so the lane opponent is the same pick.
    const extras = participantExtras(raw, tl, [...ps].sort(bySlot), champion)
    matches.push({ ...m, participants: ps.map((x) => ({ ...x, detail: extras(x) })) })
  }
  return profileCandidateSchema.parse({
    source: 'riot',
    puuid,
    riotId: id,
    level: summoner?.summonerLevel ?? null,
    profileIconId: summoner?.profileIconId ?? null,
    rank: rankIn('RANKED_SOLO_5x5'),
    flexRank: rankIn('RANKED_FLEX_SR'),
    matches,
    // Every id Riot lists for our puuid: lets the refresh recognise stored games as this account's (puuid aliasing).
    matchRefs: ids.map((riotMatchId) => ({ riotMatchId })),
  })
}
