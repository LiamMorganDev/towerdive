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
