// Typed Riot API client: region routing + per-host rate limiting (docs/ARCHITECTURE.md, docs/PROFILE_SOURCES.md#riot-api-gap-fill).
// All calls run server-side through BullMQ; the desktop never holds a Riot key.

export type Platform =
  | 'br1'
  | 'eun1'
  | 'euw1'
  | 'jp1'
  | 'kr'
  | 'la1'
  | 'la2'
  | 'me1'
  | 'na1'
  | 'oc1'
  | 'ru'
  | 'sg2'
  | 'tr1'
  | 'tw2'
  | 'vn2'
export type RegionalRoute = 'americas' | 'asia' | 'europe' | 'sea'

export const regionalRoute: Record<Platform, RegionalRoute> = {
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  na1: 'americas',
  eun1: 'europe',
  euw1: 'europe',
  me1: 'europe',
  ru: 'europe',
  tr1: 'europe',
  jp1: 'asia',
  kr: 'asia',
  oc1: 'sea',
  sg2: 'sea',
  tw2: 'sea',
  vn2: 'sea',
}

export type RiotAccount = { puuid: string; gameName: string; tagLine: string }
export type RiotSummoner = { puuid: string; profileIconId: number; summonerLevel: number }
export type RiotLeagueEntry = {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}
export type RiotParticipant = {
  puuid: string
  riotIdGameName: string
  riotIdTagline: string
  /** Data Dragon profile icon (always sent by match-v5; optional for older fixtures). */
  profileIcon?: number
  championId: number
  teamId: number
  teamPosition: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  totalMinionsKilled: number
  neutralMinionsKilled: number
  totalDamageDealtToChampions: number
  goldEarned: number
  visionScore: number
  gameEndedInEarlySurrender: boolean
  item0: number
  item1: number
  item2: number
  item3: number
  item4: number
  item5: number
  item6: number
  /** Summoner spells and runes (always sent by match-v5; optional for older fixtures). */
  summoner1Id?: number
  summoner2Id?: number
  /** styles[0] = primary tree (selections[0] = keystone), styles[1] = secondary tree. */
  perks?: { styles: { style: number; selections: { perk: number }[] }[] }
}
export type RiotMatch = {
  metadata: { matchId: string }
  info: {
    gameCreation: number
    gameDuration: number
    gameVersion: string
    queueId: number
    teams: { teamId: number; win: boolean; objectives: { dragon: { first: boolean; kills: number } } }[]
    participants: RiotParticipant[]
  }
}

/** spectator-v5 participant. `puuid` / `riotId` are missing for a player the game hides (treated as hidden). */
export type RiotLiveParticipant = {
  puuid?: string | null
  riotId?: string | null
  teamId: number
  championId: number
  spell1Id: number
  spell2Id: number
  profileIconId?: number
  bot?: boolean
  perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number }
}
/** spectator-v5 CurrentGameInfo (fields towerdive reads). `gameStartTime` is 0 while players are loading in. */
export type RiotLiveGame = {
  gameId: number
  mapId: number
  gameQueueConfigId?: number
  gameStartTime: number
  gameLength: number
  bannedChampions: { championId: number; teamId: number; pickTurn: number }[]
  participants: RiotLiveParticipant[]
}
export type RiotMastery = { championLevel: number; championPoints: number }

export interface RiotClientOptions {
  apiKey: string
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export interface RiotClient {
  /** null = no such Riot ID. */
  accountByRiotId(platform: Platform, gameName: string, tagLine: string): Promise<RiotAccount | null>
  summonerByPuuid(platform: Platform, puuid: string): Promise<RiotSummoner>
  leagueEntriesByPuuid(platform: Platform, puuid: string): Promise<RiotLeagueEntry[]>
  matchIdsByPuuid(
    platform: Platform,
    puuid: string,
    query?: { type?: 'ranked' | 'normal'; count?: number },
  ): Promise<string[]>
  match(platform: Platform, matchId: string): Promise<RiotMatch>
  /** null = not in a game. */
  activeGame(platform: Platform, puuid: string): Promise<RiotLiveGame | null>
  /** null = never played that champion. */
  mastery(platform: Platform, puuid: string, championKey: number): Promise<RiotMastery | null>
}

/** Personal-key limits, per routing host: 20 / 1 s and 100 / 2 min. */
const LIMITS = [
  { max: 20, windowMs: 1_000 },
  { max: 100, windowMs: 120_000 },
]

export function createRiotClient(options: RiotClientOptions): RiotClient {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const sent = new Map<string, number[]>()

  // Sliding windows; waits until every window for this host has room. Single process (one worker), so in-memory is enough.
  async function throttle(host: string) {
    for (;;) {
      const now = Date.now()
      const stamps = (sent.get(host) ?? []).filter((t) => now - t < 120_000)
      const wait = Math.max(
        0,
        ...LIMITS.map(({ max, windowMs }) => {
          const inWindow = stamps.filter((t) => now - t < windowMs)
          return inWindow.length < max ? 0 : (inWindow[inWindow.length - max] ?? now) + windowMs - now
        }),
      )
      if (wait === 0) {
        sent.set(host, [...stamps, now])
        return
      }
      await sleep(wait)
    }
  }

  async function get<T>(host: string, path: string, allow404 = false): Promise<T | null> {
    const url = `https://${host}.api.riotgames.com${path}`
    for (let attempt = 0; ; attempt++) {
      await throttle(host)
      const res = await doFetch(url, { headers: { 'X-Riot-Token': options.apiKey } })
      if (res.status === 429 && attempt < 3) {
        await sleep(Number(res.headers.get('retry-after') ?? 1) * 1000)
        continue
      }
      if (res.status === 404 && allow404) return null
      if (!res.ok) throw new Error(`Riot ${path} → ${res.status}`)
      return (await res.json()) as T
    }
  }
  const must = async <T>(p: Promise<T | null>) => (await p) as T
  const enc = encodeURIComponent

  return {
    accountByRiotId: (platform, gameName, tagLine) =>
      get(regionalRoute[platform], `/riot/account/v1/accounts/by-riot-id/${enc(gameName)}/${enc(tagLine)}`, true),
    summonerByPuuid: (platform, puuid) => must(get(platform, `/lol/summoner/v4/summoners/by-puuid/${enc(puuid)}`)),
    leagueEntriesByPuuid: (platform, puuid) => must(get(platform, `/lol/league/v4/entries/by-puuid/${enc(puuid)}`)),
    matchIdsByPuuid: (platform, puuid, { type, count = 20 } = {}) =>
      must(
        get(
          regionalRoute[platform],
          `/lol/match/v5/matches/by-puuid/${enc(puuid)}/ids?count=${count}${type ? `&type=${type}` : ''}`,
        ),
      ),
    match: (platform, matchId) => must(get(regionalRoute[platform], `/lol/match/v5/matches/${enc(matchId)}`)),
    activeGame: (platform, puuid) => get(platform, `/lol/spectator/v5/active-games/by-summoner/${enc(puuid)}`, true),
    mastery: (platform, puuid, championKey) =>
      get(
        platform,
        `/lol/champion-mastery/v4/champion-masteries/by-puuid/${enc(puuid)}/by-champion/${championKey}`,
        true,
      ),
  }
}
