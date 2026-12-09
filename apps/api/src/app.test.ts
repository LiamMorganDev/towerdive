import { healthSchema, type MergedBuild, mergedBuildSchema } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { createApp } from './app.ts'

const build: MergedBuild = {
  championKey: 266,
  role: 'TOP',
  patch: '16.24',
  games: 10,
  wins: 5,
  sources: [{ source: 'opgg', patch: '16.24', games: 10, weight: 3.16 }],
  runes: [],
  spells: [],
  starterItems: [],
  coreItems: [],
  boots: [],
  situationalItems: [],
  skillOrder: [],
  updatedAt: '2026-12-09T12:00:00.000Z',
}
const app = createApp({ latestMergedBuilds: async (key) => (key === 266 ? [build] : []) })

test('GET /health returns ok', async () => {
  const res = await app.request('/health')
  expect(res.status).toBe(200)
  expect(healthSchema.parse(await res.json())).toEqual({ status: 'ok', service: 'api' })
})

test('GET /builds/:championKey returns every role it has', async () => {
  const res = await app.request('/builds/266')
  expect(res.status).toBe(200)
  const body = (await res.json()) as { builds: unknown[] }
  expect(body.builds.map((b) => mergedBuildSchema.parse(b))).toEqual([build])
  expect(await (await app.request('/builds/103')).json()).toEqual({ builds: [] })
})

test('GET /builds 400s on a bad champion key', async () => {
  expect((await app.request('/builds/aatrox')).status).toBe(400)
})
