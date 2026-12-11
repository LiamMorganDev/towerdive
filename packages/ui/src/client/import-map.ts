import type { MergedBuild, Role } from '@towerdive/shared'
import type { ChampionStatic } from '../champion/champion-page.tsx'
import { roleLabel } from '../lib/format.ts'

/** LCU payloads for one build: what the desktop's `lcu_import_*` commands send to the client. */
export type LcuBuild = {
  /** `towerdive · Ahri Mid` (D6): the rune page and item set name. */
  name: string
  runePage: { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] } | null
  itemSet: LcuItemSet | null
  /** The build's top spell pair, in build order (see `orderSpells` for the keys). */
  spells: [number, number] | null
}

export type LcuItemSet = {
  title: string
  type: 'custom'
  map: 'any'
  mode: 'any'
  priority: false
  sortrank: 0
  startedFrom: 'blank'
  associatedChampions: number[]
  associatedMaps: number[]
  preferredItemSlots: []
  uid: string
  blocks: { type: string; items: { id: string; count: number }[] }[]
}

const FLASH = 4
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
  d: Pick<ChampionStatic, 'champion' | 'trees'>,
  uid: string = crypto.randomUUID(),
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
  const core = b.coreItems[0]?.value ?? []
  const blocks = [
    { type: 'Starter', items: counted(b.starterItems[0]?.value ?? []) },
    { type: 'Core', items: counted(core) },
    { type: 'Boots', items: counted(b.boots.slice(0, 3).map((o) => o.value)) },
    {
      type: 'Situational',
      items: counted(
        b.situationalItems
          .map((o) => o.value)
          .filter((id) => !core.includes(id))
          .slice(0, 6),
      ),
    },
  ].filter((x) => x.items.length > 0)
  const itemSet: LcuItemSet | null = blocks.length
    ? {
        title: name,
        type: 'custom',
        map: 'any',
        mode: 'any',
        priority: false,
        sortrank: 0,
        startedFrom: 'blank',
        associatedChampions: [d.champion.key],
        associatedMaps: MAPS,
        preferredItemSlots: [],
        uid,
        blocks,
      }
    : null
  const s = b.spells[0]?.value
  return { name, runePage, itemSet, spells: s ? [s[0] as number, s[1] as number] : null }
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
