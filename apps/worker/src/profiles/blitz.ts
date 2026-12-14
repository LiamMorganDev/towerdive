// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// Endpoints and shapes: docs/PROFILE_SOURCES.md#blitz. Blitz's puuid is its own: never used (see merge).
import {
  type ChampionSeasonStats,
  type ChampionStatCandidate,
  type ProfileCandidate,
  type ProfileSource,
  profileCandidateSchema,
  type RankedQueue,
  type RankQueue,
  type Role,
  roleSchema,
} from '@towerdive/shared'
import { expectOk, type Http, http } from './http.ts'
import { queueRank } from './rank.ts'
import { sameRiotId } from './riot-id.ts'

const BASE = 'https://lol.v2.iesdev.com'

export type BlitzAccount = {
  account: { game_name: string; tag_line: string }
  league_lol:
    | { queue_type: string; tier: string; rank: string; league_points: number; wins: number; losses: number }[]
    | null
  summoner: { profile_icon_id: number; summoner_level: number }
}
/** Ranked queues Blitz aggregates per champion: Riot queue id → ours (710 = Ranked 5s, seen in a real aggregate 2026-12-14). */
const POOL_QUEUES: Record<number, RankedQueue> = { 420: 'RANKED_SOLO', 440: 'RANKED_FLEX', 710: 'RANKED_5S' }
const STAT_KEYS = [
  'kills',
  'deaths',
  'assists',
  'minions_killed_total',
  'minions_killed_neutral',
  'damage_to_champions',
  'gold_earned',
  'double_kills',
  'triple_kills',
  'quadra_kills',
  'penta_kills',
  'game_duration',
] as const
/** One row per champion, role, queue and season; season totals (Blitz sends many more fields, unused). */
export type BlitzChampions = ({
  champion_id: number
  role: string
  queue_id: number
  riot_season_id: number
  game_count: number
  wins: number
} & Partial<Record<(typeof STAT_KEYS)[number], number | null>>)[]

/** Totals incl. game time (so CS/min works), or null when Blitz left any out. */
function blitzStats(c: BlitzChampions[number]): ChampionSeasonStats | null {
  if (!STAT_KEYS.every((k) => typeof c[k] === 'number')) return null
  const n = (k: (typeof STAT_KEYS)[number]) => c[k] as number
  return {
    kills: n('kills'),
    deaths: n('deaths'),
    assists: n('assists'),
    cs: n('minions_killed_total') + n('minions_killed_neutral'),
    damage: n('damage_to_champions'),
    gold: n('gold_earned'),
    doubleKills: n('double_kills'),
    tripleKills: n('triple_kills'),
    quadraKills: n('quadra_kills'),
    pentaKills: n('penta_kills'),
    seconds: n('game_duration'),
  }
}

// shortcut: no match_list (Blitz ids carry no detail or time, so the merge could not use them).
export function parseBlitz(acct: BlitzAccount, champs: BlitzChampions): ProfileCandidate {
  const rankIn = (queue: RankQueue) => {
    const l = acct.league_lol?.find((x) => x.queue_type === queue)
    return l ? queueRank(queue, l.tier, l.rank, l.league_points, l.wins, l.losses) : null
  }
  // The aggregate spans every season Blitz has; the newest is the current one.
  const season = Math.max(...champs.map((c) => c.riot_season_id))
  const championPool: ChampionStatCandidate[] = champs
    .filter(
      (c) =>
        c.riot_season_id === season &&
        c.game_count > 0 &&
        POOL_QUEUES[c.queue_id] &&
        roleSchema.safeParse(c.role).success,
    )
    .map((c) => ({
      championKey: c.champion_id,
      role: c.role as Role,
      queue: POOL_QUEUES[c.queue_id] as RankedQueue,
      games: c.game_count,
      wins: c.wins,
      stats: blitzStats(c),
    }))
  return profileCandidateSchema.parse({
    source: 'blitz',
    puuid: null,
    riotId: { gameName: acct.account.game_name, tagLine: acct.account.tag_line },
    level: acct.summoner.summoner_level || null,
    profileIconId: acct.summoner.profile_icon_id,
    rank: rankIn('RANKED_SOLO_5x5'),
    flexRank: rankIn('RANKED_FLEX_SR'),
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
      const champs = await Promise.all(
        Object.keys(POOL_QUEUES).map(
          async (q) => expectOk(BASE, await get(`${BASE}/lol/player_champion_aggregate/${who}/${q}`)) as BlitzChampions,
        ),
      )
      return parseBlitz(acct, champs.flat())
    },
  }
}

export const blitz = createBlitz()
