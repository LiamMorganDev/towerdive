import type { MergedBuild } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { orderSpells, pickBuild, toLcuBuild } from './import-map.ts'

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
  updatedAt: '2026-12-11T00:00:00.000Z',
  ...over,
})

const dd = {
  champion: { id: 'Ahri', key: 103, name: 'Ahri', title: '' },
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
    expect(toLcuBuild(build(), dd, 'u').runePage).toEqual({
      name: 'towerdive · Ahri Mid',
      primaryStyleId: 8100,
      subStyleId: 8200,
      selectedPerkIds: [8112, 8126, 8138, 8105, 8210, 8237, 5008, 5008, 5001],
    })
  })

  test('item set: starter counts repeats, core path, boots, situational without core items', () => {
    const set = toLcuBuild(build(), dd, 'u').itemSet
    expect(set).toMatchObject({ title: 'towerdive · Ahri Mid', associatedChampions: [103], uid: 'u' })
    expect(set?.blocks).toEqual([
      {
        type: 'Starter',
        items: [
          { id: '1056', count: 1 },
          { id: '2003', count: 2 },
        ],
      },
      {
        type: 'Core',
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
        type: 'Situational',
        items: [
          { id: '3157', count: 1 },
          { id: '3089', count: 1 },
        ],
      },
    ])
  })

  test('empty blocks are left out; no data at all gives nulls', () => {
    const b = build({ runes: [], spells: [], starterItems: [], coreItems: [], boots: [], situationalItems: [] })
    expect(toLcuBuild(b, dd, 'u')).toEqual({
      name: 'towerdive · Ahri Mid',
      runePage: null,
      itemSet: null,
      spells: null,
    })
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
