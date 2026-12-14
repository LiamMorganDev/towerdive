/**
 * Playstyle names for item builds ("Glass Cannon", "Juggernaut"), from the Data Dragon tags of the first three items.
 * Blitz (and the core-path fallback) name builds after one tag or item, which repeats across builds that all buy it.
 */

type Style = 'crit' | 'onhit' | 'enchanter' | 'battlemage' | 'ap' | 'lethality' | 'bruiser' | 'tank' | 'support' | 'ad'

/** One playstyle per item; order matters because Data Dragon tags overlap (Guinsoo's has SpellDamage too). */
export function itemStyle(tags: readonly string[]): Style | null {
  const t = new Set(tags)
  const bulk = t.has('Health') || t.has('Armor') || t.has('SpellBlock')
  if (t.has('Boots') || t.has('Consumable') || t.has('Trinket')) return null
  if (t.has('GoldPer')) return 'support'
  if (t.has('CriticalStrike')) return 'crit'
  if (t.has('AttackSpeed') && t.has('OnHit') && !t.has('Health')) return 'onhit'
  if (t.has('SpellDamage') && t.has('ManaRegen') && !t.has('Mana')) return 'enchanter'
  if (t.has('SpellDamage')) return t.has('Health') && !t.has('Active') ? 'battlemage' : 'ap'
  if (t.has('ArmorPenetration') && !t.has('OnHit') && !bulk) return 'lethality'
  if (t.has('Damage') && bulk) return 'bruiser'
  if (bulk) return 'tank'
  if (t.has('Damage')) return 'ad'
  return null
}

const SOLO: Record<Style, string> = {
  crit: 'Glass Cannon',
  onhit: 'Bladestorm',
  enchanter: 'Spellweaver',
  battlemage: 'Battlemage',
  ap: 'Archmage',
  lethality: 'Shadowblade',
  bruiser: 'Brawler',
  tank: 'Colossus',
  support: 'Lifeline',
  ad: 'Skirmisher',
}

/** `primary+secondary` → name; pairs not listed use the primary's solo name. */
const PAIR: Partial<Record<`${Style}+${Style}`, string>> = {
  'crit+onhit': 'Tempest',
  'onhit+crit': 'Tempest',
  'crit+lethality': 'Executioner',
  'lethality+crit': 'Executioner',
  'crit+bruiser': 'Duelist',
  'crit+tank': 'Duelist',
  'bruiser+crit': 'Duelist',
  'crit+battlemage': 'Spellsword',
  'battlemage+crit': 'Spellsword',
  'battlemage+onhit': 'Spellsword',
  'onhit+ap': 'Hexblade',
  'onhit+battlemage': 'Hexblade',
  'ap+onhit': 'Hexblade',
  'onhit+bruiser': 'Shredder',
  'onhit+tank': 'Shredder',
  'bruiser+onhit': 'Shredder',
  'ap+battlemage': 'Battlemage',
  'ap+bruiser': 'Battlemage',
  'ap+tank': 'Battlemage',
  'bruiser+ap': 'Battlemage',
  'bruiser+battlemage': 'Battlemage',
  'battlemage+tank': 'Arcane Bulwark',
  'tank+ap': 'Arcane Bulwark',
  'tank+battlemage': 'Arcane Bulwark',
  'ap+enchanter': 'Spellweaver',
  'support+enchanter': 'Spellweaver',
  'support+ap': 'Spellweaver',
  'lethality+bruiser': 'Reaper',
  'lethality+tank': 'Reaper',
  'tank+lethality': 'Reaper',
  'bruiser+lethality': 'Marauder',
  'ad+lethality': 'Shadowblade',
  'bruiser+tank': 'Juggernaut',
  'tank+bruiser': 'Juggernaut',
  'ad+bruiser': 'Brawler',
  'tank+support': 'Warden',
  'support+tank': 'Warden',
}

type Tags = (id: number) => readonly string[] | undefined
type Named = { name: string; games: number; coreItems: number[]; situationalItems: number[] }

/** The first three items with a playstyle: the core, topped up from the situational list when the core is short. */
function firstThree(v: Pick<Named, 'coreItems' | 'situationalItems'>, tagsOf: Tags) {
  const out: { id: number; style: Style }[] = []
  for (const id of [...v.coreItems, ...v.situationalItems]) {
    const style = itemStyle(tagsOf(id) ?? [])
    if (style && !out.some((o) => o.id === id)) out.push({ id, style })
  }
  return out.slice(0, 3)
}

/** The build's playstyle name, or null when none of its items has one. */
export function buildStyleName(v: Pick<Named, 'coreItems' | 'situationalItems'>, tagsOf: Tags): string | null {
  const counts = new Map<Style, number>()
  for (const { style } of firstThree(v, tagsOf)) counts.set(style, (counts.get(style) ?? 0) + 1)
  // Map keeps first-seen order and sort is stable, so ties go to the item bought first.
  const [primary, secondary] = [...counts].sort((a, b) => b[1] - a[1]).map(([s]) => s)
  if (!primary) return null
  return (secondary && PAIR[`${primary}+${secondary}`]) || SOLO[primary]
}

/**
 * Names builds by playstyle. Builds with the same three items and keystone are one build to the player: only the
 * most played is kept. A name shared by several builds is told apart, on all but the most played, by its keystone,
 * else the first of its three items the others don't buy, else a number. Builds without a playstyle keep their name.
 */
export function styleVariantNames<T extends Named & { runes: { perks: number[] } | null }>(
  variants: T[],
  tagsOf: Tags,
  names: { item: (id: number) => string | undefined; rune: (id: number) => string | undefined },
): T[] {
  const byGames = [...variants].sort((a, b) => b.games - a.games)
  const items = new Map(byGames.map((v) => [v, firstThree(v, tagsOf).map((o) => o.id)]))
  const keystone = (v: T) => v.runes?.perks[0]
  const seen = new Set<string>()
  const kept = byGames.filter((v) => {
    const key = `${[...(items.get(v) ?? [])].sort().join(',')}|${keystone(v) ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const base = new Map(kept.map((v) => [v, buildStyleName(v, tagsOf) ?? v.name]))
  const used = new Set<string>()
  const named = new Map<T, string>()
  for (const v of kept) {
    const name = base.get(v) as string
    let out = name
    if (used.has(out)) {
      const twins = kept.filter((w) => w !== v && base.get(w) === name)
      const k = keystone(v)
      const own = (items.get(v) ?? []).find((id) => twins.every((w) => !items.get(w)?.includes(id)))
      const rune = k !== undefined && twins.every((w) => keystone(w) !== k) ? names.rune(k) : undefined
      const item = own === undefined ? undefined : names.item(own)
      out = rune || item ? `${name} · ${rune ?? item}` : name
      for (let n = 2; used.has(out); n++) out = `${name} #${n}`
    }
    used.add(out)
    named.set(v, out)
  }
  return variants.flatMap((v) => (named.has(v) ? [{ ...v, name: named.get(v) as string }] : []))
}
