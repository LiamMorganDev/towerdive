import {
  healthSchema,
  type MergedBuild,
  mergedBuildSchema,
  mockMatchDetail,
  mockProfile,
  type Profile,
  profileResponseSchema,
  type RefreshState,
} from '@towerdive/shared'
import { expect, test } from 'vitest'
import { createApp } from './app.ts'

const build: MergedBuild = {
  championKey: 266,
  role: 'TOP',
  patch: '16.24',
  games: 10,
  wins: 5,
  patchGames: 10,
  patchWins: 5,
  sources: [{ source: 'opgg', patch: '16.24', games: 10, weight: 3.16 }],
  runes: [],
  spells: [],
  starterItems: [],
  coreItems: [],
  boots: [],
  situationalItems: [],
  skillOrder: [],
  itemSlots: [{ games: 6, wins: 4, score: 0.6, value: { slot: 1, item: 6692 } }],
  items: [{ games: 7, wins: 4, score: 0.7, value: 6692 }],
  runeStats: [{ games: 9, wins: 5, score: 0.9, value: { id: 5008, shard: 'flex' } }],
  history: { all: [{ date: '2026-12-01', wr: 50, pr: 5, br: 6, games: 1000 }], emerald_plus: [] },
  updatedAt: '2026-12-09T12:00:00.000Z',
}
const NOW = new Date('2026-12-09T12:00:00Z')
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString()

function setup(opts: { profile?: Profile | null; state?: RefreshState } = {}) {
  const enqueued: string[] = []
  const app = createApp({
    latestMergedBuilds: async (key) => (key === 266 ? [build] : []),
    championPatchStats: async (key) =>
      key === 266
        ? [
            { role: 'TOP', patch: '16.24', games: 10, wins: 5 },
            { role: 'TOP', patch: '16.23', games: 20, wins: 11 },
          ]
        : [],
    itemStats: async () => ({
      items: [{ item: 6692, games: 7, wins: 4 }],
      slots: [{ slot: 1, item: 6692, games: 6, wins: 4 }],
    }),
    runeStats: async () => [{ id: 5008, shard: 'flex', games: 9, wins: 5 }],
    getProfile: async (platform, id) =>
      platform === 'EUW1' && id.gameName === 'Some One' && id.tagLine === 'EUW' ? (opts.profile ?? null) : null,
    getMatchDetail: async (_p, id, matchId) =>
      opts.profile && matchId === opts.profile.matches[0]?.id ? mockMatchDetail(opts.profile.matches[0], id) : null,
    profiles: {
      status: async () => opts.state ?? 'idle',
      enqueue: async (platform, id, renew) => void enqueued.push(`${platform} ${id.gameName}#${id.tagLine} ${renew}`),
    },
    now: () => NOW,
  })
  return { app, enqueued }
}
const { app } = setup()

test('GET /health returns ok', async () => {
  const res = await app.request('/health')
  expect(res.status).toBe(200)
  expect(healthSchema.parse(await res.json())).toEqual({ status: 'ok', service: 'api' })
})

test('GET /builds/:championKey returns every role it has', async () => {
  const res = await app.request('/builds/266')
  expect(res.status).toBe(200)
  const body = (await res.json()) as { builds: unknown[]; patches: unknown[] }
  expect(body.builds.map((b) => mergedBuildSchema.parse(b))).toEqual([build])
  expect(body.patches).toEqual([
    { role: 'TOP', patch: '16.24', games: 10, wins: 5 },
    { role: 'TOP', patch: '16.23', games: 20, wins: 11 },
  ])
  expect(await (await app.request('/builds/103')).json()).toEqual({ builds: [], patches: [] })
})

test('GET /stats/items and /stats/runes return the all-champion tables', async () => {
  expect(await (await app.request('/stats/items')).json()).toEqual({
    items: [{ item: 6692, games: 7, wins: 4 }],
    slots: [{ slot: 1, item: 6692, games: 6, wins: 4 }],
  })
  expect(await (await app.request('/stats/runes')).json()).toEqual({
    runes: [{ id: 5008, shard: 'flex', games: 9, wins: 5 }],
  })
})

test('GET /builds 400s on a bad champion key', async () => {
  expect((await app.request('/builds/aatrox')).status).toBe(400)
})

test('GET /profiles: unknown → null profile + a queued refresh', async () => {
  const { app, enqueued } = setup()
  const res = await app.request('/profiles/euw/Some%20One-EUW')
  expect(profileResponseSchema.parse(await res.json())).toEqual({ profile: null, refresh: 'queued' })
  expect(enqueued).toEqual(['EUW1 Some One#EUW false'])
})

test('GET /profiles: fresh profile is served without a refresh; stale one queues one', async () => {
  const fresh = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(5) } })
  const body = profileResponseSchema.parse(await (await fresh.app.request('/profiles/euw/Some%20One-EUW')).json())
  expect(body.refresh).toBe('idle')
  expect(body.profile?.riotId.gameName).toBe('Nightlane')
  expect(fresh.enqueued).toEqual([])

  const stale = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(30) } })
  await stale.app.request('/profiles/euw/Some%20One-EUW')
  expect(stale.enqueued).toHaveLength(1)
})

test('GET /profiles: a not_found job is reported and not re-queued', async () => {
  const { app, enqueued } = setup({ state: 'not_found' })
  expect(await (await app.request('/profiles/euw/Some%20One-EUW')).json()).toEqual({
    profile: null,
    refresh: 'not_found',
  })
  expect(enqueued).toEqual([])
})

test('GET /profiles 400s on a bad platform or Riot ID', async () => {
  const { app } = setup()
  expect((await app.request('/profiles/mars/Some%20One-EUW')).status).toBe(400)
  expect((await app.request('/profiles/euw/NoTag')).status).toBe(400)
})

test('POST refresh: renews, with a 2-minute cooldown per profile', async () => {
  const recent = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(1) } })
  const res = await recent.app.request('/profiles/euw/Some%20One-EUW/refresh', { method: 'POST' })
  expect(res.status).toBe(429)
  expect(await res.json()).toMatchObject({ retryAfterSec: 60 })

  const old = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(3) } })
  expect((await old.app.request('/profiles/euw/Some%20One-EUW/refresh', { method: 'POST' })).status).toBe(202)
  expect(old.enqueued).toEqual(['EUW1 Some One#EUW true'])
})

test('GET match detail', async () => {
  const profile = mockProfile()
  const { app } = setup({ profile })
  const ok = await app.request(`/profiles/euw/Some%20One-EUW/matches/${profile.matches[0]?.id}`)
  expect(ok.status).toBe(200)
  expect(((await ok.json()) as { participants: unknown[] }).participants).toHaveLength(10)
  expect((await app.request('/profiles/euw/Some%20One-EUW/matches/EUW1_1')).status).toBe(404)
})
