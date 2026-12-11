import { describe, expect, it } from 'vitest'
import { coreReplacingBoots, itemCategory, patchesBack, patchStart } from './pure.ts'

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

describe('coreReplacingBoots', () => {
  const isBoots = (id: number) => id === 3047 || id === 3020
  const none = { isBoots, slotItems: () => [], anyItems: [] }
  it('swaps a boot for the top non-boot item bought in that slot', () => {
    const core = [{ games: 10, wins: 6, score: 0.5, value: [6692, 3047, 6610] }]
    const slotItems = (slot: number) => (slot === 2 ? [3020, 6655, 6692] : [])
    expect(coreReplacingBoots(core, { ...none, slotItems })).toEqual([
      { games: 10, wins: 6, score: 0.5, value: [6692, 6655, 6610] },
    ])
  })
  it('falls back to the most-bought non-boot item when the slot has none', () => {
    const core = [{ games: 10, wins: 6, score: 0.5, value: [6692, 3047, 6610] }]
    expect(coreReplacingBoots(core, { ...none, anyItems: [3047, 6610, 3089] })).toEqual([
      { games: 10, wins: 6, score: 0.5, value: [6692, 3089, 6610] },
    ])
  })
  it('never repeats an item already in the path', () => {
    const core = [{ games: 10, wins: 6, score: 0.5, value: [6692, 3047, 6610] }]
    expect(coreReplacingBoots(core, { ...none, slotItems: () => [6692, 6610, 6655] })[0]?.value).toEqual([
      6692, 6655, 6610,
    ])
  })
  it('sums paths that become equal after replacement', () => {
    const core = [
      { games: 10, wins: 6, score: 0.3, value: [6692, 3047, 6610] },
      { games: 5, wins: 2, score: 0.2, value: [6692, 6655, 6610] },
    ]
    expect(coreReplacingBoots(core, { ...none, slotItems: () => [6655] })).toEqual([
      { games: 15, wins: 8, score: 0.5, value: [6692, 6655, 6610] },
    ])
  })
})
