// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoints and the verified positional layout: docs/BUILD_SOURCES.md "Tier list + matchups".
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
import { STORE_MATCHUP_MIN } from './merge.ts'

const VERSIONS_URL = 'https://static.bigbrain.gg/assets/lol/riot_patch_update/prod/ugg/ugg-api-versions.json'
export const UGG_REGION: Record<TierRegion, string> = { GLOBAL: '12', KR: '3', EUW: '2', NA: '1', EUNE: '4' }
export const UGG_RANK: Record<TierBracket, string> = {
  ALL: '8',
  EMERALD_PLUS: '17',
  DIAMOND_PLUS: '11',
  MASTER_PLUS: '14',
}
const ROLES: Record<string, Role> = { '1': 'JUNGLE', '2': 'UTILITY', '3': 'BOTTOM', '4': 'TOP', '5': 'MIDDLE' }

/** rankings record: [wins, games, ...18 more fields not used]. */
type RankingRecord = [wins: number, games: number, ...rest: unknown[]]
/**
 * matchups record, from the OPPONENT's side: [opponentKey, opponentWins, games, opponent XP lead @15 (sum),
 * opponent gold lead @15 (sum), duo gold, opponent CS lead @15 (sum), ...8 more].
 */
type MatchupRecord = [
  opponentKey: number,
  opponentWins: number,
  games: number,
  xp: number,
  gold: number,
  duoGold: number,
  cs: number,
  ...rest: number[],
]
type Tree<T> = Record<string, Record<string, Record<string, T>>>
export type UggRankings = Tree<RankingRecord>
export type UggMatchups = Tree<[MatchupRecord[], string]>

const toPatch = (p: string) => p.replace('_', '.')
const scopes = () =>
  (Object.keys(UGG_REGION) as TierRegion[]).flatMap((region) =>
    (Object.keys(UGG_RANK) as TierBracket[]).map((bracket) => ({ region, bracket })),
  )

export function parseUggRankings(championKey: number, patch: string, data: UggRankings): TierCandidate[] {
  return scopes().flatMap(({ region, bracket }) =>
    Object.entries(data[UGG_REGION[region]]?.[UGG_RANK[bracket]] ?? {}).flatMap(([roleId, rec]) => {
      const role = ROLES[roleId]
      if (!role || !Array.isArray(rec) || !rec[1]) return []
      return [
        tierCandidateSchema.parse({
          source: 'ugg',
          championKey,
          role,
          bracket,
          region,
          patch: toPatch(patch),
          games: rec[1],
          wins: rec[0],
          pickRate: null,
          banRate: null,
        }),
      ]
    }),
  )
}

export function parseUggMatchups(championKey: number, patch: string, data: UggMatchups): MatchupCandidate[] {
  return scopes().flatMap(({ region, bracket }) =>
    Object.entries(data[UGG_REGION[region]]?.[UGG_RANK[bracket]] ?? {}).flatMap(([roleId, entry]) => {
      const role = ROLES[roleId]
      if (!role || !Array.isArray(entry?.[0])) return []
      return entry[0]
        .filter((r) => r[2] >= STORE_MATCHUP_MIN) // tiny samples are never stored; skip them early
        .map(([opponentKey, opponentWins, games, xp, gold, , cs]) =>
          // The file stores each record from the opponent's side: flip wins and leads to this champion's.
          matchupCandidateSchema.parse({
            source: 'ugg',
            championKey,
            opponentKey,
            role,
            bracket,
            region,
            patch: toPatch(patch),
            games,
            wins: games - opponentWins,
            goldAt15: -gold / games,
            xpAt15: -xp / games,
            csAt15: -cs / games,
          }),
        )
    }),
  )
}

export function createUgg(fetchJson: FetchJson = getJson): TierSource {
  return {
    id: 'ugg',
    async fetchPatch(patch, championKeys) {
      const manifest = (await fetchJson(VERSIONS_URL)) as Record<string, { rankings?: string; matchups?: string }>
      const p = patch.replace('.', '_')
      const v = manifest[p]
      if (!v?.rankings || !v.matchups) return null // u.gg hasn't published this patch yet
      const base = 'https://stats2.u.gg/lol/1.5'
      const out = { tiers: [] as TierCandidate[], matchups: [] as MatchupCandidate[] }
      let failed = 0
      for (const key of championKeys) {
        try {
          const r = (await fetchJson(`${base}/rankings/${p}/ranked_solo_5x5/${key}/${v.rankings}.json`)) as UggRankings
          out.tiers.push(...parseUggRankings(key, p, r))
          const m = (await fetchJson(`${base}/matchups/${p}/ranked_solo_5x5/${key}/${v.matchups}.json`)) as UggMatchups
          out.matchups.push(...parseUggMatchups(key, p, m))
        } catch (e) {
          // A champion newer than u.gg's files 403s; the rest of the patch still counts.
          failed++
          console.warn(`u.gg tiers ${key} ${p}: ${String(e)}`)
        }
      }
      if (failed === championKeys.length) throw new Error(`u.gg: every champion failed for ${patch}`)
      return out
    },
  }
}
