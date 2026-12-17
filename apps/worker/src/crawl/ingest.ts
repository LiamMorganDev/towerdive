// Riot crawler ingest: one match-v5 game + its timeline → derived rows (never the raw payloads).
import { type CrawledMatch, markCrawled, saveCrawledMatch, storedMatchStarts } from '@towerdive/db'
import type { RiotClient, RiotMatch, Platform as RiotPlatform, RiotTimeline } from '@towerdive/riot'
import { isSummonersRiftQueue, type Platform, queueById, type RankSnapshot } from '@towerdive/shared'
import { bySlot, type ChampionLookup, participantRow, placements, withRoles } from '../profiles/merge.ts'
import { parseRiotMatch } from '../profiles/riot.ts'
import { participantExtras } from './timeline.ts'

/** Ranked Solo/Duo only: the games the tier list and builds are about. */
export const SOLO_QUEUE_ID = 420
/** shortcut: newest games per player per visit, so one player never eats the call budget; raise with the budget. */
export const MATCHES_PER_PLAYER = 10
type Tier = RankSnapshot['tier']

/** match-v5 + timeline → rows; null for games we don't store (not ranked solo, remakes, not 10 players). */
export function toCrawledMatch(
  platform: Platform,
  m: RiotMatch,
  tl: RiotTimeline,
  champion: ChampionLookup,
  tier: Tier,
): CrawledMatch | null {
  const c = parseRiotMatch(m)
  if (!c || c.queueId !== SOLO_QUEUE_ID || c.remake) return null
  const queue = queueById[c.queueId as keyof typeof queueById]
  const ordered = withRoles(c.participants).sort(bySlot)
  const place = placements(ordered)
  const extras = participantExtras(m, tl, ordered, champion)
  const startedAt = new Date(c.startedAt)
  return {
    tier,
    row: {
      id: m.metadata.matchId,
      platform,
      queue,
      patch: c.patch,
      season: Number(c.patch.split('.')[0]),
      startedAt,
      durationSec: c.durationSec,
      remake: false,
      winningTeam: ordered.find((p) => p.win)?.team ?? 'BLUE',
      firstDragon: isSummonersRiftQueue(queue) ? (c.firstDragon ?? 'NONE') : null,
    },
    participants: ordered.map((p, slot) => ({
      ...participantRow(p, slot, place[slot] as number, champion(p.championKey)),
      ...extras(p),
    })),
  }
}

export type IngestDeps = {
  /** Always the low-priority lane: the crawler yields to profile / live calls. */
  riot: RiotClient
  db: Parameters<typeof markCrawled>[0]
  champion: ChampionLookup
  now: () => Date
  /** A game skipped after Riot failed for it. */
  onError?: (error: unknown) => void
}

/** Newest ranked-solo games of one sampled player → stored, then the player's cursor moves. Returns how many games were stored. */
export async function ingestPlayer(
  deps: IngestDeps,
  p: { platform: Platform; puuid: string; tier: Tier; matchCursor: Date | null },
): Promise<number> {
  const { db, riot, champion } = deps
  const rp = p.platform.toLowerCase() as RiotPlatform
  let stored = 0
  let newest: Date | null = null
  // Always rotate the player (even when Riot errors), or one bad puuid would be re-sampled first on every tick.
  try {
    const ids = await riot.matchIdsByPuuid(rp, p.puuid, {
      count: MATCHES_PER_PLAYER,
      queue: SOLO_QUEUE_ID,
      ...(p.matchCursor && { startTime: Math.floor(p.matchCursor.getTime() / 1000) }),
    })
    const known = await storedMatchStarts(db, ids)
    // The cursor moves to the newest game handled: stored, skipped on purpose (remake, not ranked solo) or saved now. A game whose
    // fetch threw is retried next visit only while no newer game was handled; shortcut: otherwise it is dropped (it is not worth a retry queue).
    const keep = (d: Date) => {
      if (!newest || d > newest) newest = d
    }
    for (const d of known.values()) keep(d)
    for (const id of ids) {
      if (known.has(id)) continue
      try {
        const [m, tl] = await Promise.all([riot.match(rp, id), riot.timeline(rp, id)])
        const row = toCrawledMatch(p.platform, m, tl, champion, p.tier)
        if (!row) {
          keep(new Date(m.info.gameCreation)) // skipped on purpose: don't fetch it again every visit
          continue
        }
        if (await saveCrawledMatch(db, row, deps.now())) stored++
        keep(row.row.startedAt)
      } catch (e) {
        console.error(`crawl ${id}:`, e)
        deps.onError?.(e)
      }
    }
  } finally {
    await markCrawled(db, p.platform, p.puuid, deps.now(), newest)
  }
  return stored
}
