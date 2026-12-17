// Ladder sync: Emerald IV → Challenger of one platform's Ranked Solo/Duo ladder → `crawl_players`.
import { type LadderPlayer, upsertLadder } from '@towerdive/db'
import type { ApexTier, Division, DivisionTier, RiotClient, Platform as RiotPlatform } from '@towerdive/riot'
import type { Platform } from '@towerdive/shared'

const QUEUE = 'RANKED_SOLO_5x5'
const APEX: ApexTier[] = ['CHALLENGER', 'GRANDMASTER', 'MASTER']
const DIVISION_TIERS: DivisionTier[] = ['DIAMOND', 'EMERALD']
const DIVISIONS: Division[] = ['I', 'II', 'III', 'IV']
/**
 * shortcut: ~205 entries a page, so 20 pages ≈ 4k players per division (the order is Riot's, not by LP); the crawler samples
 * anyway. Raise it (or drop it) once the budget shows room: a full Emerald I would be ~500 pages.
 */
export const LADDER_PAGES = 20

/** Fetches the whole Emerald+ ladder, then stores it in one go (a failed fetch leaves the previous snapshot untouched). */
export async function syncLadder(
  riot: RiotClient,
  db: Parameters<typeof upsertLadder>[0],
  platform: Platform,
  now: Date,
): Promise<number> {
  const p = platform.toLowerCase() as RiotPlatform
  // By puuid: a player moving between pages mid-sync appears twice, and one upsert can't touch a row twice.
  const players = new Map<string, LadderPlayer>()
  const add = (puuid: string | undefined, tier: LadderPlayer['tier'], division: LadderPlayer['division']) => {
    if (puuid) players.set(puuid, { puuid, tier, division })
  }
  for (const tier of APEX) for (const e of (await riot.apexLadder(p, tier, QUEUE)).entries) add(e.puuid, tier, null)
  for (const tier of DIVISION_TIERS)
    for (const division of DIVISIONS)
      for (let page = 1; page <= LADDER_PAGES; page++) {
        const entries = await riot.tierEntries(p, QUEUE, tier, division, page)
        if (!entries.length) break
        for (const e of entries) add(e.puuid, tier, division)
      }
  await upsertLadder(db, platform, [...players.values()], now)
  return players.size
}
