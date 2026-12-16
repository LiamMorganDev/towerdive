// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// GraphQL fields and shapes: docs/PROFILE_SOURCES.md#ugg.
import {
  type ChampionSeasonStats,
  type ChampionStatCandidate,
  isSummonersRiftQueue,
  type MatchCandidate,
  type PastRank,
  type Platform,
  type ProfileCandidate,
  type ProfileSource,
  profileCandidateSchema,
  queueById,
  type Rank,
  type RankedQueue,
  type RankQueue,
  type RiotId,
  type Role,
  type Team,
} from '@towerdive/shared'
import { expectOk, type Http, http } from './http.ts'
import { queueRank } from './rank.ts'

const URL = 'https://u.gg/api'
const ROLE: Record<number, Role> = { 1: 'JUNGLE', 2: 'UTILITY', 3: 'BOTTOM', 4: 'TOP', 5: 'MIDDLE' }
const ROLE_ALIAS = { jungle: 1, support: 2, adc: 3, top: 4, mid: 5 } as const
/** u.gg's queue names → Riot queue id (5v5 PvP queues). It ignores the queueType filter, so we filter here. */
const QUEUE: Record<string, keyof typeof queueById> = {
  ranked_solo_5x5: 420,
  ranked_flex_sr: 440,
  normal_draft_5x5: 400,
  normal_blind_5x5: 430, // unverified name
  swiftplay: 480,
  quickplay: 490,
  normal_quickplay: 490,
  clash: 700,
  howling_abyss_aram: 450,
  aram: 450,
  aram_clash: 720,
  arurf: 900,
  one_for_all: 1020,
  ultbook: 1400,
  ult_spellbook: 1400,
  ultimate_spellbook: 1400,
  urf: 1900,
  brawl: 2300,
  aram_mayhem: 2400,
}
/** Ranked queues for the season pool: Riot queue id → ours. Ranked 5s (710) answers on u.gg but was empty when probed. */
const POOL_QUEUES = { 420: 'RANKED_SOLO', 440: 'RANKED_FLEX', 710: 'RANKED_5S' } as const satisfies Record<
  number,
  RankedQueue
>
type PoolAlias = `${keyof typeof ROLE_ALIAS}_${keyof typeof POOL_QUEUES}`
const POOL_ALIASES = Object.entries(ROLE_ALIAS).flatMap(([alias, role]) =>
  Object.keys(POOL_QUEUES).map((q) => ({
    alias: `${alias}_${q}` as PoolAlias,
    role,
    queueId: Number(q) as keyof typeof POOL_QUEUES,
  })),
)
const STAT_FIELDS =
  'championId totalMatches wins kills deaths assists cs damage gold doubleKills tripleKills quadraKills pentaKills'
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
const TEAM: Record<number, Team> = { 100: 'BLUE', 200: 'RED' }

const ARGS = 'regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine'
const VARS = '$regionId: String!, $riotUserName: String!, $riotTagLine: String!'
const PROFILE_QUERY = `query Profile(${VARS}, $seasonId: Int!) {
  info: profileInitSimple(${ARGS}) { playerInfo { iconId summonerLevel riotUserName riotTagLine } }
  ranks: fetchProfileRanks(${ARGS}, seasonId: $seasonId) { rankScores { queueType tier rank lp wins losses lastUpdatedAt } }
  history: getHistoricRanks(${ARGS}) { season queueId tier rank lp }
  matches: fetchPlayerMatchSummaries(${ARGS}, seasonIds: [$seasonId], page: 1) { matchSummaries { matchId matchCreationTime matchDuration version queueType } }
  ${POOL_ALIASES.map(
    ({ alias, role, queueId }) =>
      `${alias}: fetchPlayerStatistics(${ARGS}, queueType: [${queueId}], role: ${role}, seasonId: $seasonId) { basicChampionPerformances { ${STAT_FIELDS} } }`,
  ).join('\n  ')}
}`
const DETAIL =
  'winningTeam historicalData { teamOneOverview { dragonKills } teamTwoOverview { dragonKills } postGameData { riotUserName riotTagLine championId teamId role kills deaths assists cs jungleCs damage gold visionScore items } }'

type Summary = {
  matchId: number
  matchCreationTime: number
  matchDuration: number
  version: string
  queueType?: string | null
}
export type UggProfile = {
  data: {
    info: { playerInfo: { iconId: number; summonerLevel: number; riotUserName: string; riotTagLine: string } } | null
    ranks: {
      rankScores: { queueType: string; tier: string; rank: string; lp: number; wins: number; losses: number }[]
    } | null
    matches: { matchSummaries: Summary[] } | null
    /** Final rank per past season (u.gg season id, 25 = 2025); lp can be null on very old seasons. */
    history?: { season: number; queueId: number; tier: string; rank: string; lp: number | null }[] | null
  } & Partial<Record<PoolAlias, { basicChampionPerformances: UggChampion[] }[]>>
  errors?: { message: string }[]
}
/** Season totals per champion (all nullable in u.gg's schema). No game time, so CS/min stays unknown. */
type UggChampion = {
  championId: number
  totalMatches: number
  wins: number
} & Partial<Record<Exclude<keyof ChampionSeasonStats, 'seconds'>, number | null>>

/** Totals, or null when u.gg left any of them out. */
function uggStats(c: UggChampion): ChampionSeasonStats | null {
  const { kills, deaths, assists, cs, damage, gold, doubleKills, tripleKills, quadraKills, pentaKills } = c
  const all = [kills, deaths, assists, cs, damage, gold, doubleKills, tripleKills, quadraKills, pentaKills]
  return all.every((n) => typeof n === 'number')
    ? ({
        kills,
        deaths,
        assists,
        cs,
        damage,
        gold,
        doubleKills,
        tripleKills,
        quadraKills,
        pentaKills,
        seconds: null,
      } as ChampionSeasonStats)
    : null
}

type UggMatch = {
  winningTeam: number
  historicalData: {
    teamOneOverview: { dragonKills: number }
    teamTwoOverview: { dragonKills: number }
    postGameData: {
      riotUserName: string
      riotTagLine: string
      championId: number
      teamId: number
      role: number
      kills: number
      deaths: number
      assists: number
      cs: number
      jungleCs: number
      damage: number
      gold: number
      visionScore: number
      items: number[]
    }[]
  }
}
export type UggMatches = { data: Record<string, UggMatch | null> }

/** u.gg season ids follow the year: 26 = 2026 (patch 16.x). shortcut: flips on 1 Jan, a few days before Riot's season start. */
export const uggSeason = (now = new Date()) => now.getUTCFullYear() % 100

const queueIdOf = (s: Summary): keyof typeof queueById | null => QUEUE[(s.queueType ?? '').toLowerCase()] ?? null

/** First dragon from counts: knowable only when exactly one team took any. */
function firstDragon(m: UggMatch): Team | null | undefined {
  const blue = m.historicalData.teamOneOverview?.dragonKills ?? 0
  const red = m.historicalData.teamTwoOverview?.dragonKills ?? 0
  if (!blue && !red) return null
  if (!blue || !red) return blue ? 'BLUE' : 'RED'
  return undefined
}

function match(platform: Platform, s: Summary, queueId: keyof typeof queueById, m: UggMatch): MatchCandidate {
  const sr = isSummonersRiftQueue(queueById[queueId])
  return {
    riotMatchId: `${platform}_${s.matchId}`,
    sourceMatchId: String(s.matchId),
    queueId,
    patch: s.version.replace('_', '.'),
    startedAt: new Date(s.matchCreationTime).toISOString(),
    durationSec: s.matchDuration,
    // u.gg doesn't flag remakes; Riot's cutoff is a sub-4-minute game.
    remake: s.matchDuration < 240,
    firstDragon: sr ? firstDragon(m) : null,
    participants: m.historicalData.postGameData.map((p) => ({
      puuid: null,
      gameName: p.riotUserName,
      tagLine: p.riotTagLine,
      profileIconId: null,
      championKey: p.championId,
      team: TEAM[p.teamId] as Team,
      role: sr ? (ROLE[p.role] ?? null) : null,
      win: p.teamId === m.winningTeam,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.cs + p.jungleCs,
      damage: p.damage,
      gold: p.gold,
      visionScore: p.visionScore,
      items: [...p.items, 0, 0, 0, 0, 0, 0, 0].slice(0, 7),
    })),
  }
}

/** Matches the profile query listed that we have no detail for yet (5v5 PvP queues). */
export function matchesToFetch(profile: UggProfile, platform: Platform, known: ReadonlySet<string>): Summary[] {
  return (profile.data.matches?.matchSummaries ?? []).filter(
    (s) => queueIdOf(s) !== null && !known.has(`${platform}_${s.matchId}`),
  )
}

export function parseUggProfile(
  platform: Platform,
  profile: UggProfile,
  summaries: Summary[],
  details: UggMatches,
  seasonId: number,
): ProfileCandidate | null {
  const info = profile.data.info?.playerInfo
  if (!info) return null
  const rankIn = (queueType: string, queue: RankQueue): Rank | null => {
    const r = profile.data.ranks?.rankScores.find((x) => x.queueType === queueType)
    return r ? queueRank(queue, r.tier, r.rank, r.lp, r.wins, r.losses) : null
  }
  const rank = rankIn('ranked_solo_5x5', 'RANKED_SOLO_5x5')
  const flexRank = rankIn('ranked_flex_sr', 'RANKED_FLEX_SR')
  // Last season's final rank per queue; missing = unranked then. u.gg says "I" for apex tiers, which have none.
  const lastIn = (queueId: number): PastRank | null | undefined => {
    if (!profile.data.history) return undefined
    const last = profile.data.history.find((h) => h.season === seasonId - 1 && h.queueId === queueId)
    const lastTier = last?.tier.toUpperCase()
    return last && lastTier
      ? {
          tier: lastTier as PastRank['tier'],
          division: APEX.has(lastTier) ? null : (last.rank as PastRank['division']),
          lp: last.lp ?? 0,
        }
      : null
  }
  const championPool: ChampionStatCandidate[] = POOL_ALIASES.flatMap(({ alias, role, queueId }) =>
    (profile.data[alias]?.[0]?.basicChampionPerformances ?? [])
      .filter((c) => c.totalMatches > 0)
      .map((c) => ({
        championKey: c.championId,
        role: ROLE[role] as Role,
        queue: POOL_QUEUES[queueId],
        games: c.totalMatches,
        wins: c.wins,
        stats: uggStats(c),
      })),
  )
  const matches = summaries.flatMap((s, i) => {
    const qid = queueIdOf(s)
    const d = details.data[`m${i}`]
    return qid !== null && d?.historicalData.postGameData.length === 10 ? [match(platform, s, qid, d)] : []
  })
  return profileCandidateSchema.parse({
    source: 'ugg',
    puuid: null,
    riotId: { gameName: info.riotUserName, tagLine: info.riotTagLine },
    level: info.summonerLevel || null,
    profileIconId: info.iconId,
    rank,
    flexRank,
    lastSeasonRank: lastIn(420),
    lastSeasonFlexRank: lastIn(440),
    championPool,
    matches,
  })
}

export function createUgg(post: Http = http, now = () => new Date()): ProfileSource {
  const gql = async (query: string, variables: Record<string, unknown>) =>
    expectOk(URL, await post(URL, { method: 'POST', body: { query, variables } }))
  return {
    id: 'ugg',
    async fetchProfile(platform, riotId: RiotId, opts) {
      const who = { regionId: platform.toLowerCase(), riotUserName: riotId.gameName, riotTagLine: riotId.tagLine }
      if (opts.renew) {
        // u.gg's renewal is a query; failure just means we read its last copy.
        await gql(`query U(${VARS}) { updatePlayerProfile(${ARGS}) { success } }`, who).catch((e) =>
          console.warn('u.gg renewal failed:', e),
        )
      }
      const seasonId = uggSeason(now())
      const profile = (await gql(PROFILE_QUERY, { ...who, seasonId })) as UggProfile
      if (!profile.data.info) {
        if (profile.errors?.some((e) => e.message === 'player_info_not_found')) return null
        throw new Error(`u.gg profile: ${JSON.stringify(profile.errors)}`)
      }
      // Page 1 came with the profile; older pages (20 each) only for a deep refresh, until a short one ends the list.
      const list = [...(profile.data.matches?.matchSummaries ?? [])]
      let last = list.length
      for (let page = 2; last >= 20 && list.length < opts.depth; page++) {
        const more = (await gql(
          `query Page(${VARS}, $seasonId: Int!) { matches: fetchPlayerMatchSummaries(${ARGS}, seasonIds: [$seasonId], page: ${page}) { matchSummaries { matchId matchCreationTime matchDuration version queueType } } }`,
          { ...who, seasonId },
        )) as { data: { matches: { matchSummaries: Summary[] } | null } }
        const ids = new Set(list.map((s) => s.matchId))
        const fresh = (more.data.matches?.matchSummaries ?? []).filter((s) => !ids.has(s.matchId))
        last = fresh.length
        list.push(...fresh)
      }
      const listed: UggProfile = { ...profile, data: { ...profile.data, matches: { matchSummaries: list } } }
      const todo = matchesToFetch(listed, platform, opts.knownMatchIds).slice(0, opts.depth)
      // Aliased requests of 10 matches' detail (~1.2 s each server-side, so 20 at once nears the 30 s timeout), run
      // side by side; a failed batch only loses its games (op.gg / Riot still cover them), not the whole source.
      const BATCH = 10
      const chunks = Array.from({ length: Math.ceil(todo.length / BATCH) }, (_, c) => c * BATCH)
      const parts = await Promise.all(
        chunks.map((from) =>
          gql(
            `query Matches(${VARS}) { ${todo
              .slice(from, from + BATCH)
              .map(
                (s, i) =>
                  `m${from + i}: match(${ARGS}, matchId: "${s.matchId}", version: "${s.version}") { ${DETAIL} }`,
              )
              .join('\n')} }`,
            who,
          ).then(
            (x) => x as UggMatches,
            (e) => {
              console.warn('u.gg match batch failed:', e)
              return { data: {} } as UggMatches
            },
          ),
        ),
      )
      const details: UggMatches = { data: Object.assign({}, ...parts.map((x) => x.data)) }
      return parseUggProfile(platform, listed, todo, details, seasonId)
    },
  }
}

export const ugg = createUgg()
