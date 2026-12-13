import type { ProfileWrite } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import type { Platform, ProfileCandidate, ProfileRefreshJob, ProfileSource, RiotId } from '@towerdive/shared'
import { blitz } from './blitz.ts'
import { deeplol } from './deeplol.ts'
import { type ChampionLookup, mergeProfile, type StoredMatchRef } from './merge.ts'
import { opgg } from './opgg.ts'
import { riotGapFill } from './riot.ts'
import { ugg } from './ugg.ts'
import { xdx } from './xdx.ts'

export const PROFILE_SOURCES: ProfileSource[] = [opgg, ugg, blitz, deeplol, xdx]

/** No scraper and no Riot lookup knows this Riot ID: don't retry. */
export class PlayerNotFound extends Error {}

export type RefreshDeps = {
  sources?: ProfileSource[]
  /** null without RIOT_API_KEY: profiles are scrapers-only. */
  riot: RiotClient | null
  champions: () => Promise<ChampionLookup>
  stored: (platform: Platform, riotId: RiotId) => Promise<StoredMatchRef[]>
  save: (w: ProfileWrite) => Promise<void>
  now?: () => Date
  /** One source's fetch finished (ok = it didn't throw): the admin panel's per-source record. */
  onResult?: (id: string, ok: boolean) => void
}

/**
 * Scrape every source, let Riot fill what they lack, merge, save.
 * One source failing still saves the rest; all failing throws so BullMQ retries.
 */
export async function refreshProfile(job: ProfileRefreshJob, deps: RefreshDeps) {
  const { platform, riotId, renew } = job
  const sources = deps.sources ?? PROFILE_SOURCES
  const stored = await deps.stored(platform, riotId)
  const knownMatchIds = new Set(stored.map((s) => s.id).filter((id) => !id.startsWith('opgg:')))
  const results = await Promise.allSettled(
    sources.map((s) => s.fetchProfile(platform, riotId, { knownMatchIds, renew })),
  )
  sources.forEach((s, i) => {
    deps.onResult?.(s.id, results[i]?.status === 'fulfilled')
  })
  const failed = sources.flatMap((s, i) => {
    const r = results[i]
    return r?.status === 'rejected' ? [`${s.id}: ${String(r.reason)}`] : []
  })
  const candidates = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))

  let riotFound = false
  if (deps.riot) {
    try {
      const c = await riotGapFill(deps.riot, platform, riotId, candidates, knownMatchIds)
      if (c) {
        candidates.push(c)
        riotFound = true
      }
    } catch (e) {
      failed.push(`riot: ${String(e)}`)
    }
  }
  if (!candidates.length) {
    const who = `${riotId.gameName}#${riotId.tagLine} on ${platform}`
    if (failed.length) throw new Error(`every profile source failed for ${who}: ${failed.join('; ')}`)
    throw new PlayerNotFound(`not found: ${who}`)
  }
  const write = mergeProfile({
    platform,
    candidates: candidates as ProfileCandidate[],
    stored,
    champion: await deps.champions(),
    now: deps.now?.() ?? new Date(),
  })
  await deps.save(write)
  return { matches: write.matches.length, sources: write.account.sources, riot: riotFound, failed }
}
