import type { MergedBuild } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { fullBuild, orderSpells, pickBuild, toLcuBuild } from './import-map.ts'

const opt = <T>(value: T, games = 100) => ({ games, wins: 50, score: 0.5, value })

const build = (over: Partial<MergedBuild> = {}): MergedBuild => ({
  championKey: 103,
  role: 'MIDDLE',
  patch: '16.24',
  games: 1000,
  wins: 520,
  patchGames: 1000,
  patchWins: 520,
  sources: [],
  // u.gg sorts perks by id: the mapping must put them back in slot order.
  runes: [
    opt({
      primaryStyle: 8100,
      subStyle: 8200,
      perks: [8105, 8112, 8126, 8138, 8210, 8237],
      shards: [5008, 5008, 5001],
    }),
  ],
  spells: [opt([14, 4])],
  starterItems: [opt([1056, 2003, 2003])],
  coreItems: [opt([6655, 3020, 4645])],
  boots: [opt(3020), opt(3158)],
  situationalItems: [opt(3157), opt(4645), opt(3089)],
  skillOrder: [],
  itemSlots: [],
  items: [],
  runeStats: [],
  history: { all: [], emerald_plus: [] },
  variants: [],
  updatedAt: '2026-12-11T00:00:00.000Z',
  ...over,
})

const dd = {
  champion: { id: 'Ahri', key: 103, name: 'Ahri', title: '' },
  items: {
    6655: "Luden's Companion",
    3020: "Sorcerer's Shoes",
    4645: 'Shadowflame',
    3089: "Rabadon's Deathcap",
  } as Record<number, string>,
  trees: {
    8100: [
      [8112, 8124, 8128],
      [8126, 8139, 8143],
      [8136, 8120, 8138],
      [8135, 8105, 8106],
    ],
    8200: [
      [8214, 8229, 8230],
      [8224, 8226, 8275],
      [8210, 8234, 8233],
      [8237, 8232, 8236],
    ],
  },
}

describe('toLcuBuild', () => {
  test('rune page: keystone + rows in slot order, then secondary, then the 3 shards', () => {
    expect(toLcuBuild(build(), dd, () => 'u').runePage).toEqual({
      name: 'towerdive · Ahri Mid',
      primaryStyleId: 8100,
      subStyleId: 8200,
      selectedPerkIds: [8112, 8126, 8138, 8105, 8210, 8237, 5008, 5008, 5001],
    })
  })

  test('item set: starter counts repeats, core path, boots, situational without core items', () => {
    const [set, ...rest] = toLcuBuild(build(), dd, () => 'u').itemSets
    expect(rest).toEqual([])
    expect(set).toMatchObject({
      title: "towerdive · Ahri Mid #1 Luden's Companion (50% WR)",
      associatedChampions: [103],
      uid: 'u',
    })
    expect(set?.blocks).toEqual([
      {
        type: 'Starting Items',
        items: [
          { id: '1056', count: 1 },
          { id: '2003', count: 2 },
        ],
      },
      {
        type: 'Core Final Build',
        items: [
          { id: '6655', count: 1 },
          { id: '3020', count: 1 },
          { id: '4645', count: 1 },
        ],
      },
      {
        type: 'Boots',
        items: [
          { id: '3020', count: 1 },
          { id: '3158', count: 1 },
        ],
      },
      {
        type: 'Situational items that are also good',
        items: [
          { id: '3157', count: 1 },
          { id: '3089', count: 1 },
        ],
      },
    ])
  })

  test('one set per top core path (max 3), each named after an item no earlier set uses', () => {
    let n = 0
    const b = build({
      coreItems: [opt([6655, 3020, 4645], 300), opt([6655, 3089], 200), opt([6655, 3089, 4645], 100), opt([3089], 50)],
    })
    const sets = toLcuBuild(b, dd, () => `u${n++}`).itemSets
    expect(sets.map((s) => [s.title, s.uid, s.sortrank])).toEqual([
      ["towerdive · Ahri Mid #1 Luden's Companion (17% WR)", 'u0', 0],
      ["towerdive · Ahri Mid #2 Rabadon's Deathcap (25% WR)", 'u1', 1],
      ['towerdive · Ahri Mid #3 Shadowflame (50% WR)', 'u2', 2],
    ])
    expect(sets[1]?.blocks.find((x) => x.type === 'Core Final Build')?.items.map((i) => i.id)).toEqual([
      '6655',
      '3020',
      '3089',
    ])
  })

  test('no core path: one set from the other blocks, plain name', () => {
    expect(toLcuBuild(build({ coreItems: [] }), dd, () => 'u').itemSets.map((s) => s.title)).toEqual([
      'towerdive · Ahri Mid',
    ])
  })

  test('empty blocks are left out; no data at all gives nulls', () => {
    const b = build({ runes: [], spells: [], starterItems: [], coreItems: [], boots: [], situationalItems: [] })
    expect(toLcuBuild(b, dd, () => 'u')).toEqual({
      name: 'towerdive · Ahri Mid',
      runePage: null,
      itemSets: [],
      spells: null,
    })
  })

  test('named variants: imports top 3 standard builds as item sets and selected variant runes/spells', () => {
    let n = 0
    const b = build({
      variants: [
        {
          id: 'tank',
          name: 'Tank',
          kind: 'standard',
          games: 1000,
          wins: 510,
          pickRate: 0.7,
          runes: build().runes[0]?.value ?? null,
          spells: [4, 12],
          starterItems: [1056, 2003],
          coreItems: [6655, 3020, 4645],
          boots: [3020],
          situationalItems: [3089],
          skillOrder: null,
        },
        {
          id: 'burst',
          name: 'Burst',
          kind: 'standard',
          games: 500,
          wins: 270,
          pickRate: 0.2,
          runes: {
            primaryStyle: 8200,
            subStyle: 8100,
            perks: [8230, 8226, 8210, 8237, 8126, 8105],
            shards: [5008, 5008, 5001],
          },
          spells: [4, 14],
          starterItems: [1056],
          coreItems: [6655, 3089],
          boots: [3020],
          situationalItems: [4645],
          skillOrder: null,
        },
        {
          id: 'utility',
          name: 'Utility',
          kind: 'standard',
          games: 200,
          wins: 98,
          pickRate: 0.1,
          runes: null,
          spells: [4, 12],
          starterItems: [1056],
          coreItems: [4645, 3089],
          boots: [3158],
          situationalItems: [],
          skillOrder: null,
        },
      ],
    })
    const res = toLcuBuild(b, dd, () => `v${n++}`, 'burst')
    expect(res.variantName).toBe('Burst')
    expect(res.runePage?.primaryStyleId).toBe(8200)
    expect(res.spells).toEqual([4, 14])
    expect(res.itemSets.map((s) => s.title)).toEqual([
      'towerdive · Ahri Mid #1 Tank (51% WR)',
      'towerdive · Ahri Mid #2 Burst (54% WR)',
      'towerdive · Ahri Mid #3 Utility (49% WR)',
    ])
  })
})

describe('fullBuild', () => {
  const slot = (slot: number, item: number, games: number) => opt({ slot, item, minute: null }, games)
  const b = build({
    itemSlots: [slot(3, 4645, 50), slot(3, 3089, 90), slot(4, 3089, 80), slot(4, 3157, 40), slot(5, 3135, 70)],
  })
  test('no boots in the path: top boots 2nd, then the most-bought item per later slot not already in it', () => {
    expect(fullBuild(b, [6655, 4645], new Set([3020, 3158]))).toEqual([6655, 3020, 4645, 3089, 3157, 3135])
  })
  test('boots already in the path are not added again or counted as a slot', () => {
    expect(fullBuild(b, [6655, 3020, 4645], new Set([3020, 3158]))).toEqual([6655, 3020, 4645, 3089, 3157, 3135])
  })
})

describe('orderSpells', () => {
  test('Flash stays on the key the player has it on', () => {
    expect(orderSpells([4, 14], [12, 4])).toEqual([14, 4])
    expect(orderSpells([14, 4], [4, 7])).toEqual([4, 14])
  })
  test('no Flash on either side: build order', () => {
    expect(orderSpells([14, 4], [12, 7])).toEqual([14, 4])
    expect(orderSpells([11, 6], [4, 12])).toEqual([11, 6])
  })
  test('a chosen Flash key beats the current one', () => {
    expect(orderSpells([4, 14], [12, 4], 'D')).toEqual([4, 14])
    expect(orderSpells([4, 14], [4, 12], 'F')).toEqual([14, 4])
    expect(orderSpells([11, 6], [4, 12], 'F')).toEqual([11, 6])
  })
})

describe('pickBuild', () => {
  const builds = [build({ role: 'TOP', games: 50 }), build({ role: 'MIDDLE', games: 900 })]
  test('assigned position wins', () => {
    expect(pickBuild(builds, 'top')).toMatchObject({ build: { role: 'TOP' }, mostPlayed: false })
  })
  test('no position (or no build for it): most-played role', () => {
    expect(pickBuild(builds, null)).toMatchObject({ build: { role: 'MIDDLE' }, mostPlayed: true })
    expect(pickBuild(builds, 'utility')).toMatchObject({ build: { role: 'MIDDLE' }, mostPlayed: true })
    expect(pickBuild([], 'top')).toBeNull()
  })
})
