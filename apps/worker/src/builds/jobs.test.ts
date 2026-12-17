import type { BuildSource } from '@towerdive/shared'
import type { Job, Queue } from 'bullmq'
import { expect, test, vi } from 'vitest'
import type { SourceControl } from '../admin.ts'

const saved: unknown[] = []
vi.mock('@towerdive/db', async (orig) => ({
  ...(await orig<typeof import('@towerdive/db')>()),
  upsertMergedBuild: async (_db: unknown, b: unknown) => void saved.push(b),
  crawledBuildAggregates: async () => ({
    base: [{ role: 'TOP', patch: '16.24', n: 1, wins: 1, key: null, x: null }],
    spells: [{ role: 'TOP', patch: '16.24', n: 1, wins: 1, key: [4, 14], x: null }],
    runes: [],
    runeStats: [],
    skills: [],
    itemGames: [],
    starters: [],
    cores: [],
    situational: [],
    slots: [],
    boots: [],
    items: [],
  }),
}))
vi.mock('../profiles/champions.ts', () => ({ championLookup: async () => () => ({ id: 'Aatrox', name: 'Aatrox' }) }))
vi.mock('./riot.ts', async (orig) => ({
  ...(await orig<typeof import('./riot.ts')>()),
  itemKinds: async () => ({ legendary: new Set(), boots: new Set() }),
}))

test('every scraper switched off: no scraper is fetched, the crawler path still saves', async () => {
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(String(url))
    return Response.json(['16.24.1', '16.23.1'])
  })
  const { buildsProcessor } = await import('./jobs.ts')
  const { BUILD_SOURCES } = await import('./refresh.ts')
  const spies = BUILD_SOURCES.map((s: BuildSource) => vi.spyOn(s, 'fetchChampion'))
  const none: SourceControl = { enabled: async () => [], record: async () => {} }
  await buildsProcessor({} as never, {} as Queue, none)({ name: 'builds:champion', data: { championKey: 266 } } as Job)
  expect(spies.every((s) => s.mock.calls.length === 0)).toBe(true)
  expect(urls.every((u) => u.includes('ddragon'))).toBe(true)
  expect(saved).toHaveLength(1)
}, 30_000) // the dynamic imports of jobs.ts + every scraper take > 5s under the full parallel `pnpm check`
