import { describe, expect, it } from 'vitest'
import { mergeShards } from './shards.ts'

describe('mergeShards', () => {
  it('uses the busiest slot for games so pick share stays under 100%, and weights the win rate over all slots', () => {
    const merged = mergeShards([
      { id: 5008, shard: 'flex', games: 600, wins: 300 },
      { id: 5008, shard: 'offense', games: 400, wins: 240 },
      { id: 5001, shard: 'defense', games: 50, wins: 20 },
      { id: 8010, shard: null, games: 999, wins: 1 },
    ])
    expect(merged).toEqual([
      { id: 5008, shard: 'offense', games: 600, wins: 324 }, // (300 + 240) / 1000 = 54% of 600
      { id: 5001, shard: 'defense', games: 50, wins: 20 },
    ])
    // each slot is at most all games (here 700 keystone games), so the merged row can't pass 100%
    expect(Math.max(...merged.map((r) => r.games)) / 700).toBeLessThanOrEqual(1)
  })
})
