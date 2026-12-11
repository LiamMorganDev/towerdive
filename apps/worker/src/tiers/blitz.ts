// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and fields: docs/BUILD_SOURCES.md "Tier list + matchups" → Blitz.
import {
  type Role,
  type TierBracket,
  type TierCandidate,
  type TierRegion,
  type TierSource,
  tierCandidateSchema,
} from '@towerdive/shared'
import { type FetchJson, getJson } from './fetch.ts'

const REGION: Record<TierRegion, string> = { GLOBAL: 'WORLD', KR: 'KR', EUW: 'EUW', NA: 'NA', EUNE: 'EUNE' }
const POSITIONS: Record<string, Role> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MIDDLE: 'MIDDLE',
  BOTTOM: 'BOTTOM',
  UTILITY: 'UTILITY',
}
/** "X+" rows (filters `rank_plus_individual_position`). */
const PLUS: Partial<Record<string, TierBracket>> = {
  'EMERALD+': 'EMERALD_PLUS',
  'DIAMOND+': 'DIAMOND_PLUS',
  'MASTER+': 'MASTER_PLUS',
}
/** Single-rank rows (filters `rank_individual_position`); all of them summed = the ALL bracket. */
const RANKS = new Set([
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
])

export type BlitzRow = {
  champion_id: number
  individual_position: string
  patch: string
  tier: string
  filters: string
  games: number
  win_rate: number
  pick_rate: number | null
  champion_ban_rate: number | null
}
export type BlitzPostmatch = { data: BlitzRow[] }

const COLUMNS = 'champion_id,individual_position,patch,tier,filters,games,win_rate,pick_rate,champion_ban_rate'
/** No `tier` filter: one call answers every rank and "X+" bracket of the region. Newest patch only. */
export const blitzUrl = (region: TierRegion) =>
  `https://data.v2.iesdev.com/api/v1/query_objects/prod/lol/champion_postmatch_stats?queue_id=RANKED_SOLO_5X5&region=${REGION[region]}&columns=${encodeURIComponent(COLUMNS)}`

export function parseBlitz(region: TierRegion, patch: string, res: BlitzPostmatch): TierCandidate[] {
  const out: TierCandidate[] = []
  const all = new Map<string, { championKey: number; role: Role; games: number; wins: number }>()
  for (const r of res.data) {
    const role = POSITIONS[r.individual_position]
    if (r.patch !== patch || !role || !r.games) continue
    const wins = Math.round(r.games * r.win_rate)
    // Regional calls suffix the filter name: `rank_plus_individual_position_region`.
    const filters = r.filters.replace(/_region$/, '')
    const bracket = filters === 'rank_plus_individual_position' ? PLUS[r.tier] : undefined
    if (bracket) {
      out.push(
        tierCandidateSchema.parse({
          source: 'blitz',
          championKey: r.champion_id,
          role,
          bracket,
          region,
          patch,
          games: r.games,
          wins,
          pickRate: r.pick_rate,
          banRate: r.champion_ban_rate,
        }),
      )
    } else if (filters === 'rank_individual_position' && RANKS.has(r.tier)) {
      const k = `${r.champion_id}|${role}`
      const a = all.get(k) ?? { championKey: r.champion_id, role, games: 0, wins: 0 }
      a.games += r.games
      a.wins += wins
      all.set(k, a)
    }
  }
  for (const a of all.values()) {
    // Per-rank pick/ban rates don't add up to an all-ranks rate; leave them out.
    out.push(
      tierCandidateSchema.parse({
        source: 'blitz',
        ...a,
        bracket: 'ALL',
        region,
        patch,
        pickRate: null,
        banRate: null,
      }),
    )
  }
  return out
}

export function createBlitz(fetchJson: FetchJson = getJson): TierSource {
  return {
    id: 'blitz',
    async fetchPatch(patch) {
      const tiers: TierCandidate[] = []
      for (const region of Object.keys(REGION) as TierRegion[]) {
        try {
          tiers.push(...parseBlitz(region, patch, (await fetchJson(blitzUrl(region))) as BlitzPostmatch))
        } catch (e) {
          console.warn(`tiers blitz ${region} ${patch}: ${String(e)}`)
        }
      }
      // Blitz serves its newest patch only; any other patch has no rows.
      return tiers.length ? { tiers, matchups: [] } : null
    },
  }
}
