// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and fields: docs/BUILD_SOURCES.md "Tier list + matchups" → deeplol.
// KR only (other platforms answer {}), and only "X+" brackets ("All" has no lane rows). Its `/champion/rank` tier
// list has no game counts, so the per-champion build call is the tier source: one call per champion × bracket.
import {
  type Role,
  type TierBracket,
  type TierCandidate,
  type TierSource,
  tierCandidateSchema,
} from '@towerdive/shared'
import { type FetchJson, getJson } from './fetch.ts'

const API = 'https://b2c-api-cdn.deeplol.gg'
export const DEEPLOL_TIER: Partial<Record<TierBracket, string>> = {
  EMERALD_PLUS: 'Emerald%2B',
  DIAMOND_PLUS: 'Diamond%2B',
  MASTER_PLUS: 'Master%2B',
}
const LANES: Record<string, Role> = {
  Top: 'TOP',
  Jungle: 'JUNGLE',
  Middle: 'MIDDLE',
  Bot: 'BOTTOM',
  Supporter: 'UTILITY',
}

export type DeeplolLanes = { build_by_lane?: Record<string, { games: number | null; win_rate: number }> }

export const deeplolUrl = (championKey: number, bracket: TierBracket, patch: string) =>
  `${API}/champion/build?champion_id=${championKey}&tier=${DEEPLOL_TIER[bracket]}&platform_id=KR&game_version=${patch}`

export function parseDeeplolLanes(
  championKey: number,
  bracket: TierBracket,
  patch: string,
  res: DeeplolLanes,
): TierCandidate[] {
  return Object.entries(LANES).flatMap(([lane, role]) => {
    const l = res.build_by_lane?.[lane]
    if (!l || typeof l.games !== 'number' || !l.games) return []
    return [
      tierCandidateSchema.parse({
        source: 'deeplol',
        championKey,
        role,
        bracket,
        region: 'KR',
        patch,
        games: l.games,
        wins: Math.round(l.games * l.win_rate),
        pickRate: null,
        banRate: null,
      }),
    ]
  })
}

export function createDeeplol(fetchJson: FetchJson = getJson): TierSource {
  return {
    id: 'deeplol',
    async fetchPatch(patch, championKeys) {
      const v = (await fetchJson(`${API}/champion/version?cnt=3`)) as { game_version_list?: string[] }
      if (!v.game_version_list?.includes(patch)) return null
      const tiers: TierCandidate[] = []
      let failed = 0
      const brackets = Object.keys(DEEPLOL_TIER) as TierBracket[]
      for (const key of championKeys) {
        for (const bracket of brackets) {
          try {
            tiers.push(
              ...parseDeeplolLanes(
                key,
                bracket,
                patch,
                (await fetchJson(deeplolUrl(key, bracket, patch))) as DeeplolLanes,
              ),
            )
          } catch (e) {
            failed++
            console.warn(`tiers deeplol ${key} ${bracket} ${patch}: ${String(e)}`)
          }
        }
      }
      if (championKeys.length && failed === championKeys.length * brackets.length) {
        throw new Error(`deeplol: every call failed for ${patch}`)
      }
      return { tiers, matchups: [] }
    },
  }
}
