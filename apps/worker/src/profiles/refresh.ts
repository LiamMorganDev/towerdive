import type { ProfileWrite } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import {
  HISTORY_GAMES,
  type Platform,
  type ProfileCandidate,
  type ProfileRefreshJob,
  type ProfileSource,
  RECENT_GAMES,
  type RiotId,
} from '@towerdive/shared'
import { blitz } from './blitz.ts'
import { deeplol } from './deeplol.ts'
import { type ChampionLookup, mergeProfile, type StoredMatchRef } from './merge.ts'
import { opgg } from './opgg.ts'
import { riotGapFill, TIMELINES } from './riot.ts'
import { ugg } from './ugg.ts'
import { xdx } from './xdx.ts'

export const PROFILE_SOURCES: ProfileSource[] = [opgg, ugg, blitz, deeplol, xdx]

const RIOT_MATCH_ID = /^[A-Z0-9]+_\d+$/

/**
 * Stored Riot-id games without spells/runes (unless a scraper just returned them with) or without timeline fields, newest first.
 * shortcut: an SR game whose timeline never yields a skill order keeps coming back (bounded by BACKFILL); drop it if that starves others.
 */
export function kitBackfill(stored: StoredMatchRef[], scraped: ProfileCandidate[]): string[] {
  const covered = scraped.flatMap((c) =>
    c.matches.filter((m) => m.participants.some((p) => p.keystone !== undefined)).map((m) => Date.parse(m.startedAt)),
  )
  return stored
    .filter((s) => RIOT_MATCH_ID.test(s.id))
    .filter(
      (s) =>
        s.tl === false || (s.kit === false && !covered.some((t) => Math.abs(t - Date.parse(s.startedAt)) <= 60_000)),
    )
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .map((s) => s.id)
}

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
 * Scrape every source and ask Riot (primary), merge, save.
 * One source failing still saves the rest; all failing throws so BullMQ retries.
 * `history` (set by the api): recent lists each source's newest page; deep and full page back `HISTORY_GAMES`; full
 * also renews and re-fetches games already stored (the save overwrites them). `light` (live game): see the job schema.
 */
export async function refreshProfile(job: ProfileRefreshJob, deps: RefreshDeps) {
  const { platform, riotId, history } = job
  const full = history === 'full'
  const renew = job.renew || full
  const sources = deps.sources ?? PROFILE_SOURCES
  const stored = await deps.stored(platform, riotId)
  const depth = history === 'recent' ? RECENT_GAMES : HISTORY_GAMES
  const knownMatchIds = new Set(full ? [] : stored.map((s) => s.id).filter((id) => !id.startsWith('opgg:')))
  const results = await Promise.allSettled(
    sources.map((s) => s.fetchProfile(platform, riotId, { knownMatchIds, renew, depth })),
  )
  sources.forEach((s, i) => {
    deps.onResult?.(s.id, results[i]?.status === 'fulfilled')
  })
  const failed = sources.flatMap((s, i) => {
    const r = results[i]
    return r?.status === 'rejected' ? [`${s.id}: ${String(r.reason)}`] : []
  })
  const candidates = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))

  const champion = await deps.champions()
  let riotFound = false
  // Light (live-triggered) stays on the normal lane: the live page's win rates are top priority; skipping backfill/timelines keeps it cheap.
  const riot = deps.riot
  if (riot) {
    try {
      const c = await riotGapFill(
        riot,
        platform,
        riotId,
        candidates,
        knownMatchIds,
        depth,
        champion,
        job.light ? [] : kitBackfill(stored, candidates),
        job.light ? 0 : TIMELINES,
      )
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
    champion,
    now: deps.now?.() ?? new Date(),
  })
  // Stored under another puuid (op.gg's) than the Riot one, and Riot lists a game we stored: the same account, so its rows move over.
  const owner = stored[0]?.owner
  const riotC = candidates.find((c) => c.source === 'riot')
  if (owner && riotC?.puuid && owner !== riotC.puuid) {
    const listed = new Set(riotC.matchRefs?.map((r) => r.riotMatchId))
    if (stored.some((s) => RIOT_MATCH_ID.test(s.id) && listed.has(s.id)))
      write.aliases = [...new Set([...(write.aliases ?? []), owner])]
  }
  await deps.save(write)
  return { matches: write.matches.length, sources: write.account.sources, riot: riotFound, failed }
}
