import type { BuildCandidate } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { mergeBuilds } from './merge.ts'

const base = (over: Partial<BuildCandidate>): BuildCandidate => ({
  source: 'ugg',
  championKey: 266,
  role: 'TOP',
  patch: '16.23',
  games: 100,
  wins: 50,
  runes: [],
  spells: [],
  starterItems: [],
  coreItems: [],
  boots: [],
  situationalItems: [],
  skillOrder: [],
  ...over,
})
const page = (perks: number[]) => ({ primaryStyle: 8000, subStyle: 8400, perks, shards: [5008, 5008, 5001] })

test('takes the newest patch and down-weights the stale source', () => {
  const m = mergeBuilds([
    base({ source: 'ugg', patch: '16.23', games: 400 }),
    base({ source: 'opgg', patch: '16.24', games: 400 }),
  ])
  expect(m.patch).toBe('16.24')
  const w = Object.fromEntries(m.sources.map((s) => [s.source, s.weight]))
  expect(w.ugg).toBeCloseTo((w.opgg ?? 0) / 2)
})

test('the same option from both sources merges, even with perks in another order', () => {
  const m = mergeBuilds([
    base({ source: 'ugg', runes: [{ games: 60, wins: 30, value: page([8010, 8299, 8444, 8453, 9105, 9111]) }] }),
    base({
      source: 'opgg',
      patch: '16.23',
      runes: [{ games: 80, wins: 40, value: page([8010, 9111, 9105, 8299, 8453, 8444]) }],
    }),
  ])
  expect(m.runes).toHaveLength(1)
  expect(m.runes[0]).toMatchObject({ games: 140, wins: 70, score: 0.7 })
  expect(m.runes[0]?.value.perks[1]).toBe(9111) // op.gg (keystone-first) order kept
})

test('ranks by weighted pick share, not raw games', () => {
  const m = mergeBuilds([
    base({
      source: 'ugg',
      games: 10000,
      spells: [
        { games: 5000, wins: 2500, value: [4, 12] },
        { games: 4000, wins: 2000, value: [4, 14] },
      ],
    }),
    base({ source: 'opgg', games: 10000, spells: [{ games: 9000, wins: 4500, value: [14, 4] }] }),
  ])
  expect(m.spells.map((s) => s.value)).toEqual([
    [14, 4],
    [4, 12],
  ])
})

test('the patch label ignores a totals-only source that is ahead', () => {
  const spells = [{ games: 80, wins: 40, value: [4, 14] }]
  const m = mergeBuilds([
    base({ source: 'ugg', patch: '16.23', spells }),
    base({ source: 'deeplol', patch: '16.24', games: 400 }),
  ])
  expect(m.patch).toBe('16.23')
})

test('rejects candidates for different roles', () => {
  expect(() => mergeBuilds([base({}), base({ role: 'JUNGLE' })])).toThrow(/share champion and role/)
})

test('a source with champion totals only (deeplol) adds games but does not dilute option scores', () => {
  const spells = [{ games: 80, wins: 40, value: [4, 14] }]
  const without = mergeBuilds([base({ source: 'ugg', games: 100, spells })])
  const m = mergeBuilds([
    base({ source: 'ugg', games: 100, spells }),
    base({ source: 'deeplol', games: 400, wins: 200 }),
  ])
  expect(m.games).toBe(500)
  expect(m.sources.map((s) => s.source)).toEqual(['ugg', 'deeplol'])
  expect(m.spells).toEqual(without.spells.map((s) => ({ ...s })))
  expect(m.spells[0]?.score).toBeCloseTo(0.8)
})
