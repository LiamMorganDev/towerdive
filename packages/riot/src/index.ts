// Typed Riot API client: region routing + per-host rate limiting (docs/ARCHITECTURE.md, docs/PROFILE_SOURCES.md#riot-api-gap-fill-packagesriot).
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

// account-v1 only exists on americas / asia / europe (identical data per cluster), so SEA platforms use asia.
const accountRoute = (p: Platform) => (regionalRoute[p] === 'sea' ? 'asia' : regionalRoute[p])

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
export type RankedQueue = 'RANKED_SOLO_5x5' | 'RANKED_FLEX_SR'
export type ApexTier = 'CHALLENGER' | 'GRANDMASTER' | 'MASTER'
export type DivisionTier = 'DIAMOND' | 'EMERALD' | 'PLATINUM' | 'GOLD' | 'SILVER' | 'BRONZE' | 'IRON'
export type Division = 'I' | 'II' | 'III' | 'IV'
/** league-v4 LeagueItemDTO (apex ladders). `puuid` is required; `summonerId` is deprecated and not read. */
export type RiotLadderEntry = { puuid: string; rank: string; leaguePoints: number; wins: number; losses: number }
/** league-v4 LeagueListDTO (challenger / grandmaster / master ladders). */
export type RiotLadder = { tier: ApexTier; queue: RankedQueue; entries: RiotLadderEntry[] }
/** league-v4 LeagueEntryDTO from entries/{queue}/{tier}/{division}; `puuid` is required. */
export type RiotTierEntry = RiotLeagueEntry & { puuid: string }

/** match-v5 timeline event, only the fields used for skill order and item purchase order. */
export type RiotTimelineEvent = {
  type: string
  timestamp: number
  participantId?: number
  /** ITEM_PURCHASED / ITEM_SOLD / ITEM_DESTROYED. */
  itemId?: number
  /** ITEM_UNDO: item before / after the undo (one of them is 0). */
  beforeId?: number
  afterId?: number
  /** SKILL_LEVEL_UP: 1 = Q … 4 = R. */
  skillSlot?: number
  levelUpType?: string
}
/** Per-participant snapshot in a timeline frame (gold / cs / xp). */
export type RiotParticipantFrame = {
  participantId: number
  totalGold: number
  xp: number
  level: number
  minionsKilled: number
  jungleMinionsKilled: number
}
/** match-v5 TimelineDto (fields towerdive reads). Frames are one per `frameInterval` ms (60 s); frame 15 = 15:00. */
export type RiotTimeline = {
  metadata: { matchId: string }
  info: {
    frameInterval: number
    /** Maps a frame's participantId (1-10) to the player. */
    participants: { participantId: number; puuid: string }[]
    frames: {
      timestamp: number
      participantFrames: Record<string, RiotParticipantFrame>
      events: RiotTimelineEvent[]
    }[]
  }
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
  perks?: {
    /** The rune page's three stat-shard rows. */
    statPerks?: { offense: number; flex: number; defense: number }
    styles: { style: number; selections: { perk: number }[] }[]
  }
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

/** Calls sent to one host: the crawler's (low lane) and everyone else's (on-demand: profiles, live). */
export type LaneCalls = { crawler: number; onDemand: number }

/** Per-lane call counts of a client (both its lanes share them); the worker publishes them for the admin Crawler panel. */
export interface RiotCallStats {
  /** Calls sent per host in the last 2 minutes (the rate window). */
  windowCalls(): Record<string, LaneCalls>
  /** Calls sent per host since the last drain; resets the counts. */
  drainCalls(): Record<string, LaneCalls>
}

export interface RiotClientOptions {
  apiKey: string
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export interface RiotClient {
  /** null = no such Riot ID. */
  accountByRiotId(platform: Platform, gameName: string, tagLine: string): Promise<RiotAccount | null>
  /** null = 404: the Riot account has never played League. */
  summonerByPuuid(platform: Platform, puuid: string): Promise<RiotSummoner | null>
  leagueEntriesByPuuid(platform: Platform, puuid: string): Promise<RiotLeagueEntry[]>
  matchIdsByPuuid(
    platform: Platform,
    puuid: string,
    /** `queue` = queueId filter (420 = ranked solo); `startTime` = epoch seconds, only games started after it. */
    query?: { type?: 'ranked' | 'normal'; count?: number; queue?: number; startTime?: number },
  ): Promise<string[]>
  match(platform: Platform, matchId: string): Promise<RiotMatch>
  timeline(platform: Platform, matchId: string): Promise<RiotTimeline>
  /** Challenger / Grandmaster / Master ladder for a queue. */
  apexLadder(platform: Platform, tier: ApexTier, queue: RankedQueue): Promise<RiotLadder>
  /** One page (1-based, ~205 entries; empty past the end) of a Diamond-and-below division. */
  tierEntries(
    platform: Platform,
    queue: RankedQueue,
    tier: DivisionTier,
    division: Division,
    page?: number,
  ): Promise<RiotTierEntry[]>
  /** null = not in a game. */
  activeGame(platform: Platform, puuid: string): Promise<RiotLiveGame | null>
  /** null = never played that champion. */
  mastery(platform: Platform, puuid: string, championKey: number): Promise<RiotMastery | null>
  /** Same client and limiter, low priority (crawler): its calls wait while default-priority calls are queued on the same host. */
  lowPriority: RiotClient
}

/** Personal-key limits, enforced by Riot per routing value (= host here: euw1, europe …): 20 / 1 s and 100 / 2 min. */
export const LIMITS = [
  { max: 20, windowMs: 1_000 },
  { max: 100, windowMs: 120_000 },
]

/** Low-priority calls (crawler) only go out while each window is under this share used, so on-demand calls always find room. */
export const LOW_SHARE = 0.85

export function createRiotClient(options: RiotClientOptions): RiotClient & RiotCallStats {
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const sent = new Map<string, number[]>()
  const highWaiting = new Map<string, number>()
  const lowParked = new Map<string, (() => void)[]>()
  // Per-lane counts for the admin Crawler panel: the last 2 minutes (window) and everything since the last drain.
  const recent = new Map<string, { t: number; low: boolean }[]>()
  const totals = new Map<string, LaneCalls>()
  const count = (host: string, low: boolean, now: number) => {
    recent.set(host, [...(recent.get(host) ?? []).filter((c) => now - c.t < 120_000), { t: now, low }])
    const c = totals.get(host) ?? { crawler: 0, onDemand: 0 }
    c[low ? 'crawler' : 'onDemand']++
    totals.set(host, c)
  }
  const windowCalls = () => {
    const now = Date.now()
    const out: Record<string, LaneCalls> = {}
    for (const [host, calls] of recent) {
      const live = calls.filter((c) => now - c.t < 120_000)
      out[host] = { crawler: live.filter((c) => c.low).length, onDemand: live.filter((c) => !c.low).length }
    }
    return out
  }
  const drainCalls = () => {
    const out = Object.fromEntries(totals)
    totals.clear()
    return out
  }

  // Sliding windows; waits until every window for this host has room. Single process (one worker), so in-memory is enough.
  // Low-priority calls park while any default-priority call is waiting on the same host, and never use more than LOW_SHARE of a window.
  async function throttle(host: string, low: boolean) {
    if (!low) highWaiting.set(host, (highWaiting.get(host) ?? 0) + 1)
    try {
      for (;;) {
        if (low && (highWaiting.get(host) ?? 0) > 0) {
          await new Promise<void>((r) => lowParked.set(host, [...(lowParked.get(host) ?? []), r]))
          continue
        }
        const now = Date.now()
        const stamps = (sent.get(host) ?? []).filter((t) => now - t < 120_000)
        const wait = Math.max(
          0,
          ...LIMITS.map(({ max: full, windowMs }) => {
            const max = low ? Math.floor(full * LOW_SHARE) : full
            const inWindow = stamps.filter((t) => now - t < windowMs)
            return inWindow.length < max ? 0 : (inWindow[inWindow.length - max] ?? now) + windowMs - now
          }),
        )
        if (wait === 0) {
          sent.set(host, [...stamps, now])
          count(host, low, now)
          return
        }
        await sleep(wait)
      }
    } finally {
      if (!low) {
        const left = (highWaiting.get(host) ?? 1) - 1
        highWaiting.set(host, left)
        if (left === 0) {
          for (const wake of lowParked.get(host) ?? []) wake()
          lowParked.delete(host)
        }
      }
    }
  }

  async function request<T>(host: string, path: string, low: boolean, allow404: boolean): Promise<T | null> {
    const url = `https://${host}.api.riotgames.com${path}`
    let dropped = false
    for (let attempt = 0; ; attempt++) {
      await throttle(host, low)
      try {
        const res = await doFetch(url, { headers: { 'X-Riot-Token': options.apiKey } })
        if (res.status === 429 && attempt < 3) {
          await sleep(Number(res.headers.get('retry-after') ?? 1) * 1000)
          continue
        }
        if (res.status === 404 && allow404) return null
        if (!res.ok) throw new Error(`Riot ${path} → ${res.status}`)
        return (await res.json()) as T
      } catch (e) {
        // fetch throws TypeError when the connection drops ("fetch failed", or "terminated" mid-body on an HTTP/2 reset): retry once.
        if (e instanceof TypeError && !dropped) {
          dropped = true
          continue
        }
        throw e
      }
    }
  }
  const must = async <T>(p: Promise<T | null>) => (await p) as T
  const enc = encodeURIComponent

  function build(low: boolean): Omit<RiotClient, 'lowPriority'> {
    const get = <T>(host: string, path: string, allow404 = false) => request<T>(host, path, low, allow404)
    return {
      accountByRiotId: (platform, gameName, tagLine) =>
        get(accountRoute(platform), `/riot/account/v1/accounts/by-riot-id/${enc(gameName)}/${enc(tagLine)}`, true),
      summonerByPuuid: (platform, puuid) => get(platform, `/lol/summoner/v4/summoners/by-puuid/${enc(puuid)}`, true),
      leagueEntriesByPuuid: (platform, puuid) => must(get(platform, `/lol/league/v4/entries/by-puuid/${enc(puuid)}`)),
      matchIdsByPuuid: (platform, puuid, { type, count = 20, queue, startTime } = {}) =>
        must(
          get(
            regionalRoute[platform],
            `/lol/match/v5/matches/by-puuid/${enc(puuid)}/ids?count=${count}${type ? `&type=${type}` : ''}${queue ? `&queue=${queue}` : ''}${startTime ? `&startTime=${startTime}` : ''}`,
          ),
        ),
      match: (platform, matchId) => must(get(regionalRoute[platform], `/lol/match/v5/matches/${enc(matchId)}`)),
      timeline: (platform, matchId) =>
        must(get(regionalRoute[platform], `/lol/match/v5/matches/${enc(matchId)}/timeline`)),
      apexLadder: (platform, tier, queue) =>
        must(get(platform, `/lol/league/v4/${tier.toLowerCase()}leagues/by-queue/${queue}`)),
      tierEntries: (platform, queue, tier, division, page = 1) =>
        must(get(platform, `/lol/league/v4/entries/${queue}/${tier}/${division}?page=${page}`)),
      activeGame: (platform, puuid) => get(platform, `/lol/spectator/v5/active-games/by-summoner/${enc(puuid)}`, true),
      mastery: (platform, puuid, championKey) =>
        get(
          platform,
          `/lol/champion-mastery/v4/champion-masteries/by-puuid/${enc(puuid)}/by-champion/${championKey}`,
          true,
        ),
    }
  }
  const lowPriority = build(true) as RiotClient
  lowPriority.lowPriority = lowPriority
  return { ...build(false), lowPriority, windowCalls, drainCalls }
}
