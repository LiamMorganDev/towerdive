import type { RuneStat } from '@towerdive/shared'
import { describe, expect, it } from 'vitest'
import { partitionRuneRows, type RunesStatic } from './runes-page.tsx'

const DATA: RunesStatic = {
  runes: {
    8010: { name: 'Conqueror', icon: 'conq.png', tree: 'Precision', row: 0, order: 1 },
    8112: { name: 'Electrocute', icon: 'elec.png', tree: 'Domination', row: 0, order: 10 },
    9111: { name: 'Triumph', icon: 'triumph.png', tree: 'Precision', row: 1, order: 2 },
    8143: { name: 'Sudden Impact', icon: 'si.png', tree: 'Domination', row: 1, order: 11 },
  },
}

const RUNES: RuneStat[] = [
  { id: 8010, shard: null, games: 600, wins: 312 },
  { id: 8112, shard: null, games: 400, wins: 220 },
  { id: 9111, shard: null, games: 700, wins: 357 },
  { id: 8143, shard: null, games: 300, wins: 156 },
  { id: 5008, shard: 'offense', games: 500, wins: 255 },
  { id: 5008, shard: 'flex', games: 300, wins: 153 },
]

describe('partitionRuneRows', () => {
  it('splits keystones from minor runes and shards with no duplicates', () => {
    const { keystones, minors } = partitionRuneRows(RUNES, DATA, 'All', '', 'games')
    expect(keystones.map((r) => r.name)).toEqual(['Conqueror', 'Electrocute'])
    expect(keystones.every((r) => r.highlight && r.badge === 'Keystone')).toBe(true)
    expect(minors.map((r) => r.name)).toEqual(['Triumph', 'Adaptive Force', 'Sudden Impact'])
    expect(minors.every((r) => !r.highlight && r.badge === undefined)).toBe(true)
  })

  it('hides keystones when filtering by Shards while keeping global keystone denominator', () => {
    const { keystones, minors } = partitionRuneRows(RUNES, DATA, 'Shards', '', 'games')
    expect(keystones).toEqual([])
    expect(minors.map((r) => r.name)).toEqual(['Adaptive Force'])
    // Total keystone games = 600 + 400 = 1000; Adaptive Force busiest slot = 500 -> 50% pick
    expect(minors[0]?.pick).toBeCloseTo(50)
  })

  it('filters both lists by tree and search query, sharing the active sort', () => {
    const byTree = partitionRuneRows(RUNES, DATA, 'Precision', '', 'wr')
    expect(byTree.keystones.map((r) => r.name)).toEqual(['Conqueror'])
    expect(byTree.minors.map((r) => r.name)).toEqual(['Triumph'])

    const byWr = partitionRuneRows(RUNES, DATA, 'All', '', 'wr')
    expect(byWr.keystones.map((r) => r.name)).toEqual(['Electrocute', 'Conqueror'])

    const bySearch = partitionRuneRows(RUNES, DATA, 'All', 'elec', 'games')
    expect(bySearch.keystones.map((r) => r.name)).toEqual(['Electrocute'])
    expect(bySearch.minors).toEqual([])
  })
})
