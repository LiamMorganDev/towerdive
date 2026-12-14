import { expect, test } from 'vitest'
import {
  type BlitzBuilds,
  blitzItemsUrl,
  blitzOtpUrl,
  blitzUrl,
  createBlitz as create,
  parseBlitzBuilds,
  parseBlitzItems,
} from './blitz.ts'
import top from './fixtures/blitz-266-top.json' with { type: 'json' }
import itemFixture from './fixtures/blitz-266-top-items.json' with { type: 'json' }

const fixture = top as unknown as BlitzBuilds
const createBlitz = (fetchJson: (url: string) => Promise<unknown>) => create(fetchJson, 0) // no pause between item requests

test('sums the tags and builds the most-picked rune page from per-rune stats', () => {
  const b = parseBlitzBuilds(266, 'TOP', fixture)
  expect(b).toMatchObject({ source: 'blitz', role: 'TOP', patch: '16.24', games: 10285, wins: 5971 })
  expect(b?.runes[0]?.value).toEqual({
    primaryStyle: 8000,
    subStyle: 8400,
    perks: [8010, 9111, 9105, 8299, 8473, 8453],
    shards: [5008, 5008, 5001],
  })
  expect(b?.spells[0]).toEqual({ games: 8024, wins: 4681, value: [4, 14] })
  expect(b?.starterItems[0]?.value).toEqual([1055, 2003])
  expect(b?.coreItems[0]).toEqual({ games: 687, wins: 393, value: [6692, 3047, 6610] })
  expect(b?.situationalItems[0]?.value).toBe(3047)
  expect(b?.skillOrder[0]?.value.maxOrder).toEqual(['Q', 'E', 'W'])
  expect(b?.skillOrder[0]?.value.levels).toHaveLength(18)
})

const items = (url: string) => (url.includes('item_slot=2') ? itemFixture.slot2 : itemFixture.all)

test('asks every position, keeps only roles with data, then fetches items and OTP builds for those roles only', async () => {
  const calls: string[] = []
  const source = createBlitz(async (url) => {
    calls.push(url)
    if (url.includes('champion_item_stats')) return items(url)
    if (url.includes('is_otp=true')) return { data: [] }
    return url.endsWith('=TOP') ? fixture : { data: [] }
  })
  const builds = await source.fetchChampion(266)
  expect(builds.map((b) => b.role)).toEqual(['TOP'])
  // 5 positions + (overall + 5 slots + 1 otp) for the one kept role
  expect(calls).toHaveLength(5 + 6 + 1)
  expect(calls[0]).toBe(blitzUrl(266, 'TOP'))
  expect(calls.slice(5, 11)).toEqual([undefined, 1, 2, 3, 4, 5].map((slot) => blitzItemsUrl(266, 'TOP', slot)))
  expect(calls[11]).toBe(blitzOtpUrl(266, 'TOP'))
  expect(builds[0]?.items).toHaveLength(3)
  expect(builds[0]?.variants.length).toBeGreaterThan(0)
  // the same fixture answers every slot request that is not slot 2, so slots 1,3,4,5 get the "ALL" rows too
  expect(builds[0]?.itemSlots.filter((s) => s.value.slot === 2).map((s) => s.value.item)).toEqual([6697, 6631, 6699])
})

test('item win rates: overall and per slot, other-patch rows dropped', () => {
  const stale = { data: itemFixture.all.data.map((r) => ({ ...r, patch: '16.23' })) }
  const r = parseBlitzItems('16.24', itemFixture.all, [itemFixture.slot2, stale])
  expect(r.items[0]).toEqual({ games: 222, wins: 135, value: 3065 })
  expect(r.itemSlots).toHaveLength(3)
  expect(r.itemSlots[2]).toEqual({ games: 875, wins: 470, value: { slot: 1, item: 6699 } }) // slot = response position
})

test('per-rune stats: keystones, minors and one shard per row, summed over tags', () => {
  const b = parseBlitzBuilds(266, 'TOP', fixture)
  const stat = (id: number, shard?: string) => b?.runeStats.find((r) => r.value.id === id && r.value.shard === shard)
  const tags = fixture.data
  expect(stat(8010)?.games).toBe(
    tags.flatMap((t) => t.keystone).reduce((s, k) => (k.keystone_id === 8010 ? s + k.games : s), 0),
  )
  expect(stat(5008, 'offense')).toBeDefined()
  expect(stat(5011, 'defense')).toBeDefined()
  expect(b?.runeStats.every((r) => r.wins <= r.games)).toBe(true)
})

test('a failing item request keeps the build without items', async () => {
  const source = createBlitz(async (url) => {
    if (url.includes('champion_item_stats')) throw new Error('503')
    return url.endsWith('=TOP') ? fixture : { data: [] }
  })
  const [b] = await source.fetchChampion(266)
  expect(b).toMatchObject({ role: 'TOP', items: [], itemSlots: [] })
})

test('drops a role with a thin sample next to the main one', async () => {
  const thin = { data: [{ ...fixture.data[0], games: 100, wins: 50 }] }
  const source = createBlitz(async (url) =>
    url.endsWith('=TOP') ? fixture : url.endsWith('=JUNGLE') ? thin : { data: [] },
  )
  expect((await source.fetchChampion(266)).map((b) => b.role)).toEqual(['TOP'])
})

const tag = (patch: string) => ({ data: [{ ...fixture.data[0], patch }] })

test('keeps only roles on the newest patch, comparing patches numerically', async () => {
  const at = (jungle: string) =>
    createBlitz(async (url) =>
      url.endsWith('=TOP') ? tag('16.24') : url.endsWith('=JUNGLE') ? tag(jungle) : { data: [] },
    )
  expect((await at('16.23').fetchChampion(266)).map((b) => b.role)).toEqual(['TOP'])
  // '16.10' is newer than '16.9' (a string sort would say otherwise)
  const mixed = createBlitz(async (url) =>
    url.endsWith('=TOP') ? tag('16.9') : url.endsWith('=JUNGLE') ? tag('16.10') : { data: [] },
  )
  expect((await mixed.fetchChampion(266)).map((b) => b.role)).toEqual(['JUNGLE'])
})

test('a malformed role is skipped, not fatal', async () => {
  const broken = { data: [{ ...fixture.data[0], keystone: [] }] }
  const source = createBlitz(async (url) =>
    url.endsWith('=JUNGLE') ? broken : url.endsWith('=TOP') ? fixture : { data: [] },
  )
  expect((await source.fetchChampion(266)).map((b) => b.role)).toEqual(['TOP'])
})
