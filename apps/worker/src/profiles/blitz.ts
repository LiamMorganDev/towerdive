// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// Endpoints and shapes: docs/PROFILE_SOURCES.md#blitz. Blitz's puuid is its own: never used (see merge).
import {
  type ChampionStatCandidate,
  type ProfileCandidate,
  type ProfileSource,
  profileCandidateSchema,
  type Role,
  roleSchema,
} from '@towerdive/shared'
import { expectOk, type Http, http } from './http.ts'
import { soloRank } from './rank.ts'
import { sameRiotId } from './riot-id.ts'

const BASE = 'https://lol.v2.iesdev.com'

export type BlitzAccount = {
  account: { game_name: string; tag_line: string }
  league_lol:
    | { queue_type: string; tier: string; rank: string; league_points: number; wins: number; losses: number }[]
    | null
  summoner: { profile_icon_id: number; summoner_level: number }
}
/** One row per champion, role, queue and season. */
export type BlitzChampions = {
  champion_id: number
  role: string
  queue_id: number
  riot_season_id: number
  game_count: number
  wins: number
}[]

// shortcut: no match_list (Blitz ids carry no detail or time, so the merge could not use them).
export function parseBlitz(acct: BlitzAccount, champs: BlitzChampions): ProfileCandidate {
  const solo = acct.league_lol?.find((l) => l.queue_type === 'RANKED_SOLO_5x5')
  // The aggregate spans every season Blitz has; the newest is the current one.
  const season = Math.max(...champs.map((c) => c.riot_season_id))
  const championPool: ChampionStatCandidate[] = champs
    .filter((c) => c.riot_season_id === season && c.game_count > 0 && roleSchema.safeParse(c.role).success)
    .map((c) => ({ championKey: c.champion_id, role: c.role as Role, games: c.game_count, wins: c.wins }))
  return profileCandidateSchema.parse({
    source: 'blitz',
    puuid: null,
    riotId: { gameName: acct.account.game_name, tagLine: acct.account.tag_line },
    level: acct.summoner.summoner_level || null,
    profileIconId: acct.summoner.profile_icon_id,
    rank: solo ? soloRank(solo.tier, solo.rank, solo.league_points, solo.wins, solo.losses) : null,
    championPool,
    matches: [],
  })
}

export function createBlitz(get: Http = http): ProfileSource {
  return {
    id: 'blitz',
    async fetchProfile(platform, riotId) {
      const who = `${platform}/${encodeURIComponent(riotId.gameName)}/${encodeURIComponent(riotId.tagLine)}`
      const res = await get(`${BASE}/riot_account/lol/${who}`)
      if (res.status === 404) return null
      const acct = expectOk(BASE, res) as BlitzAccount
      if (!sameRiotId({ gameName: acct.account.game_name, tagLine: acct.account.tag_line }, riotId)) return null
      const champs = expectOk(BASE, await get(`${BASE}/lol/player_champion_aggregate/${who}/420`)) as BlitzChampions
      return parseBlitz(acct, champs)
    },
  }
}

export const blitz = createBlitz()
