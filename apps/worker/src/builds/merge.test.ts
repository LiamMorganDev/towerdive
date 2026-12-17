import type { BuildCandidate } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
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
  itemSlots: [],
  items: [],
  runeStats: [],
  history: { all: [], emerald_plus: [] },
  variants: [],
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

test('item, slot and rune stats sum across sources, keep every option and keep shard rows apart', () => {
  const lola = base({
    source: 'lolalytics',
    patch: '16.24',
    games: 400,
    itemSlots: [
      { games: 100, wins: 55, value: { slot: 1, item: 6692, minute: 10 } },
      { games: 80, wins: 40, value: { slot: 2, item: 6692 } },
    ],
    items: Array.from({ length: 8 }, (_, i) => ({ games: 10 + i, wins: 5, value: 3000 + i })),
    runeStats: [
      { games: 300, wins: 150, value: { id: 5008, shard: 'offense' as const } },
      { games: 200, wins: 100, value: { id: 5008, shard: 'flex' as const } },
      { games: 350, wins: 180, value: { id: 8010 } },
    ],
  })
  const blitz = base({
    source: 'blitz',
    patch: '16.24',
    games: 400,
    itemSlots: [{ games: 50, wins: 25, value: { slot: 1, item: 6692, minute: 25 } }],
    items: [{ games: 5, wins: 2, value: 3000 }],
    runeStats: [{ games: 100, wins: 40, value: { id: 5008, shard: 'offense' as const } }],
  })
  const m = mergeBuilds([lola, blitz])
  expect(m.itemSlots.find((s) => s.value.slot === 1)).toMatchObject({ games: 150, wins: 80 })
  // buy minute: games-weighted over sources that have one (100 × 10 + 50 × 25) / 150 = 15; none → null
  expect(m.itemSlots.find((s) => s.value.slot === 1)?.value.minute).toBeCloseTo(15)
  expect(m.itemSlots.find((s) => s.value.slot === 2)?.value.minute).toBeNull()
  expect(m.itemSlots.find((s) => s.value.slot === 2)).toMatchObject({ games: 80, wins: 40 })
  expect(m.items).toHaveLength(8) // not cut to the top 6
  expect(m.items.find((i) => i.value === 3000)).toMatchObject({ games: 15, wins: 7 })
  expect(m.runeStats.find((r) => r.value.id === 5008 && r.value.shard === 'offense')).toMatchObject({
    games: 400,
    wins: 190,
  })
  expect(m.runeStats.filter((r) => r.value.id === 5008)).toHaveLength(2)
  expect(m.runeStats.find((r) => r.value.id === 8010)?.value).toEqual({ id: 8010 })
})

test('history is carried through from the one source that has it', () => {
  const point = { date: '2026-12-01', wr: 50, pr: 5, br: 6, games: 1000 }
  const history = { all: [point], emerald_plus: [point] }
  expect(mergeBuilds([base({ source: 'ugg' }), base({ source: 'lolalytics', history })]).history).toEqual(history)
  expect(mergeBuilds([base({})]).history).toEqual({ all: [], emerald_plus: [] })
})

test('patchGames/patchWins count only sources on the labelled patch', () => {
  const spells = [{ games: 80, wins: 40, value: [4, 14] }]
  const m = mergeBuilds([
    base({ source: 'ugg', patch: '16.23', games: 300, wins: 150, spells }),
    base({ source: 'opgg', patch: '16.24', games: 100, wins: 60, spells }),
    base({ source: 'blitz', patch: '16.24', games: 50, wins: 20, spells }),
  ])
  expect([m.games, m.wins]).toEqual([450, 230])
  expect([m.patchGames, m.patchWins]).toEqual([150, 80])
})

describe('crawler threshold per block', () => {
  const rune = page([8010, 8299, 8444, 8453, 9105, 9111])
  const riot = (games: number, over: Partial<BuildCandidate> = {}) =>
    base({
      source: 'riot',
      games: 5000,
      runes: [{ games: 5000, wins: 2500, value: rune }],
      spells: [{ games, wins: Math.floor(games / 2), value: [4, 14] }],
      blockGames: { runes: 5000, spells: games },
      ...over,
    })
  const ugg = base({
    source: 'ugg',
    spells: [{ games: 90, wins: 45, value: [4, 12] }],
    runes: [{ games: 90, wins: 45, value: page([8000, 9111, 9104, 8299, 8444, 8451]) }],
  })

  test('199 games for the block: riot joins the blend', () => {
    const m = mergeBuilds([ugg, riot(199)])
    expect(m.spells.map((s) => s.value)).toEqual(
      expect.arrayContaining([
        [4, 12],
        [4, 14],
      ]),
    )
    expect(m.sources.map((s) => s.source).sort()).toEqual(['riot', 'ugg'])
  })

  test('200 games: riot is the only source of that block, others still sit in the sources list', () => {
    const m = mergeBuilds([ugg, riot(200)])
    expect(m.spells.map((s) => s.value)).toEqual([[4, 14]])
    expect(m.sources.map((s) => s.source).sort()).toEqual(['riot', 'ugg'])
  })

  test('a block riot has no data for (perks null) blends even when its total games are >= 200', () => {
    const m = mergeBuilds([ugg, riot(200, { runes: [], blockGames: { spells: 200 } })])
    expect(m.runes).toHaveLength(1)
    expect(m.runes[0]?.value.primaryStyle).toBe(8000) // ugg's page
    expect(m.spells.map((s) => s.value)).toEqual([[4, 14]])
  })

  test('riot on an older patch than the label is never primary', () => {
    const m = mergeBuilds([ugg, riot(500, { patch: '16.22' })])
    expect(m.spells.map((s) => s.value)).toEqual(
      expect.arrayContaining([
        [4, 12],
        [4, 14],
      ]),
    )
  })
})
