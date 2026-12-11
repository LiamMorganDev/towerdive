import { describe, expect, it } from 'vitest'
import { coreWithoutBoots, itemCategory, patchesBack, patchStart } from './pure.ts'

describe('itemCategory', () => {
  it('puts boots first, then AP, attack, defense', () => {
    expect(itemCategory({ name: 'b', tags: ['Boots', 'SpellDamage'] })).toBe('boots')
    expect(itemCategory({ name: 'a', tags: ['SpellDamage', 'Health'] })).toBe('ap')
    expect(itemCategory({ name: 'c', tags: ['CriticalStrike'] })).toBe('ad')
    expect(itemCategory({ name: 'd', tags: ['Armor'] })).toBe('def')
  })
  it('is null without a known tag', () => {
    expect(itemCategory({ name: 'x' })).toBeNull()
    expect(itemCategory({ name: 'y', tags: ['Trinket'] })).toBeNull()
  })
})

describe('patchStart', () => {
  it('counts back two weeks per patch from 16.24', () => {
    expect(patchStart('16.24')).toBe('2026-12-03')
    expect(patchStart('16.23')).toBe('2026-11-19')
  })
  it('is null outside season 16', () => {
    expect(patchStart('17.1')).toBeNull()
  })
})

describe('patchesBack', () => {
  it('walks back within the season', () => {
    expect(patchesBack('16.24', 3)).toEqual(['16.24', '16.23', '16.22'])
    expect(patchesBack('16.2')).toEqual(['16.2', '16.1'])
  })
})

describe('coreWithoutBoots', () => {
  const isBoots = (id: number) => id === 3047
  it('takes boots out of a core path and drops paths that were only boots', () => {
    const core = [
      { games: 10, wins: 6, score: 0.5, value: [6692, 3047, 6610] },
      { games: 4, wins: 2, score: 0.2, value: [3047] },
    ]
    expect(coreWithoutBoots(core, isBoots)).toEqual([{ games: 10, wins: 6, score: 0.5, value: [6692, 6610] }])
  })
  it('sums paths that become equal once boots are removed', () => {
    const core = [
      { games: 10, wins: 6, score: 0.3, value: [6692, 3047, 6610] },
      { games: 5, wins: 2, score: 0.2, value: [6692, 6610] },
    ]
    expect(coreWithoutBoots(core, isBoots)).toEqual([{ games: 15, wins: 8, score: 0.5, value: [6692, 6610] }])
  })
})
