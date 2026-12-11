// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoints and fields: docs/BUILD_SOURCES.md "Tier list + matchups" → lolalytics.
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
import { lolalyticsSlugs } from '../builds/lolalytics.ts'
import { type FetchJson, getJson } from './fetch.ts'
import { ROLE_SHARE_MIN, STORE_MATCHUP_MIN } from './merge.ts'

export const LOLALYTICS_TIER: Record<TierBracket, string> = {
  ALL: 'all',
  EMERALD_PLUS: 'emerald_plus',
  DIAMOND_PLUS: 'diamond_plus',
  MASTER_PLUS: 'master_plus',
}
const REGION: Record<TierRegion, string> = { GLOBAL: 'all', KR: 'kr', EUW: 'euw', NA: 'na', EUNE: 'eune' }
const LANES: Record<string, Role> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  support: 'UTILITY',
}
/** Matchups cost one call per champion × lane × bracket, so they're pulled for GLOBAL only (u.gg covers regions). */
const MATCHUP_REGION: TierRegion = 'GLOBAL'

/** `ep=list`: every champion in one lane. Rates are percents; `pctLane` = share of the champion's games in this lane. */
export type LolalyticsList = {
  avgWr: number
  cid: Record<string, { games: number; wr: number; pr: number; br: number; pctLane: number }>
}
/** `ep=counter`: lane opponents; `vsWr` is the asked champion's win rate (percent) over `n` games. */
export type LolalyticsCounters = {
  stats: { avgWr: number }
  counters: { cid: number; vsWr: number; n: number }[]
}

const MEGA = 'https://a1.lolalytics.com/mega/?v=1&queue=ranked'
export const lolalyticsListUrl = (lane: string, bracket: TierBracket, region: TierRegion, patch: string) =>
  `${MEGA}&ep=list&patch=${patch}&lane=${lane}&tier=${LOLALYTICS_TIER[bracket]}&region=${REGION[region]}`
export const lolalyticsCounterUrl = (slug: string, lane: string, bracket: TierBracket, patch: string) =>
  `${MEGA}&ep=counter&patch=${patch}&c=${slug}&lane=${lane}&tier=${LOLALYTICS_TIER[bracket]}&region=${REGION[MATCHUP_REGION]}`

/**
 * lolalytics' average win rate sits above 50% (51.36% in Emerald+ on 16.24: its sample leans to the bracket's own
 * players). Shift every rate down by that excess before turning it into wins, so it doesn't lift the merged rates.
 */
const winsAt = (games: number, wrPct: number, avgWrPct: number) =>
  Math.min(games, Math.max(0, Math.round((games * (wrPct - (avgWrPct - 50))) / 100)))

export function parseLolalyticsList(
  lane: string,
  bracket: TierBracket,
  region: TierRegion,
  patch: string,
  res: LolalyticsList,
): TierCandidate[] {
  const role = LANES[lane]
  if (!role) return []
  return Object.entries(res.cid).flatMap(([key, c]) => {
    if (!c?.games) return []
    return [
      tierCandidateSchema.parse({
        source: 'lolalytics',
        championKey: Number(key),
        role,
        bracket,
        region,
        patch,
        games: c.games,
        wins: winsAt(c.games, c.wr, res.avgWr),
        pickRate: c.pr / 100,
        banRate: c.br / 100,
      }),
    ]
  })
}

export function parseLolalyticsCounters(
  championKey: number,
  lane: string,
  bracket: TierBracket,
  patch: string,
  res: LolalyticsCounters,
): MatchupCandidate[] {
  const role = LANES[lane]
  if (!role) return []
  return res.counters
    .filter((k) => k.n >= STORE_MATCHUP_MIN)
    .map((k) =>
      matchupCandidateSchema.parse({
        source: 'lolalytics',
        championKey,
        opponentKey: k.cid,
        role,
        bracket,
        region: MATCHUP_REGION,
        patch,
        games: k.n,
        wins: winsAt(k.n, k.vsWr, res.stats.avgWr),
        goldAt15: null,
        xpAt15: null,
        csAt15: null,
      }),
    )
}

/** A patch lolalytics doesn't have answers `{ status: 404 }` with HTTP 200. */
const served = (res: unknown): res is LolalyticsList =>
  typeof res === 'object' && res !== null && 'cid' in res && typeof res.cid === 'object'

export function createLolalytics(fetchJson: FetchJson = getJson): TierSource {
  const slugFor = lolalyticsSlugs(fetchJson)
  return {
    id: 'lolalytics',
    async fetchPatch(patch) {
      const out = { tiers: [] as TierCandidate[], matchups: [] as MatchupCandidate[] }
      // Lanes each champion really plays in GLOBAL, per bracket: the only ones worth a matchup call.
      const onRole: { championKey: number; lane: string; bracket: TierBracket }[] = []
      let ok = 0
      for (const region of Object.keys(REGION) as TierRegion[]) {
        for (const bracket of Object.keys(LOLALYTICS_TIER) as TierBracket[]) {
          for (const lane of Object.keys(LANES)) {
            const res = await fetchJson(lolalyticsListUrl(lane, bracket, region, patch)).catch((e) => {
              console.warn(`tiers lolalytics ${region} ${bracket} ${lane} ${patch}: ${e}`)
              return null
            })
            if (!served(res)) continue
            ok++
            out.tiers.push(...parseLolalyticsList(lane, bracket, region, patch, res))
            if (region !== MATCHUP_REGION) continue
            for (const [key, c] of Object.entries(res.cid)) {
              if (c?.games && c.pctLane / 100 >= ROLE_SHARE_MIN)
                onRole.push({ championKey: Number(key), lane, bracket })
            }
          }
        }
      }
      if (!ok) return null
      for (const { championKey, lane, bracket } of onRole) {
        try {
          const res = (await fetchJson(
            lolalyticsCounterUrl(await slugFor(championKey), lane, bracket, patch),
          )) as LolalyticsCounters
          if (Array.isArray(res?.counters)) {
            out.matchups.push(...parseLolalyticsCounters(championKey, lane, bracket, patch, res))
          }
        } catch (e) {
          // A new champion without a slug yet, or one failed call: keep the rest.
          console.warn(`tiers lolalytics counters ${championKey} ${lane} ${bracket} ${patch}: ${String(e)}`)
        }
      }
      return out
    },
  }
}
