// match-v5 + timeline → each player's derived crawler columns. Shared by the crawler and the profile Riot gap fill.
import type { RiotMatch, RiotTimeline } from '@towerdive/riot'
import {
  type ItemPurchase,
  type ParticipantCandidate,
  type ParticipantTimeline,
  participantTimelineSchema,
  type Role,
} from '@towerdive/shared'
import type { ChampionLookup } from '../profiles/merge.ts'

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
    // Viego (possessed champions' level-ups) and Aphelios log more than 18: no real skill order to keep.
    skillOrder: skills.length && skills.length <= 18 ? skills : null,
    itemPurchases: purchasesOf(mine),
    goldAt15: at?.totalGold ?? null,
    csAt15: at ? at.minionsKilled + at.jungleMinionsKilled : null,
    xpAt15: at?.xp ?? null,
  }
}

/**
 * Per-player extras of one game (`source` 'riot'): perks + shards from the match, timeline stats and lane opponent
 * (same role, other team, among `ordered`). `tl` null (its fetch failed) leaves the timeline fields null, the rest stays.
 */
export function participantExtras(
  m: RiotMatch,
  tl: RiotTimeline | null,
  ordered: (ParticipantCandidate & { role: Role | null })[],
  champion: ChampionLookup,
) {
  const raw = new Map(m.info.participants.map((p) => [p.puuid, p]))
  const pidOf = new Map(tl?.info.participants.map((p) => [p.puuid, p.participantId]))
  return (p: ParticipantCandidate & { role: Role | null }): ParticipantTimeline => {
    const perks = raw.get(p.puuid ?? '')?.perks
    const selections = (i: number) => perks?.styles[i]?.selections.map((s) => s.perk) ?? []
    const six = [...selections(0), ...selections(1)]
    const shards = perks?.statPerks && [perks.statPerks.offense, perks.statPerks.flex, perks.statPerks.defense]
    const pid = pidOf.get(p.puuid ?? '')
    const foe = p.role ? ordered.find((x) => x.team !== p.team && x.role === p.role) : undefined
    return participantTimelineSchema.parse({
      primaryStyle: perks?.styles[0]?.style ?? null,
      perks: six.length === 6 ? six : null,
      shards: shards ?? null,
      ...(tl && pid !== undefined
        ? timelineOf(tl, pid)
        : { skillOrder: null, itemPurchases: null, goldAt15: null, csAt15: null, xpAt15: null }),
      laneOpponentPuuid: foe?.puuid ?? null,
      laneOpponentChampionId: foe ? champion(foe.championKey).id : null,
      source: 'riot',
    })
  }
}
