import { expect, test } from 'vitest'
import jungle from './fixtures/opgg-266-jungle.json' with { type: 'json' }
import top from './fixtures/opgg-266-top.json' with { type: 'json' }
import { createOpgg, type OpggChampion, opggUrl, parseOpggChampion } from './opgg.ts'

test('decodes a position response', () => {
  const b = parseOpggChampion(266, 'TOP', top as OpggChampion)
  expect(b).toMatchObject({ source: 'opgg', role: 'TOP', patch: '16.24', games: 2335 })
  expect(b.runes[0]?.value.perks).toHaveLength(6)
  expect(b.boots[0]?.value).toBe(3047)
  expect(b.skillOrder[0]?.value.maxOrder).toEqual(['Q', 'E', 'W'])
})

test('fetches only the roles the champion is played in', async () => {
  const urls: string[] = []
  const source = createOpgg(async (url) => {
    urls.push(url)
    return url.includes('/JUNGLE') ? jungle : top
  })
  const builds = await source.fetchChampion(266)
  expect(builds.map((b) => b.role)).toEqual(['TOP', 'JUNGLE'])
  expect(urls).toEqual([opggUrl(266, 'TOP'), opggUrl(266, 'JUNGLE')])
  expect(builds[1]?.spells[0]?.value).toContain(11) // Smite
})
