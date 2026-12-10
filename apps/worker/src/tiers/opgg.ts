// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and fields: docs/BUILD_SOURCES.md "Tier list + matchups".
import {
  type MatchupCandidate,
  matchupCandidateSchema,
  type Role,
  type TierBracket,
  type TierCandidate,
  type TierRegion,
  type TierSource,
  tierCandidateSchema,
} from '@towerdive/shared'
import { type FetchJson, getJson } from './fetch.ts'

export const OPGG_TIER: Record<TierBracket, string> = {
  ALL: 'all',
  EMERALD_PLUS: 'emerald_plus',
  DIAMOND_PLUS: 'diamond_plus',
  MASTER_PLUS: 'master_plus',
}
const POSITIONS: Record<string, Role> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MID: 'MIDDLE',
  ADC: 'BOTTOM',
  SUPPORT: 'UTILITY',
}
const REGIONS: TierRegion[] = ['GLOBAL', 'KR', 'EUW', 'NA', 'EUNE']

export type OpggTiers = {
  meta: { version: string }
  data: {
    id: number
    positions: {
      name: string
      stats: { play: number; win_rate: number; pick_rate: number; ban_rate: number }
      /** Top 3 worst matchups; `win` = this champion's wins against `champion_id`. */
      counters: { champion_id: number; play: number; win: number }[]
    }[]
  }[]
}

export const opggTiersUrl = (region: TierRegion, bracket: TierBracket, patch: string) =>
  `https://lol-api-champion.op.gg/api/${region}/champions/ranked?tier=${OPGG_TIER[bracket]}&version=${patch}`

export function parseOpggTiers(
  region: TierRegion,
  bracket: TierBracket,
  res: OpggTiers,
): { tiers: TierCandidate[]; matchups: MatchupCandidate[] } {
  const patch = res.meta.version
  const tiers: TierCandidate[] = []
  const matchups: MatchupCandidate[] = []
  for (const c of res.data) {
    for (const p of c.positions) {
      const role = POSITIONS[p.name]
      if (!role || !p.stats.play) continue
      const scope = { championKey: c.id, role, bracket, region, patch }
      tiers.push(
        tierCandidateSchema.parse({
          source: 'opgg',
          ...scope,
          games: p.stats.play,
          wins: Math.round(p.stats.play * p.stats.win_rate),
          pickRate: p.stats.pick_rate,
          banRate: p.stats.ban_rate,
        }),
      )
      for (const k of p.counters) {
        matchups.push(
          matchupCandidateSchema.parse({
            source: 'opgg',
            ...scope,
            opponentKey: k.champion_id,
            games: k.play,
            wins: k.win,
            goldAt15: null,
            xpAt15: null,
            csAt15: null,
          }),
        )
      }
    }
  }
  return { tiers, matchups }
}

export function createOpgg(fetchJson: FetchJson = getJson): TierSource {
  return {
    id: 'opgg',
    async fetchPatch(patch) {
      const out = { tiers: [] as TierCandidate[], matchups: [] as MatchupCandidate[] }
      let served = 0
      for (const region of REGIONS) {
        for (const bracket of Object.keys(OPGG_TIER) as TierBracket[]) {
          // A region that hasn't opened a patch yet answers 422; skip it, keep the rest.
          const res = (await fetchJson(opggTiersUrl(region, bracket, patch)).catch((e) => {
            console.warn(`tiers opgg ${region} ${bracket} ${patch}: ${e}`)
            return null
          })) as OpggTiers | null
          if (!res) continue
          // op.gg answers an unknown version with its own default patch; don't file that under `patch`.
          if (res.meta?.version !== patch) continue
          served++
          const r = parseOpggTiers(region, bracket, res)
          out.tiers.push(...r.tiers)
          out.matchups.push(...r.matchups)
        }
      }
      return served ? out : null
    },
  }
}
