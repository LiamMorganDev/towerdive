import {
  type BuildVariant,
  type FlashKey,
  type MergedBuild,
  mostPlayedBuild,
  type Role,
  resolveBuildVariants,
} from '@towerdive/shared'
import type { ChampionStatic } from '../champion/champion-page.tsx'
import { roleLabel } from '../lib/format.ts'

/** LCU payloads for one build: what the desktop's `lcu_import_*` commands send to the client. */
export type LcuBuild = {
  /** `towerdive · Ahri Mid` (D6): the rune page name. Item sets are titled `Ahri Mid #1 …` (`setName`). */
  name: string
  /** Selected variant name when importing a named build (e.g. "Tank", "Bruiser"). */
  variantName?: string
  runePage: { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] } | null
  /** One set per top build variant (up to `SET_COUNT`), best first; empty when the build has no items. */
  itemSets: LcuItemSet[]
  /** The build's top spell pair, in build order (see `orderSpells` for the keys). */
  spells: [number, number] | null
}

export type LcuItemSet = {
  title: string
  type: 'custom'
  map: 'any'
  mode: 'any'
  /** Sorts above the player's own sets (overrides `sortrank`). */
  priority: true
  /** Sorted descending: the first set gets the highest rank, so it tops the shop list. */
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
/** Item set title base, `Ahri Mid`; the desktop knows our sets by `<base> #<1-3>` (lcu/import.rs `is_ours`). */
export const setName = (champion: string, role: Role) => `${champion} ${roleLabel[role]}`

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

function variantToItemSet(
  b: MergedBuild,
  d: Pick<ChampionStatic, 'champion' | 'items'>,
  name: string,
  v: BuildVariant,
  index: number,
  bootIds: Set<number>,
  newUid: () => string,
): LcuItemSet | null {
  const starter = counted(v.starterItems.length ? v.starterItems : (b.starterItems[0]?.value ?? []))
  const final = fullBuild(b, v.coreItems, bootIds)
  const bootsList = v.boots.length ? v.boots.slice(0, 3) : b.boots.slice(0, 3).map((o) => o.value)
  const sitRaw = v.situationalItems.length ? v.situationalItems : b.situationalItems.map((o) => o.value)
  const blocks = [
    { type: 'Starting Items', items: starter },
    { type: 'Core Final Build', items: counted(final) },
    { type: 'Boots', items: counted(bootsList) },
    {
      type: 'Situational items that are also good',
      items: counted(sitRaw.filter((id) => !final.includes(id)).slice(0, 8)),
    },
  ].filter((x) => x.items.length > 0)
  if (!blocks.length) return null
  const title = `${name} #${index + 1} ${v.name}`
  return {
    title,
    type: 'custom',
    map: 'any',
    mode: 'any',
    priority: true,
    sortrank: SET_COUNT - index,
    startedFrom: 'blank',
    associatedChampions: [d.champion.key],
    associatedMaps: MAPS,
    preferredItemSlots: [],
    uid: newUid(),
    blocks,
  }
}

export function toLcuBuild(
  b: MergedBuild,
  d: Pick<ChampionStatic, 'champion' | 'trees' | 'items'> & Partial<Pick<ChampionStatic, 'itemTags' | 'runes'>>,
  newUid: () => string = () => crypto.randomUUID(),
  variantId?: string,
): LcuBuild {
  const name = importName(d.champion.name, b.role)
  const base = setName(d.champion.name, b.role)
  const hasNamedVariants = b.variants.length > 0
  const resolved = resolveBuildVariants(b, d)
  const active = (variantId ? resolved.all.find((v) => v.id === variantId) : undefined) ?? resolved.standard[0]
  const r = active?.runes ?? b.runes[0]?.value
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
  const bootIds = new Set(b.boots.map((o) => o.value))

  let itemSets: LcuItemSet[]
  if (hasNamedVariants) {
    // Top 3 standard builds as LCU item sets, the active (selected) variant first so it's the shop's default.
    const setVariants = active
      ? [active, ...resolved.standard.filter((v) => v.id !== active.id)].slice(0, SET_COUNT)
      : resolved.standard.slice(0, SET_COUNT)
    itemSets = setVariants.flatMap((v, i) => {
      const set = variantToItemSet(b, d, base, v, i, bootIds, newUid)
      return set ? [set] : []
    })
  } else {
    const starter = counted(b.starterItems[0]?.value ?? [])
    // No core path at all still gives one set from starter / boots / situational.
    const paths = b.coreItems.length ? b.coreItems.slice(0, SET_COUNT) : [null]
    const used: string[] = []
    itemSets = paths.flatMap((path, i): LcuItemSet[] => {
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
      // Named after the path's first item no better path is already named after: "Ahri Mid #2 Rabadon's Deathcap".
      const key = core
        .filter((id) => !bootIds.has(id))
        .map((id) => d.items[id])
        .find((n) => n && !used.includes(n))
      if (key) used.push(key)
      const title = `${base} #${i + 1}${key ? ` ${key}` : ''}`
      return [
        {
          title,
          type: 'custom',
          map: 'any',
          mode: 'any',
          priority: true,
          sortrank: SET_COUNT - i,
          startedFrom: 'blank',
          associatedChampions: [d.champion.key],
          associatedMaps: MAPS,
          preferredItemSlots: [],
          uid: newUid(),
          blocks,
        },
      ]
    })
  }

  const s = active?.spells ?? b.spells[0]?.value
  return {
    name,
    ...(hasNamedVariants && active ? { variantName: active.name } : {}),
    runePage,
    itemSets,
    spells: s ? [s[0] as number, s[1] as number] : null,
  }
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

/**
 * D7: Flash goes on the player's chosen key (`D` = spell 1, `F` = spell 2); with `current`, on whichever key they
 * have it on now, else the build's order.
 */
export function orderSpells(
  spells: [number, number],
  current: [number, number],
  flashKey: FlashKey = 'current',
): [number, number] {
  const [a, b] = spells
  const other = a === FLASH ? b : b === FLASH ? a : null
  if (other === null) return spells
  const key = flashKey !== 'current' ? flashKey : current[0] === FLASH ? 'D' : current[1] === FLASH ? 'F' : null
  if (key === 'D') return [FLASH, other]
  if (key === 'F') return [other, FLASH]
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
  const top = mostPlayedBuild(builds)
  return top ? { build: top, mostPlayed: true } : null
}
