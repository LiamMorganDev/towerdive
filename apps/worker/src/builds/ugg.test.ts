import { expect, test } from 'vitest'
import overview from './fixtures/ugg-overview-266.json' with { type: 'json' }
import { latestUggPatch, parseUggOverview, type UggOverview } from './ugg.ts'

test('decodes every role of the world / emerald+ block', () => {
  const builds = parseUggOverview(266, '16_23', overview as unknown as UggOverview)
  expect(builds.map((b) => b.role).sort()).toEqual(['BOTTOM', 'JUNGLE', 'MIDDLE', 'TOP', 'UTILITY'])
  const top = builds.find((b) => b.role === 'TOP')
  expect(top).toMatchObject({ source: 'ugg', patch: '16.23', games: 185013, wins: 92801 })
  expect(top?.spells[0]?.value).toEqual([4, 14])
  expect(top?.runes[0]?.value.shards).toEqual([5008, 5008, 5001])
  expect(top?.skillOrder[0]?.value.maxOrder).toEqual(['Q', 'E', 'W'])
  expect(top?.situationalItems[0]?.value).toBe(6333)
})

test('picks the newest patch from the versions manifest', async () => {
  const manifest = { '15_7': { overview: '1.5.0' }, '16_23': { overview: '1.5.0' }, '16_9': { overview: '1.4.0' } }
  expect(await latestUggPatch(async () => manifest)).toEqual({ patch: '16_23', overview: '1.5.0' })
})
