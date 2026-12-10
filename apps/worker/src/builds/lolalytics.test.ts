import { expect, test } from 'vitest'
import fixture from './fixtures/lolalytics-aatrox-top.json' with { type: 'json' }
import { champSlugs, createLolalytics, decodeQwik, findBuild, lolalyticsUrl, parseLolalytics } from './lolalytics.ts'

test('decodeQwik resolves base-36 refs, shares objects, survives cycles, skips control-char strings', () => {
  // objs: 0 = root, 1 = "a", 2 = {x: "a", loop: root}, 3 = 42, 4 = "\u0001" (undefined marker), 5 = [42, "a"]
  const q = {
    _entry: '0',
    _objs: [{ obj: '2', nums: '5', gone: '4' }, 'a', { x: '1', loop: '0', n: '3' }, 42, '\u0001', ['3', '1']],
  }
  const d = decodeQwik(q) as { obj: { x: string; loop: unknown; n: number }; nums: unknown[]; gone: unknown }
  expect(d.obj).toMatchObject({ x: 'a', n: 42 })
  expect(d.obj.loop).toBe(d)
  expect(d.nums).toEqual([42, 'a'])
  expect(d.gone).toBeUndefined()
  // refs above 9 are base 36: "a" = index 10
  const wide = { _entry: '0', _objs: [{ v: 'a' }, ...Array(9).fill(0), 'ten'] }
  expect(decodeQwik(wide)).toEqual({ v: 'ten' })
})

test('maps the build loader (found by its header key) into a candidate', () => {
  const d = decodeQwik(fixture)
  const b = parseLolalytics(266, 'TOP', findBuild(d))
  expect(b).toMatchObject({ source: 'lolalytics', role: 'TOP', patch: '16.24', games: 13234, wins: 6684 })
  expect(b.runes[0]).toEqual({
    games: 11394,
    wins: 5739,
    value: {
      primaryStyle: 8000,
      subStyle: 8400,
      perks: [8010, 9111, 9105, 8299, 8453, 8473],
      shards: [5008, 5008, 5001],
    },
  })
  expect(b.spells[0]?.value).toEqual([4, 14])
  expect(b.starterItems[0]?.value).toEqual([1055, 2003])
  expect(b.coreItems[0]?.value).toEqual([6692, 3047, 6610])
  expect(b.boots.map((x) => x.value)).not.toContain(9999)
  expect(b.boots[0]).toEqual({ games: 8235, wins: 4211, value: 3047 })
  expect(b.situationalItems[0]?.value).toBe(6333)
  expect(b.skillOrder[0]?.value.maxOrder).toEqual(['Q', 'E', 'W'])
  expect(b.skillOrder[0]?.value.levels.slice(0, 6)).toEqual(['Q', 'E', 'W', 'Q', 'Q', 'R'])
  expect(champSlugs(d)).toMatchObject({ '266': 'aatrox', '36': 'drmundo', '20': 'nunu' })
})

test('maps per-slot and overall item win rates, per-rune stats (with shard rows) and the daily history', () => {
  const b = parseLolalytics(266, 'TOP', findBuild(decodeQwik(fixture)))
  // item1…item5 rows [id, wr, pr, games, minute]: wins = round(games × wr%)
  expect(b.itemSlots).toHaveLength(15)
  expect(b.itemSlots[0]).toEqual({ games: 6647, wins: 3351, value: { slot: 1, item: 6692, minute: 12 } })
  expect(b.itemSlots[3]?.value).toMatchObject({ slot: 2, item: 6610 })
  expect(b.itemSlots.every((s) => typeof s.value.minute === 'number')).toBe(true)
  expect(b.items[0]).toEqual({ games: 7115, wins: 3604, value: 6692 })
  const rune = (id: number, shard?: string) => b.runeStats.find((r) => r.value.id === id && r.value.shard === shard)
  expect(rune(8010)).toMatchObject({ games: 13328, wins: 6717 })
  // 9111 sits in two rows (13225 + 332 games): summed
  expect(rune(9111)).toMatchObject({ games: 13557 })
  // shards: "5008" = offense, "5008f" = flex, "5001" = defense
  expect(rune(5008, 'offense')?.games).toBe(13880)
  expect(rune(5008, 'flex')?.games).toBe(15299)
  expect(rune(5001, 'defense')?.games).toBe(11950)
  // move speed only exists in the flex row
  expect(rune(5010, 'flex')).toMatchObject({ games: 68, wins: 45 })
  expect(rune(5010, 'offense')).toBeUndefined()
  expect(b.history.all[0]).toEqual({ date: '2026-11-06', wr: 50.38, pr: 5.41, br: 6.45, games: 45836 })
  // emerald_plus = emerald + diamond_plus: games add, wr is the games-weighted mean
  const [e, d] = [7306, 5657]
  expect(b.history.emerald_plus[0]).toMatchObject({ date: '2026-11-06', games: e + d })
  expect(b.history.emerald_plus[0]?.wr).toBeCloseTo((51.66 * e + 53.01 * d) / (e + d), 1)
  expect(b.history.all).toHaveLength(3)
})

test('a malformed extra block empties only that block, the core build survives', () => {
  const good = findBuild(decodeQwik(fixture))
  const { graph, runes } = good
  if (!graph || !runes) throw new Error('fixture lacks graph/runes')
  const noEmerald = { ...graph, n: { all: graph.n.all } } as never // a rank series missing → TypeError
  const badHistory = parseLolalytics(266, 'TOP', { ...good, graph: noEmerald })
  expect(badHistory.history).toEqual({ all: [], emerald_plus: [] })
  expect(badHistory.itemSlots).toHaveLength(15)
  expect(badHistory.runes).toHaveLength(1)
  expect(badHistory.spells).toHaveLength(1)
  expect(badHistory.coreItems).toHaveLength(1)
  // one rune row with wins > games (wr 150%) fails the schema: runeStats empty, history and items kept
  const badRune = { ...good, runes: { stats: { ...runes.stats, '8010': [[86.2, 150, 100]] } } } as never
  const b = parseLolalytics(266, 'TOP', badRune)
  expect(b.runeStats).toEqual([])
  expect(b.history.all).toHaveLength(3)
  expect(b.items).toHaveLength(3)
  // item id 0 → items block empty only
  const badItem = { ...good, popularItem: [[0, 50, 1, 10, 10]] } as never
  expect(parseLolalytics(266, 'TOP', badItem)).toMatchObject({ items: [], runes: expect.any(Array) })
})

test('a lane page without item, rune or graph data still parses, with empty blocks', () => {
  const { item1, item2, item3, item4, item5, popularItem, runes, graph, ...rest } = findBuild(decodeQwik(fixture))
  const b = parseLolalytics(266, 'TOP', rest)
  expect([b.itemSlots, b.items, b.runeStats]).toEqual([[], [], []])
  expect(b.history).toEqual({ all: [], emerald_plus: [] })
})

test('learns the slug from champPath, then fetches every lane and keeps the played ones', async () => {
  const urls: string[] = []
  const source = createLolalytics(async (url) => {
    urls.push(url)
    return fixture
  })
  const builds = await source.fetchChampion(36)
  // The fixture answers every lane identically, so all five pass the 5% filter.
  expect(builds).toHaveLength(5)
  expect(urls[0]).toBe(lolalyticsUrl('aatrox', 'top'))
  expect(urls[1]).toBe(lolalyticsUrl('drmundo', 'top'))
  expect(urls.map((u) => u.match(/lane=(\w+)/)?.[1]).slice(1)).toEqual(['top', 'jungle', 'middle', 'bottom', 'support'])
  expect(builds.map((b) => b.role)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
  await expect(source.fetchChampion(99999)).rejects.toThrow(/no slug/)
})

test('retries the slug map after a failed bootstrap, and skips a lane without a build loader', async () => {
  let calls = 0
  const source = createLolalytics(async (url) => {
    calls++
    if (calls === 1) throw new Error('503')
    return url.includes('lane=jungle') ? { _entry: '0', _objs: [{ loaders: '1' }, {}] } : fixture
  })
  await expect(source.fetchChampion(36)).rejects.toThrow(/503/)
  const builds = await source.fetchChampion(36)
  expect(builds.map((b) => b.role)).toEqual(['TOP', 'MIDDLE', 'BOTTOM', 'UTILITY'])
})
