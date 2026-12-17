// Riot crawler ingest: one match-v5 game + its timeline → derived rows (never the raw payloads).
import { type CrawledMatch, markCrawled, saveCrawledMatch, storedMatchStarts } from '@towerdive/db'
import type { RiotClient, RiotMatch, Platform as RiotPlatform, RiotTimeline } from '@towerdive/riot'
import {
  type ItemPurchase,
  isSummonersRiftQueue,
  type ParticipantTimeline,
  type Platform,
  participantTimelineSchema,
  queueById,
  type RankSnapshot,
} from '@towerdive/shared'
import { bySlot, type ChampionLookup, participantRow, placements, withRoles } from '../profiles/merge.ts'
import { parseRiotMatch } from '../profiles/riot.ts'

/** Ranked Solo/Duo only: the games the tier list and builds are about. */
export const SOLO_QUEUE_ID = 420
/** shortcut: newest games per player per visit, so one player never eats the call budget; raise with the budget. */
export const MATCHES_PER_PLAYER = 10
type Tier = RankSnapshot['tier']
const SKILLS = ['Q', 'W', 'E', 'R'] as const

type Events = RiotTimeline['info']['frames'][number]['events']

/** Items bought in order; an undone purchase and a sold item drop out (an undone sale is ignored: no time to restore it at). */
function purchasesOf(events: Events): ItemPurchase[] {
  const out: ItemPurchase[] = []
  const drop = (itemId: number) => {
    const i = out.findLastIndex((x) => x.itemId === itemId)
    if (i >= 0) out.splice(i, 1)
  }
  for (const e of events) {
    if (e.type === 'ITEM_PURCHASED' && e.itemId) out.push({ itemId: e.itemId, atSec: Math.floor(e.timestamp / 1000) })
    else if (e.type === 'ITEM_UNDO' && e.beforeId) drop(e.beforeId)
    else if (e.type === 'ITEM_SOLD' && e.itemId) drop(e.itemId)
  }
  return out
}

/** Timeline-derived fields of one participant (`participantId` 1-10). */
function timelineOf(
  tl: RiotTimeline,
  pid: number,
): Pick<ParticipantTimeline, 'skillOrder' | 'itemPurchases' | 'goldAt15' | 'csAt15' | 'xpAt15'> {
  const mine = tl.info.frames.flatMap((f) => f.events.filter((e) => e.participantId === pid))
  const skills = mine.flatMap((e) => {
    const s = e.type === 'SKILL_LEVEL_UP' && e.levelUpType !== 'EVOLVE' ? SKILLS[(e.skillSlot ?? 0) - 1] : undefined
    return s ? [s] : []
  })
  const f15 = tl.info.frames[15]
  // The last frame is the game's end: it only counts as 15:00 if the game really lasted that long.
  const at = f15 && f15.timestamp >= 15 * tl.info.frameInterval ? f15.participantFrames[String(pid)] : undefined
  return {
    skillOrder: skills.length ? skills : null,
    itemPurchases: purchasesOf(mine),
    goldAt15: at?.totalGold ?? null,
    csAt15: at ? at.minionsKilled + at.jungleMinionsKilled : null,
    xpAt15: at?.xp ?? null,
  }
}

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
  const raw = new Map(m.info.participants.map((p) => [p.puuid, p]))
  const pidOf = new Map(tl.info.participants.map((p) => [p.puuid, p.participantId]))
  const ordered = withRoles(c.participants).sort(bySlot)
  const place = placements(ordered)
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
    participants: ordered.map((p, slot) => {
      const perks = raw.get(p.puuid ?? '')?.perks
      const selections = (i: number) => perks?.styles[i]?.selections.map((s) => s.perk) ?? []
      const six = [...selections(0), ...selections(1)]
      const shards = perks?.statPerks && [perks.statPerks.offense, perks.statPerks.flex, perks.statPerks.defense]
      const pid = pidOf.get(p.puuid ?? '')
      const foe = p.role ? ordered.find((x) => x.team !== p.team && x.role === p.role) : undefined
      const extra: ParticipantTimeline = {
        primaryStyle: perks?.styles[0]?.style ?? null,
        perks: six.length === 6 ? six : null,
        shards: shards ?? null,
        ...(pid === undefined
          ? { skillOrder: null, itemPurchases: null, goldAt15: null, csAt15: null, xpAt15: null }
          : timelineOf(tl, pid)),
        laneOpponentPuuid: foe?.puuid ?? null,
        laneOpponentChampionId: foe ? champion(foe.championKey).id : null,
        source: 'riot',
      }
      return {
        ...participantRow(p, slot, place[slot] as number, champion(p.championKey)),
        ...participantTimelineSchema.parse(extra),
      }
    }),
  }
}

export type IngestDeps = {
  /** Always the low-priority lane: the crawler yields to profile / live calls. */
  riot: RiotClient
  db: Parameters<typeof markCrawled>[0]
  champion: ChampionLookup
  now: () => Date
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
        if (await saveCrawledMatch(db, row)) stored++
        keep(row.row.startedAt)
      } catch (e) {
        console.error(`crawl ${id}:`, e)
      }
    }
  } finally {
    await markCrawled(db, p.platform, p.puuid, deps.now(), newest)
  }
  return stored
}
