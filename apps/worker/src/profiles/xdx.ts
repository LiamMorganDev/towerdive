// PoC scraper (SPEC §2): private deploy only, replaced by the Riot API before public launch.
// Endpoint and shape: docs/PROFILE_SOURCES.md#xdxgg. xdx's puuid is its own: never used (see merge).
// shortcut: `statssingle` (per-champion stats) isn't decoded; no champion pool from xdx.
import {
  type Platform,
  type ProfileCandidate,
  type ProfileSource,
  platformBySlug,
  profileCandidateSchema,
  type RiotId,
} from '@towerdive/shared'
import { expectOk, type Http, http } from './http.ts'
import { queueRank, soloRank } from './rank.ts'

const BASE = 'https://p1.xdx.gg/rid/1'

/** Numbers come as strings; empty rank fields = unranked. `modified-ranks` can be weeks old. */
export type XdxProfile = {
  'solo-tier': string
  'solo-division': string
  'solo-lp': string
  'solo-wins': string
  'solo-losses': string
  /** Same as solo-*; absent in trimmed fixtures (= no opinion). */
  'flex-tier'?: string
  'flex-division'?: string
  'flex-lp'?: string
  'flex-wins'?: string
  'flex-losses'?: string
  region: string
  name: string
  level: string
  icon: string
  /** [gameId, championId, queueId, gameCreation (unix s)]; the oldest entries are just [gameId]. */
  matches: [number, number?, number?, number?][]
}

const slug = (id: RiotId) => `${id.gameName}-${id.tagLine}`.toLowerCase().replace(/\s/g, '')

/** xdx's slug has no region and can resolve to someone else: only accept the exact Riot ID on this platform. */
export function parseXdx(platform: Platform, riotId: RiotId, x: XdxProfile): ProfileCandidate | null {
  const i = x.name?.lastIndexOf('#') ?? -1
  if (i < 0 || platformBySlug[x.region as keyof typeof platformBySlug] !== platform) return null
  const [gameName, tagLine] = [x.name.slice(0, i), x.name.slice(i + 1)]
  if (slug({ gameName, tagLine }) !== slug(riotId)) return null
  return profileCandidateSchema.parse({
    source: 'xdx',
    puuid: null,
    riotId: { gameName, tagLine },
    level: Number(x.level) || null,
    profileIconId: Number(x.icon),
    rank: soloRank(
      x['solo-tier'],
      x['solo-division'],
      Number(x['solo-lp']),
      Number(x['solo-wins']),
      Number(x['solo-losses']),
    ),
    flexRank:
      x['flex-tier'] === undefined
        ? undefined
        : queueRank(
            'RANKED_FLEX_SR',
            x['flex-tier'],
            x['flex-division'],
            Number(x['flex-lp']),
            Number(x['flex-wins']),
            Number(x['flex-losses']),
          ),
    matches: [],
    matchRefs: (x.matches ?? []).map(([gameId, , , created]) => ({
      riotMatchId: `${platform}_${gameId}`,
      startedAt: created ? new Date(created * 1000).toISOString() : undefined,
    })),
  })
}

export function createXdx(get: Http = http): ProfileSource {
  return {
    id: 'xdx',
    async fetchProfile(platform, riotId) {
      // Unknown players answer `200 {}`.
      const x = expectOk(BASE, await get(`${BASE}/${encodeURIComponent(slug(riotId))}`)) as XdxProfile
      return parseXdx(platform, riotId, x)
    },
  }
}

export const xdx = createXdx()
