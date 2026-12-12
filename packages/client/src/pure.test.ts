import { describe, expect, it } from 'vitest'
import {
  buildSearchIndex,
  coreReplacingBoots,
  exactSuggestion,
  itemCategory,
  itemRarity,
  itemStats,
  mainRoles,
  parseEntityId,
  patchesBack,
  patchStart,
  plainText,
  richText,
  runeStats,
  shardStats,
  splashSkinFor,
  splashSkins,
  topChampions,
} from './pure.ts'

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

describe('entity ids and text', () => {
  it('reads the id from a bare or slugged param', () => {
    expect(parseEntityId('3031')).toBe(3031)
    expect(parseEntityId('3031-infinity-edge')).toBe(3031)
    expect(parseEntityId('infinity-edge')).toBeNull()
    expect(parseEntityId('3031x')).toBeNull()
  })
  it('strips Data Dragon tags to plain lines', () => {
    expect(plainText('<mainText><stats><attention>80</attention> Attack Damage<br>20% Crit</stats></mainText>')).toBe(
      '80 Attack Damage\n20% Crit',
    )
    expect(plainText('a &amp; b<br><br><br><br>c')).toBe('a & b\n\nc')
  })
})

describe('buildSearchIndex', () => {
  const sr = { '11': true }
  const dd = {
    champions: [{ id: 'Ahri', name: 'Ahri', title: 'the Nine-Tailed Fox' }],
    items: {
      '3031': { name: 'Infinity Edge', tags: ['Damage'], gold: { total: 3400, purchasable: true }, maps: sr },
      '3070': { name: 'Tear', tags: ['Mana'], gold: { total: 400, purchasable: true }, maps: sr }, // no category
      '2003': { name: 'Potion', tags: ['Health'], gold: { total: 50, purchasable: true }, maps: { '12': true } }, // not SR
      '9999': { name: 'Hidden', tags: ['Damage'], gold: { total: 1, purchasable: false }, maps: sr },
    },
    styles: [
      {
        name: 'Precision',
        slots: [
          { runes: [{ id: 8005, name: 'Press the Attack', icon: 'perk/p.png' }] },
          { runes: [{ id: 9111, name: 'Triumph', icon: 'perk/t.png' }] },
        ],
      },
    ],
  }
  const index = buildSearchIndex(dd)
  it('lists champions, shop items with a category, runes and shards', () => {
    expect(index.map((e) => `${e.type}:${e.id}`).slice(0, 4)).toEqual([
      'champion:Ahri',
      'item:3031',
      'rune:8005',
      'rune:9111',
    ])
    expect(index.filter((e) => e.type === 'shard')).toHaveLength(7)
  })
  it('shows main roles in a champion meta, the title when it has none', () => {
    const withRoles = buildSearchIndex(dd, { Ahri: ['MIDDLE', 'TOP'] })
    expect(withRoles[0]?.meta).toBe('Mid · Top')
    expect(index[0]?.meta).toBe('the Nine-Tailed Fox')
  })
  it('builds the meta line and slug', () => {
    expect(index.find((e) => e.id === '3031')).toMatchObject({
      meta: '3,400g · Attack',
      slug: 'infinity-edge',
      icon: '3031',
    })
    expect(index.find((e) => e.id === '8005')).toMatchObject({ meta: 'Precision · Keystone', slug: 'press-the-attack' })
    expect(index.find((e) => e.id === '9111')?.meta).toBe('Precision · Row 1')
    expect(index.find((e) => e.id === '5008')).toMatchObject({
      meta: 'Stat shard',
      icon: 'perk-images/StatMods/StatModsAdaptiveForceIcon.png',
    })
  })
})

describe('page stats', () => {
  it('item: overall row, pick out of slot 1, five slot rows', () => {
    const items = [
      { item: 1, games: 50, wins: 30 },
      { item: 2, games: 50, wins: 20 },
    ]
    const slots = [
      { slot: 1, item: 1, games: 40, wins: 24, minute: 9.5 },
      { slot: 1, item: 2, games: 60, wins: 24, minute: null },
      { slot: 3, item: 1, games: 10, wins: 4, minute: null },
    ]
    const r = itemStats(items, slots, 1)
    expect(r.stat).toEqual({ win: 60, pick: 50, games: 50, avgWin: 50 })
    expect(r.slots.map((s) => s.win)).toEqual([60, null, 40, null, null])
    expect(r.slots[0]).toEqual({ slot: 1, win: 60, games: 40, minute: 9.5 })
    // A real item with no stored games: empty stats, avg still given.
    expect(itemStats(items, slots, 9).stat).toEqual({ win: null, pick: null, games: 0, avgWin: 50 })
  })
  it('rune: pick out of keystone games, avg over its row', () => {
    const runes = [
      { id: 10, shard: null, games: 60, wins: 33 },
      { id: 11, shard: null, games: 40, wins: 20 },
      { id: 20, shard: null, games: 30, wins: 15 },
    ]
    const of = runeStats(runes, [20], (id) => id < 20)
    expect(of(20)).toEqual({ win: 50, pick: 30, games: 30, avgWin: 50 })
    expect(of(99)).toMatchObject({ win: null, games: 0 })
  })
  it('shard: a row per slot, not offered rows flagged', () => {
    const runes = [
      { id: 10, shard: null, games: 100, wins: 50 },
      { id: 5008, shard: 'offense' as const, games: 20, wins: 12 },
      { id: 5005, shard: 'offense' as const, games: 20, wins: 8 },
    ]
    const rows = shardStats(runes, 5008, (id) => id === 10)
    expect(rows.map((r) => [r.slot, r.offered])).toEqual([
      ['offense', true],
      ['flex', true],
      ['defense', false],
    ])
    expect(rows[0]).toMatchObject({ win: 60, pick: 20, games: 20, avgWin: 50 })
    expect(rows[2]).toMatchObject({ win: null, pick: null, games: 0, avgWin: null })
  })
  it('topChampions sums repeats, drops unknown champions and caps the list', () => {
    const names = { 1: { id: 'Ahri', name: 'Ahri' }, 2: { id: 'Zed', name: 'Zed' } }
    const rows = [
      { championKey: 1, role: 'MIDDLE' as const, games: 10, wins: 5 },
      { championKey: 1, role: 'MIDDLE' as const, games: 10, wins: 7 },
      { championKey: 2, role: 'MIDDLE' as const, games: 30, wins: 15 },
      { championKey: 3, role: 'TOP' as const, games: 99, wins: 1 },
    ]
    expect(topChampions(rows, names).map((c) => [c.championId, c.games, c.win])).toEqual([
      ['Zed', 30, 50],
      ['Ahri', 20, 60],
    ])
    expect(topChampions(rows, names, 1)).toHaveLength(1)
  })
})

describe('exactSuggestion', () => {
  it('picks the exact Riot ID, not a longer tag with the same prefix', () => {
    const rows = [
      { gameName: 'Some One', tagLine: 'EUW1' },
      { gameName: 'some one', tagLine: 'euw' },
    ]
    expect(exactSuggestion(rows, 'Some One', 'EUW')).toBe(rows[1])
    expect(exactSuggestion(rows.slice(0, 1), 'Some One', 'EUW')).toBeNull()
  })
})

describe('mainRoles', () => {
  it('keeps the top role, plus a second with at least a quarter of the games', () => {
    const rows = [
      { championId: 'Ahri', role: 'MIDDLE' as const, games: 700 },
      { championId: 'Ahri', role: 'TOP' as const, games: 250 },
      { championId: 'Ahri', role: 'UTILITY' as const, games: 50 },
      { championId: 'Zed', role: 'MIDDLE' as const, games: 100 },
      { championId: 'Zed', role: 'JUNGLE' as const, games: 10 },
      { championId: 'Nope', role: 'TOP' as const, games: 0 },
    ]
    expect(mainRoles(rows)).toEqual({ Ahri: ['MIDDLE', 'TOP'], Zed: ['MIDDLE'] })
  })
})

describe('richText', () => {
  it('keeps stat values as strong parts and the passive line, never markup', () => {
    expect(
      richText(
        '<mainText><stats><attention>80</attention> AD<br>20% Crit</stats><br><br><passive>Perfection</passive><br>Gain &amp; <b>x</b></mainText>',
      ),
    ).toEqual([{ text: '80', strong: true }, { text: ' AD\n20% Crit\n\nPerfection\nGain & x' }])
  })
})

describe('itemRarity', () => {
  it('reads the build tree, boots and starters first', () => {
    expect(itemRarity({ name: 'b', tags: ['Boots'], from: ['1'] }, 1)).toBe('Boots')
    expect(itemRarity({ name: 'd', tags: ['Lane'] }, 0)).toBe('Starter')
    expect(itemRarity({ name: 'bf' }, 3)).toBe('Basic')
    expect(itemRarity({ name: 'e', from: ['1'] }, 2)).toBe('Epic')
    expect(itemRarity({ name: 'ie', from: ['1'] }, 0)).toBe('Legendary')
  })
})

describe('splashSkinFor', () => {
  it('maps chromas to their parent skin and unknown skins to the default', () => {
    const skins = [{ num: 0 }, { num: 14 }, { num: 15, parentSkin: 14 }]
    expect(splashSkinFor(skins, 14)).toBe(14)
    expect(splashSkinFor(skins, 15)).toBe(14)
    expect(splashSkinFor(skins, 99)).toBe(0)
  })
})

describe('splashSkins', () => {
  it('drops chromas and keeps the default', () => {
    expect(splashSkins([{ num: 0 }, { num: 4 }, { num: 8, parentSkin: 4 }, { num: 65 }])).toEqual([0, 4, 65])
  })
  it('adds the default when missing', () => {
    expect(splashSkins([])).toEqual([0])
  })
})
