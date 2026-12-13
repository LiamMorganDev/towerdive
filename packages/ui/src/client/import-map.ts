import type { MergedBuild, Role } from '@towerdive/shared'
import type { ChampionStatic } from '../champion/champion-page.tsx'
import { roleLabel } from '../lib/format.ts'

/** LCU payloads for one build: what the desktop's `lcu_import_*` commands send to the client. */
export type LcuBuild = {
  /** `towerdive · Ahri Mid` (D6): the rune page name, and the prefix of every item set title. */
  name: string
  runePage: { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] } | null
  /** One set per top core path (up to `SET_COUNT`), best first; empty when the build has no items. */
  itemSets: LcuItemSet[]
  /** The build's top spell pair, in build order (see `orderSpells` for the keys). */
  spells: [number, number] | null
}

export type LcuItemSet = {
  title: string
  type: 'custom'
  map: 'any'
  mode: 'any'
  priority: false
  sortrank: number
  startedFrom: 'blank'
  associatedChampions: number[]
  associatedMaps: number[]
  preferredItemSlots: []
  uid: string
  blocks: { type: string; items: { id: string; count: number }[] }[]
}

const FLASH = 4
/** Item sets per import: the top core paths for the champion in that role. */
const SET_COUNT = 3
/** Summoner's Rift + Howling Abyss: the build is for SR, the set should still show in ARAM shops. */
const MAPS = [11, 12]

export const importName = (champion: string, role: Role) => `towerdive · ${champion} ${roleLabel[role]}`

/** Perks in slot order (keystone, then each row), using the style's rows from Data Dragon. */
function slotOrder(perks: number[], rows: number[][] | undefined): number[] {
  if (!rows?.length) return perks
  const row = (id: number) => rows.findIndex((r) => r.includes(id))
  return [...perks].sort((a, b) => row(a) - row(b))
}

/** Item ids with repeats folded into counts (2 potions → count 2), first-seen order. */
function counted(ids: number[]) {
  const out: { id: string; count: number }[] = []
  for (const id of ids) {
    const hit = out.find((x) => x.id === String(id))
    if (hit) hit.count++
    else out.push({ id: String(id), count: 1 })
  }
  return out
}

export function toLcuBuild(
  b: MergedBuild,
  d: Pick<ChampionStatic, 'champion' | 'trees' | 'items'>,
  newUid: () => string = () => crypto.randomUUID(),
): LcuBuild {
  const name = importName(d.champion.name, b.role)
  const r = b.runes[0]?.value
  let runePage: LcuBuild['runePage'] = null
  if (r) {
    const primary = slotOrder(
      r.perks.filter((p) => d.trees[r.primaryStyle]?.some((row) => row.includes(p)) ?? true),
      d.trees[r.primaryStyle],
    )
    const secondary = slotOrder(
      r.perks.filter((p) => !primary.includes(p)),
      d.trees[r.subStyle],
    )
    runePage = {
      name,
      primaryStyleId: r.primaryStyle,
      subStyleId: r.subStyle,
      selectedPerkIds: [...primary, ...secondary, ...r.shards],
    }
  }
  const starter = counted(b.starterItems[0]?.value ?? [])
  const bootIds = new Set(b.boots.map((o) => o.value))
  // No core path at all still gives one set from starter / boots / situational.
  const paths = b.coreItems.length ? b.coreItems.slice(0, SET_COUNT) : [null]
  const used: string[] = []
  const itemSets = paths.flatMap((path, i): LcuItemSet[] => {
    const core = path?.value ?? []
    const final = fullBuild(b, core, bootIds)
    // Blitz-style blocks: what to start with, the full 6 items, boot options, then what else is good.
    const blocks = [
      { type: 'Starting Items', items: starter },
      { type: 'Core Final Build', items: counted(final) },
      { type: 'Boots', items: counted(b.boots.slice(0, 3).map((o) => o.value)) },
      {
        type: 'Situational items that are also good',
        items: counted(
          b.situationalItems
            .map((o) => o.value)
            .filter((id) => !final.includes(id))
            .slice(0, 8),
        ),
      },
    ].filter((x) => x.items.length > 0)
    if (!blocks.length) return []
    // Named after the path's first item no better path is already named after: "#2 Rabadon's Deathcap (54% WR)".
    const key = core
      .filter((id) => !bootIds.has(id))
      .map((id) => d.items[id])
      .find((n) => n && !used.includes(n))
    if (key) used.push(key)
    const wr = path?.games ? ` (${Math.round((path.wins / path.games) * 100)}% WR)` : ''
    const title = path ? `${name} #${i + 1}${key ? ` ${key}` : ''}${wr}` : name
    return [
      {
        title,
        type: 'custom',
        map: 'any',
        mode: 'any',
        priority: false,
        sortrank: i,
        startedFrom: 'blank',
        associatedChampions: [d.champion.key],
        associatedMaps: MAPS,
        preferredItemSlots: [],
        uid: newUid(),
        blocks,
      },
    ]
  })
  const s = b.spells[0]?.value
  return { name, runePage, itemSets, spells: s ? [s[0] as number, s[1] as number] : null }
}

/**
 * The core path grown to a full 6 items: the top boots (2nd buy) when the path has none, then the most-bought
 * item for each later slot (`itemSlots`, slots 1-5 exclude boots) that isn't in the build yet.
 */
export function fullBuild(b: MergedBuild, core: number[], bootIds: Set<number>): number[] {
  const build = [...core]
  const topBoots = b.boots[0]?.value
  if (topBoots && !core.some((id) => bootIds.has(id))) build.splice(Math.min(1, build.length), 0, topBoots)
  for (let slot = core.filter((id) => !bootIds.has(id)).length + 1; slot <= 5 && build.length < 6; slot++) {
    const next = b.itemSlots
      .filter((o) => o.value.slot === slot && !build.includes(o.value.item))
      .sort((x, y) => y.games - x.games)[0]
    if (next) build.push(next.value.item)
  }
  return build
}

/** D7: Flash stays on whichever key (D/F) the player has it on now; otherwise the build's order. */
export function orderSpells(spells: [number, number], current: [number, number]): [number, number] {
  const [a, b] = spells
  const other = a === FLASH ? b : b === FLASH ? a : null
  if (other === null) return spells
  if (current[0] === FLASH) return [FLASH, other]
  if (current[1] === FLASH) return [other, FLASH]
  return spells
}

/** LCU position (champ select `assignedPosition`) → towerdive role. */
export const POSITION_ROLE: Record<string, Role> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  utility: 'UTILITY',
}

/** D9: the assigned position's build, else the most-played role's (`mostPlayed` tells the toast). */
export function pickBuild(
  builds: MergedBuild[],
  position: string | null,
): { build: MergedBuild; mostPlayed: boolean } | null {
  const role = position ? POSITION_ROLE[position] : undefined
  const assigned = role && builds.find((b) => b.role === role)
  if (assigned) return { build: assigned, mostPlayed: false }
  const top = [...builds].sort((a, b) => b.games - a.games)[0]
  return top ? { build: top, mostPlayed: true } : null
}
