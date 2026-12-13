import { type Db, KEEP_TIER_PATCHES, replaceTierPatch, tierPatches, tierRanks, trimTierPatches } from '@towerdive/db'
import type { MatchupRow, TierRow, TierSource } from '@towerdive/shared'
import type { Job } from 'bullmq'
import { allSources, type SourceControl } from '../admin.ts'
import { championKeys } from '../builds/refresh.ts'
import { championLookup } from '../profiles/champions.ts'
import { createBlitz } from './blitz.ts'
import { createDeeplol } from './deeplol.ts'
import { getJson, throttled } from './fetch.ts'
import { createLolalytics } from './lolalytics.ts'
import { type ChampionIds, mergeTiers, type PrevRanks, prevRankKey } from './merge.ts'
import { createOpgg } from './opgg.ts'
import { createUgg } from './ugg.ts'

/** Own queue so the long scrape never blocks builds or profiles. */
export const TIERS_QUEUE = 'tiers'
export { TIERS_EVERY_MS } from '@towerdive/db'

/** Store the merged rows of one patch; read the previous patch's places for rank change. */
export type TierStore = {
  patches(): Promise<string[]>
  ranks(patch: string): Promise<PrevRanks>
  replace(patch: string, rows: { tiers: TierRow[]; matchups: MatchupRow[] }): Promise<void>
  trim(keep: string[]): Promise<void>
}

/**
 * The daily pull: the live patch always, the previous patch only until it's stored once (then frozen).
 * Patches come from Data Dragon (current = newest, previous = the one before). Older patches are trimmed.
 */
export async function refreshTiers(
  store: TierStore,
  sources: TierSource[],
  live: { patches: string[]; championKeys: number[]; championId: ChampionIds },
  onResult?: (id: string, ok: boolean) => void,
): Promise<Record<string, { tiers: number; matchups: number; sources: string[] } | 'frozen' | 'no data'>> {
  const [current, previous] = live.patches
  if (!current) throw new Error('no live patch')
  const stored = await store.patches()
  const out: Awaited<ReturnType<typeof refreshTiers>> = {}
  // Previous first, so the current patch's rank change can read its places.
  for (const patch of [previous, current]) {
    if (!patch) continue
    if (patch !== current && stored.includes(patch)) {
      out[patch] = 'frozen'
      continue
    }
    const fetched = []
    for (const s of sources) {
      try {
        const r = await s.fetchPatch(patch, live.championKeys)
        onResult?.(s.id, true)
        if (r) fetched.push({ id: s.id, ...r })
      } catch (e) {
        onResult?.(s.id, false)
        console.error(`tiers ${s.id} ${patch}:`, e)
      }
    }
    if (!fetched.length) {
      out[patch] = 'no data'
      continue
    }
    const prev = previous && patch === current ? await store.ranks(previous) : new Map()
    const merged = mergeTiers(
      patch,
      { tiers: fetched.flatMap((f) => f.tiers), matchups: fetched.flatMap((f) => f.matchups) },
      live.championId,
      prev,
    )
    await store.replace(patch, merged)
    out[patch] = { tiers: merged.tiers.length, matchups: merged.matchups.length, sources: fetched.map((f) => f.id) }
  }
  await store.trim(live.patches.slice(0, KEEP_TIER_PATCHES))
  return out
}

/** "16.24.1" → "16.24", newest first, the first KEEP_TIER_PATCHES distinct. */
export async function livePatches(fetchJson = getJson): Promise<string[]> {
  const versions = (await fetchJson('https://ddragon.leagueoflegends.com/api/versions.json')) as string[]
  return [...new Set(versions.map((v) => v.split('.').slice(0, 2).join('.')))].slice(0, KEEP_TIER_PATCHES)
}

export function dbTierStore(db: Db): TierStore {
  return {
    patches: () => tierPatches(db),
    ranks: async (patch) => new Map((await tierRanks(db, patch)).map((r) => [prevRankKey(r), r.rank])),
    replace: (patch, rows) => replaceTierPatch(db, patch, rows),
    trim: (keep) => trimTierPatches(db, keep),
  }
}

export function tiersProcessor(db: Db, control: SourceControl = allSources) {
  return async (job: Job) => {
    if (job.name !== 'tiers:all') throw new Error(`unknown tiers job ${job.name}`)
    // One gate for every source: at most one request a second.
    const fetchJson = throttled(getJson, 1000)
    const sources = await control.enabled([
      createOpgg(fetchJson),
      createUgg(fetchJson),
      createBlitz(fetchJson),
      createLolalytics(fetchJson),
      createDeeplol(fetchJson),
    ])
    if (sources.length === 0) return { skipped: 'every tier source is switched off' }
    const [patches, lookup, keys] = await Promise.all([livePatches(), championLookup(), championKeys()])
    return refreshTiers(
      dbTierStore(db),
      sources,
      {
        patches,
        championKeys: keys,
        championId: (key) => lookup(key).id,
      },
      (id, ok) => void control.record(id, ok),
    )
  }
}
