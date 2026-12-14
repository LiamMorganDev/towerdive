// League icon sets for the squad icon picker (Decision D5 B). Riot static Data Dragon art only (SPEC §5).
import type { SearchIndexEntry, SquadIcon } from '@towerdive/shared'
import { artSrc } from '../components/riot-art.tsx'

export type IconOption = { icon: SquadIcon; label: string }

const profile = (id: number, label: string): IconOption => ({ icon: { type: 'profile', value: String(id) }, label })

/** Clash crests first (the quick-pick row shows the first 6), then classic summoner icons. */
export const CURATED_ICONS: IconOption[] = [
  profile(4901, 'Clash Crest'),
  profile(4568, 'Spirit Fox'),
  profile(5027, 'Ruined Crown'),
  profile(4804, 'Shadow Crest'),
  profile(4657, 'Targon Sun'),
  profile(3860, 'K/DA Crest'),
  profile(3505, 'Poro King'),
  profile(29, 'Baron Nashor'),
  profile(588, 'Minion'),
  profile(7, 'Rose Crest'),
  profile(23, 'Wolf Sigil'),
  profile(1301, 'World Cup'),
]
export const QUICK_CRESTS = CURATED_ICONS.slice(0, 6)

/** Summoner spells (not in the search index; a fixed set in every patch). */
export const SPELL_ICONS: IconOption[] = [
  ['SummonerFlash', 'Flash'],
  ['SummonerDot', 'Ignite'],
  ['SummonerSmite', 'Smite'],
  ['SummonerTeleport', 'Teleport'],
  ['SummonerHeal', 'Heal'],
  ['SummonerBarrier', 'Barrier'],
  ['SummonerExhaust', 'Exhaust'],
  ['SummonerHaste', 'Ghost'],
  ['SummonerBoost', 'Cleanse'],
  ['SummonerSnowball', 'Mark'],
].map(([value, label]) => ({ icon: { type: 'spell', value: value as string }, label: label as string }))

export type IconSet = 'curated' | 'members' | 'champions' | 'items'
export const ICON_SETS: { id: IconSet; label: string }[] = [
  { id: 'curated', label: 'Curated' },
  { id: 'members', label: 'Members' },
  { id: 'champions', label: 'Champions' },
  { id: 'items', label: 'Items & Runes' },
]

/** Champions, or items + keystone runes + summoner spells, from the static search index. */
export function indexIcons(index: SearchIndexEntry[], set: 'champions' | 'items'): IconOption[] {
  if (set === 'champions')
    return index
      .filter((e) => e.type === 'champion')
      .map((e) => ({ icon: { type: 'champion', value: e.id }, label: e.name }))
  return [
    ...index
      .filter((e) => e.type === 'rune' && e.meta.endsWith('Keystone'))
      .map((e): IconOption => ({ icon: { type: 'rune', value: e.icon }, label: e.name })),
    ...SPELL_ICONS,
    ...index
      .filter((e) => e.type === 'item')
      .map((e): IconOption => ({ icon: { type: 'item', value: e.id }, label: e.name })),
  ]
}

export const sameIcon = (a: SquadIcon | null | undefined, b: SquadIcon | null | undefined) =>
  a?.type === b?.type && a?.value === b?.value

export function squadIconSrc(icon: SquadIcon): string {
  switch (icon.type) {
    case 'profile':
      return artSrc.profileIcon(icon.value)
    case 'champion':
      return artSrc.champion(icon.value)
    case 'item':
      return artSrc.item(icon.value)
    case 'spell':
      return artSrc.spell(icon.value)
    case 'rune':
      return artSrc.perk(icon.value)
  }
}
