import { expect, test } from 'vitest'
import { buildStyleName, styleVariantNames } from './build-names.ts'

// Data Dragon 16.24 tags.
const TAGS: Record<number, string[]> = {
  3153: ['Damage', 'AttackSpeed', 'LifeSteal', 'Slow', 'OnHit'], // Blade of The Ruined King
  6672: ['Damage', 'AttackSpeed', 'OnHit', 'NonbootsMovement'], // Kraken Slayer
  6333: ['Armor', 'Damage', 'AbilityHaste'], // Death's Dance
  3031: ['CriticalStrike', 'Damage'], // Infinity Edge
  6676: ['Damage', 'CriticalStrike', 'ArmorPenetration'], // The Collector
  3124: ['Damage', 'AttackSpeed', 'SpellDamage', 'OnHit'], // Guinsoo's Rageblade
  3006: ['AttackSpeed', 'Boots'], // Berserker's Greaves
  3068: ['Health', 'Armor', 'Aura', 'AbilityHaste'], // Sunfire Aegis
  3075: ['Health', 'Armor'], // Thornmail
  6653: ['Health', 'SpellDamage'], // Liandry's Torment
  3089: ['SpellDamage'], // Rabadon's Deathcap
  6698: ['Damage', 'Active', 'CooldownReduction', 'ArmorPenetration', 'AbilityHaste'], // Profane Hydra
}
const tagsOf = (id: number) => TAGS[id]
const names = { item: (id: number) => `item ${id}`, rune: (id: number) => `rune ${id}` }
const v = (name: string, games: number, coreItems: number[], keystone = 8008, situationalItems: number[] = []) => ({
  name,
  games,
  coreItems,
  situationalItems,
  runes: { perks: [keystone] },
})

test('names a build by the playstyle of its first three items, skipping boots', () => {
  expect(buildStyleName(v('', 0, [3006, 3031, 6676, 3153]), tagsOf)).toBe('Tempest')
  expect(buildStyleName(v('', 0, [3153, 6672, 3124]), tagsOf)).toBe('Bladestorm')
  expect(buildStyleName(v('', 0, [3153, 6333, 3068]), tagsOf)).toBe('Shredder')
  expect(buildStyleName(v('', 0, [3068, 3075, 6653]), tagsOf)).toBe('Arcane Bulwark')
  expect(buildStyleName(v('', 0, [6698], 0, [3031, 6676]), tagsOf)).toBe('Executioner')
  expect(buildStyleName(v('', 0, [3089, 6653]), tagsOf)).toBe('Battlemage')
  expect(buildStyleName(v('', 0, [3006]), tagsOf)).toBeNull()
})

test('drops exact duplicates and tells same-named builds apart by keystone, then item', () => {
  const out = styleVariantNames(
    [
      v('Blade of The Ruined King', 12_900, [3153, 6672, 3124]),
      v('Kraken Slayer', 1_600, [6672, 3153, 3124]), // same three items + keystone: dropped
      v('On-Hit', 900, [3153, 3124, 6672], 8021),
      v('AD', 500, [3153, 6672, 6333]),
      v('Shoes', 100, [3006], 8021),
    ],
    tagsOf,
    names,
  )
  expect(out.map((o) => o.name)).toEqual(['Bladestorm', 'Bladestorm · rune 8021', 'Shredder', 'Shoes'])
})
