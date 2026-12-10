import { expect, test } from 'vitest'
import { createDeeplol, type DeeplolBuild, parseDeeplol } from './deeplol.ts'
import fixture from './fixtures/deeplol-266.json' with { type: 'json' }

test('keeps champion games and win rate per lane, no options', () => {
  const builds = parseDeeplol(266, '16.24', fixture as DeeplolBuild)
  // Aram (games: null) is not a role.
  expect(builds.map((b) => b.role)).toEqual(['TOP', 'JUNGLE'])
  expect(builds[0]).toMatchObject({ source: 'deeplol', patch: '16.24', games: 1073, wins: 537 })
  expect(builds[0]?.runes).toEqual([])
  expect(builds[0]?.coreItems).toEqual([])
})

test('reads the patch from /champion/version and asks KR', async () => {
  const urls: string[] = []
  const source = createDeeplol(async (url) => {
    urls.push(url)
    return url.includes('/champion/version') ? { recent_version: '16.24' } : fixture
  })
  expect((await source.fetchChampion(266))[0]?.patch).toBe('16.24')
  expect(urls[1]).toContain('platform_id=KR&game_version=16.24')
})
