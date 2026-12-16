// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// Endpoints and shapes: docs/PROFILE_SOURCES.md#opgg.
import {
  isSummonersRiftQueue,
  type MatchCandidate,
  type ParticipantCandidate,
  type Platform,
  type ProfileCandidate,
  type ProfileSource,
  platformBySlug,
  profileCandidateSchema,
  queueById,
  type Rank,
  type RankQueue,
  type Role,
} from '@towerdive/shared'
import { expectOk, type Http, http, sleep } from './http.ts'

const BASE = 'https://lol-api-summoner.op.gg/api'
const SLUG = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<Platform, string>
const ROLE: Record<string, Role> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MIDDLE', ADC: 'BOTTOM', SUPPORT: 'UTILITY' }
const DIVISION = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' } as const
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

type TierInfo = { tier: string | null; division: 1 | 2 | 3 | 4 | null; lp: number | null }
type Summoner = {
  summoner_id: string
  puuid: string
  game_name: string
  tagline: string
  level: number
  profile_image_url: string
}
export type OpggSummary = {
  data: {
    summoner: Summoner & {
      league_stats: { game_type: string; tier_info: TierInfo; win: number | null; lose: number | null }[]
      most_champions: { champion_stats: { id: number; play: number; win: number }[] } | null
    }
  }
}
type OpggParticipant = {
  summoner: Pick<Summoner, 'puuid' | 'game_name' | 'tagline'> & Partial<Pick<Summoner, 'profile_image_url'>>
  champion_id: number
  team_key: 'BLUE' | 'RED'
  position?: string | null
  items: number[]
  trinket_item?: number | null
  spells?: number[] | null
  rune?: { primary_rune_id?: number | null; secondary_page_id?: number | null } | null
  stats: {
    kill: number
    death: number
    assist: number
    minion_kill?: number | null
    neutral_minion_kill?: number | null
    gold_earned: number
    total_damage_dealt_to_champions: number
    vision_score?: number | null
    result: string
  }
}
export type OpggGames = {
  data: {
    id: string
    /** Game end (Riot gameCreation + duration), second precision. */
    created_at: string
    queue_id: number
    meta_version: string
    game_length_second: number
    is_remake: boolean
    teams: { key: 'BLUE' | 'RED'; game_stat?: { dragon_first?: boolean } | null }[]
    participants: OpggParticipant[]
  }[]
  /** `last_game_created_at` = the `ended_at` for the next (older) page; null past the end. */
  meta?: { last_game_created_at: string | null } | null
}

function rankOf(s: OpggSummary['data']['summoner'], gameType: string, queue: RankQueue): Rank | null {
  const l = s.league_stats.find((x) => x.game_type === gameType)
  const t = l?.tier_info
  if (!l || !t?.tier || t.lp === null) return null
  return {
    queue,
    tier: t.tier as Rank['tier'],
    division: APEX.has(t.tier) || !t.division ? null : DIVISION[t.division],
    lp: t.lp,
    wins: l.win ?? 0,
    losses: l.lose ?? 0,
  }
}

/** op.gg only gives the icon as an image URL (".../profileIcon6498.jpg"). */
const iconId = (url: string | undefined) => {
  const n = /profileIcon(\d+)/.exec(url ?? '')?.[1]
  return n ? Number(n) : null
}

function participant(p: OpggParticipant, sr: boolean): ParticipantCandidate {
  const items = [...p.items, 0, 0, 0, 0, 0, 0].slice(0, 6)
  return {
    puuid: p.summoner.puuid || null,
    gameName: p.summoner.game_name,
    tagLine: p.summoner.tagline,
    profileIconId: iconId(p.summoner.profile_image_url),
    championKey: p.champion_id,
    team: p.team_key,
    role: sr ? (ROLE[p.position ?? ''] ?? null) : null,
    win: p.stats.result === 'WIN',
    kills: p.stats.kill,
    deaths: p.stats.death,
    assists: p.stats.assist,
    cs: (p.stats.minion_kill ?? 0) + (p.stats.neutral_minion_kill ?? 0),
    damage: p.stats.total_damage_dealt_to_champions,
    gold: p.stats.gold_earned,
    visionScore: p.stats.vision_score ?? 0,
    items: [...items, p.trinket_item ?? 0],
    ...(p.spells?.length === 2 && { spells: [p.spells[0] as number, p.spells[1] as number] }),
    ...(p.rune?.primary_rune_id && p.rune.secondary_page_id
      ? { keystone: p.rune.primary_rune_id, subStyle: p.rune.secondary_page_id }
      : {}),
  }
}

export function parseOpggProfile(summary: OpggSummary, games: OpggGames): ProfileCandidate {
  const s = summary.data.summoner
  const icon = /profileIcon(\d+)/.exec(s.profile_image_url)?.[1]
  const matches: MatchCandidate[] = games.data
    .filter((g) => g.queue_id in queueById && g.participants.length === 10)
    .map((g) => {
      const queue = queueById[g.queue_id as keyof typeof queueById]
      const sr = isSummonersRiftQueue(queue)
      const dragon = sr ? g.teams.find((t) => t.game_stat?.dragon_first) : undefined
      return {
        riotMatchId: null,
        sourceMatchId: g.id,
        queueId: g.queue_id,
        patch: g.meta_version,
        startedAt: new Date(Date.parse(g.created_at) - g.game_length_second * 1000).toISOString(),
        durationSec: g.game_length_second,
        remake: g.is_remake,
        firstDragon: dragon?.key ?? null,
        participants: g.participants.map((p) => participant(p, sr)),
      }
    })
  return profileCandidateSchema.parse({
    source: 'opgg',
    puuid: s.puuid || null,
    riotId: { gameName: s.game_name, tagLine: s.tagline },
    level: s.level || null,
    profileIconId: icon ? Number(icon) : null,
    rank: rankOf(s, 'SOLORANKED', 'RANKED_SOLO_5x5'),
    flexRank: rankOf(s, 'FLEXRANKED', 'RANKED_FLEX_SR'),
    // Season Solo/Duo, top 10, not split by role (merge assigns roles from match history); games and wins only.
    championPool: (s.most_champions?.champion_stats ?? []).map((c) => ({
      championKey: c.id,
      role: null,
      queue: 'RANKED_SOLO',
      games: c.play,
      wins: c.win,
      stats: null,
    })),
    matches,
  })
}

/** POST renewal makes op.gg re-pull from Riot; it answers 200 + delay while working, 202 once fresh (or on cooldown). */
async function renew(get: Http, url: string) {
  for (let i = 0; i < 10; i++) {
    const res = await get(url, { method: 'POST' })
    const body = res.body as { data?: { finish?: boolean; delay?: number } }
    if (res.status !== 200 || body.data?.finish !== false) return
    await sleep(Math.min(3000, body.data.delay ?? 1000))
  }
}

/**
 * Newest `depth` games, 20 a page, paging back with `ended_at`. A page can be short (op.gg's first page often is)
 * yet have older pages, so only an empty or all-seen page ends it.
 */
async function pages(get: Http, base: string, depth: number): Promise<OpggGames> {
  const data: OpggGames['data'] = []
  const seen = new Set<string>()
  let endedAt: string | null = null
  while (data.length < depth) {
    const u = `${base}/games?limit=20&game_type=total&hl=en_US${endedAt ? `&ended_at=${encodeURIComponent(endedAt)}` : ''}`
    const page = expectOk(u, await get(u)) as OpggGames
    const fresh = page.data.filter((g) => !seen.has(g.id))
    if (!fresh.length) break
    for (const g of fresh) seen.add(g.id)
    data.push(...fresh)
    endedAt = page.meta?.last_game_created_at ?? null
    if (!endedAt) break
  }
  return { data: data.slice(0, depth) }
}

export function createOpgg(get: Http = http): ProfileSource {
  return {
    id: 'opgg',
    async fetchProfile(platform, riotId, opts) {
      const region = SLUG[platform]
      const q = encodeURIComponent(`${riotId.gameName}#${riotId.tagLine}`)
      const searchUrl = `${BASE}/v3/${region}/summoners?riot_id=${q}&hl=en_US`
      const found = expectOk(searchUrl, await get(searchUrl)) as { data: Summoner[] }
      const id = found.data[0]?.summoner_id
      if (!id) return null
      const base = `${BASE}/${region}/summoners/${id}`
      // A failed renewal still leaves op.gg's last copy, which beats nothing.
      if (opts.renew) await renew(get, `${base}/renewal`).catch((e) => console.warn('op.gg renewal failed:', e))
      const summaryUrl = `${base}/summary?hl=en_US`
      const [summary, games] = await Promise.all([
        expectOk(summaryUrl, await get(summaryUrl)),
        pages(get, base, opts.depth),
      ])
      return parseOpggProfile(summary as OpggSummary, games)
    },
  }
}

export const opgg = createOpgg()
