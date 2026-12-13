// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// Endpoints and shapes: docs/PROFILE_SOURCES.md#deeplol. deeplol's puuid is its own: never used (see merge).
import {
  isSummonersRiftQueue,
  type MatchCandidate,
  type ProfileCandidate,
  type ProfileSource,
  profileCandidateSchema,
  queueById,
  type Rank,
  type Role,
  type Team,
} from '@towerdive/shared'
import { expectOk, type Http, http } from './http.ts'
import { soloRank } from './rank.ts'
import { sameRiotId } from './riot-id.ts'

const BASE = 'https://b2c-api-cdn.deeplol.gg'
const ROLE: Record<string, Role> = {
  Top: 'TOP',
  Jungle: 'JUNGLE',
  Middle: 'MIDDLE',
  Bot: 'BOTTOM',
  Supporter: 'UTILITY',
}

type DeeplolPlayer = {
  riot_id_name: string
  riot_id_tag_line: string
  champion_id: number
  side: string
  position?: string | null
  is_win: boolean
  profile_icon?: number
  /** To champions (the sibling `total_damage_dealt_to_champion` is not). */
  total_damage_dealt: number
  total_gold: number
  final_stat_dict: { kills: number; deaths: number; assists: number; cs: number }
  /** item_0..item_5 + item_6 = trinket. */
  final_item_dict: Record<string, number>
}
export type DeeplolMatch = {
  match_basic_dict: {
    match_id: string
    queue_id: number
    creation_timestamp: number
    game_duration: number
    game_version: string
    is_remake: boolean
  }
  participants_list: DeeplolPlayer[]
}
export type DeeplolSummoner = {
  summoner_basic_info_dict: {
    puu_id: string
    summoner_id: string
    level: number
    profile_id: number
    riot_id_name: string
    riot_id_tag_line: string
  }
}
export type DeeplolRank = {
  season_tier_info_dict: {
    ranked_solo_5x5: { tier: string; division: number; league_points: number; wins: number; losses: number }
  }
}
export type DeeplolMatches = { match_json_list: DeeplolMatch[] }

function match(m: DeeplolMatch): MatchCandidate {
  const b = m.match_basic_dict
  const queue = queueById[b.queue_id as keyof typeof queueById]
  const sr = isSummonersRiftQueue(queue)
  return {
    riotMatchId: b.match_id,
    sourceMatchId: b.match_id,
    queueId: b.queue_id,
    patch: b.game_version,
    startedAt: new Date(Math.round(b.creation_timestamp * 1000)).toISOString(),
    durationSec: b.game_duration,
    remake: b.is_remake,
    participants: m.participants_list.map((p) => ({
      puuid: null,
      profileIconId: p.profile_icon ?? null,
      gameName: p.riot_id_name,
      tagLine: p.riot_id_tag_line,
      championKey: p.champion_id,
      team: p.side as Team,
      role: sr ? (ROLE[p.position ?? ''] ?? null) : null,
      win: p.is_win,
      kills: p.final_stat_dict.kills,
      deaths: p.final_stat_dict.deaths,
      assists: p.final_stat_dict.assists,
      cs: p.final_stat_dict.cs,
      damage: p.total_damage_dealt,
      gold: p.total_gold,
      // shortcut: deeplol has no vision score; 0 only matters when no other source has the game (placement ignores vision).
      visionScore: 0,
      items: [0, 1, 2, 3, 4, 5, 6].map((i) => p.final_item_dict[`item_${i}`] ?? 0),
    })),
  }
}

export function parseDeeplol(
  s: DeeplolSummoner,
  rank: DeeplolRank | null,
  matches: DeeplolMatches | null,
  known: ReadonlySet<string>,
): ProfileCandidate {
  const b = s.summoner_basic_info_dict
  const r = rank?.season_tier_info_dict?.ranked_solo_5x5
  const solo: Rank | null = r ? soloRank(r.tier, r.division, r.league_points, r.wins, r.losses) : null
  // shortcut: no champion pool. champion-stat is ~2 MB / several seconds per refresh and u.gg / Blitz win the pool anyway; add it if neither has one.
  return profileCandidateSchema.parse({
    source: 'deeplol',
    puuid: null,
    riotId: { gameName: b.riot_id_name, tagLine: b.riot_id_tag_line },
    level: b.level || null,
    profileIconId: b.profile_id,
    rank: rank ? solo : undefined, // 404 = no opinion, not unranked
    matches: (matches?.match_json_list ?? [])
      .filter(
        (m) =>
          m.match_basic_dict.queue_id in queueById &&
          m.participants_list.length === 10 &&
          !known.has(m.match_basic_dict.match_id),
      )
      .map(match),
  })
}

export function createDeeplol(get: Http = http): ProfileSource {
  const q = (o: Record<string, string | number>) =>
    new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)]))
  return {
    id: 'deeplol',
    async fetchProfile(platform, riotId, opts) {
      /** null on 404 = unknown player. */
      const call = async (path: string, params: Record<string, string | number>) => {
        const res = await get(`${BASE}${path}?${q({ platform_id: platform, ...params })}`)
        return res.status === 404 ? null : expectOk(path, res)
      }
      const summoner = (await call('/summoner/summoner', {
        riot_id_name: riotId.gameName,
        riot_id_tag_line: riotId.tagLine,
      })) as DeeplolSummoner | null
      if (
        !summoner ||
        !sameRiotId(
          {
            gameName: summoner.summoner_basic_info_dict.riot_id_name,
            tagLine: summoner.summoner_basic_info_dict.riot_id_tag_line,
          },
          riotId,
        )
      )
        return null
      const { puu_id, summoner_id } = summoner.summoner_basic_info_dict
      const [rank, matches] = await Promise.all([
        call('/summoner/summoner-realtime', { summoner_id, puu_id }) as Promise<DeeplolRank | null>,
        // Detail for the newest 20; empty until deeplol has loaded the player's games (its own refresh, not ours).
        call('/match/matches', {
          puu_id,
          queue_type: 'ALL',
          champion_id: 0,
          offset: 0,
          count: 20,
          only_list: 0,
          last_updated_at: 0,
        }) as Promise<DeeplolMatches | null>,
      ])
      return parseDeeplol(summoner, rank, matches, opts.knownMatchIds)
    },
  }
}

export const deeplol = createDeeplol()
