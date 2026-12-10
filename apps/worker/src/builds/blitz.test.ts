import { expect, test } from 'vitest'
import { type BlitzBuilds, blitzUrl, createBlitz, parseBlitzBuilds } from './blitz.ts'
import top from './fixtures/blitz-266-top.json' with { type: 'json' }

const fixture = top as unknown as BlitzBuilds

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

test('asks every position, keeps only roles with data', async () => {
  const calls: string[] = []
  const source = createBlitz(async (url) => {
    calls.push(url)
    return url.endsWith('=TOP') ? fixture : { data: [] }
  })
  const builds = await source.fetchChampion(266)
  expect(builds.map((b) => b.role)).toEqual(['TOP'])
  expect(calls).toHaveLength(5)
  expect(calls[0]).toBe(blitzUrl(266, 'TOP'))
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
