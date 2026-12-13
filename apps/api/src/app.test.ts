import type { YouRow } from '@towerdive/db'
import {
  healthSchema,
  liveResponseSchema,
  type MatchupRow,
  type MergedBuild,
  matchDetailSchema,
  matchupsResponseSchema,
  mergedBuildSchema,
  mockMatchDetail,
  mockProfile,
  type Profile,
  profileResponseSchema,
  profileSuggestionSchema,
  type RefreshState,
  type TierRow,
  tiersResponseSchema,
  vsResponseSchema,
} from '@towerdive/shared'
import { expect, test } from 'vitest'
import { createApp } from './app.ts'
import { fakeAccounts, testAuth } from './fake-accounts.ts'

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
  itemSlots: [{ games: 6, wins: 4, score: 0.6, value: { slot: 1, item: 6692, minute: null } }],
  items: [{ games: 7, wins: 4, score: 0.7, value: 6692 }],
  runeStats: [{ games: 9, wins: 5, score: 0.9, value: { id: 5008, shard: 'flex' } }],
  history: { all: [{ date: '2026-12-01', wr: 50, pr: 5, br: 6, games: 1000 }], emerald_plus: [] },
  updatedAt: '2026-12-09T12:00:00.000Z',
}
const NOW = new Date('2026-12-09T12:00:00Z')
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString()

const tierRow: TierRow = {
  championKey: 266,
  championId: 'Aatrox',
  role: 'TOP',
  bracket: 'EMERALD_PLUS',
  region: 'GLOBAL',
  patch: '16.24',
  games: 2000,
  wins: 1020,
  pickRate: 0.08,
  banRate: 0.07,
  tier: 'S',
  score: 2,
  rank: 1,
  rankDelta: 2,
  counters: [],
  sources: [{ source: 'opgg', games: 2000 }],
  updatedAt: '2026-12-09T12:00:00.000Z',
}
const matchupRow: MatchupRow = {
  championKey: 266,
  championId: 'Aatrox',
  opponentKey: 122,
  opponentId: 'Darius',
  role: 'TOP',
  bracket: 'EMERALD_PLUS',
  region: 'GLOBAL',
  patch: '16.24',
  games: 600,
  wins: 290,
  goldAt15: -120,
  xpAt15: -40,
  csAt15: -2,
  updatedAt: '2026-12-09T12:00:00.000Z',
}
const myGame = (o: Partial<YouRow>): YouRow => ({
  matchId: 'EUW1_1',
  championId: 'Aatrox',
  role: 'TOP',
  win: true,
  kills: 5,
  deaths: 2,
  assists: 3,
  startedAt: new Date('2026-12-08T12:00:00Z'),
  opponentId: 'Darius',
  ...o,
})

function setup(opts: { profile?: Profile | null; state?: RefreshState } = {}) {
  const enqueued: string[] = []
  const calls: unknown[] = []
  const searches: string[] = []
  const app = createApp({
    accounts: fakeAccounts().store,
    auth: testAuth(),
    tiers: {
      get: async (q) => {
        calls.push(q)
        const has = q.region === 'GLOBAL'
        return {
          rows: has && (q.role === 'ALL' || q.role === 'TOP') ? [tierRow] : [],
          patch: '16.24',
          patches: ['16.24', '16.23'],
          games: 300,
          sources: [{ source: 'opgg', games: 300 }],
          fetchedAt: has ? '2026-12-09T12:00:00.000Z' : null,
          nextRunAt: '2026-12-10T12:00:00.000Z',
        }
      },
      matchups: async (key, role) => ({ patch: '16.24', rows: key === 266 && role === 'TOP' ? [matchupRow] : [] }),
      vs: async (a, b, role) => ({
        patch: '16.24',
        roles: ['TOP'],
        role: role ?? 'TOP',
        matchup: a === 266 && b === 122 && (role ?? 'TOP') === 'TOP' ? matchupRow : null,
      }),
      youRows: async (platform, id) =>
        platform === 'EUW1' && id.gameName === 'Myself'
          ? [myGame({}), myGame({ matchId: 'EUW1_2', win: false }), myGame({ matchId: 'EUW1_3', opponentId: 'Garen' })]
          : null,
    },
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
      slots: [{ slot: 1, item: 6692, games: 6, wins: 4, minute: 12.5 }],
    }),
    runeStats: async () => [{ id: 5008, shard: 'flex', games: 9, wins: 5 }],
    itemChampions: async (item, slot) => [{ championKey: 266, role: 'TOP', games: item, wins: slot ?? 0 }],
    runeChampions: async (id, shard) => [{ championKey: 266, role: 'TOP', games: id, wins: shard ? 1 : 0 }],
    getProfile: async (platform, id) =>
      platform === 'EUW1' && id.gameName === 'Some One' && id.tagLine === 'EUW' ? (opts.profile ?? null) : null,
    searchProfiles: async (platform, prefix, limit) => {
      searches.push(`${platform} ${prefix} ${limit}`)
      return platform === 'EUW1' && 'some one#euw'.startsWith(prefix.toLowerCase())
        ? [
            {
              platform,
              gameName: 'Some One',
              tagLine: 'EUW',
              profileIconId: 12,
              summonerLevel: 200,
              rank: { tier: 'EMERALD', division: 'II', lp: 58, wins: 54, losses: 46 },
              refreshedAt: minutesAgo(5),
            },
          ]
        : []
    },
    getMatchDetail: async (_p, id, matchId) => {
      const m = opts.profile?.matches.find((x) => x.id === matchId)
      return m ? mockMatchDetail(m, id) : null
    },
    profiles: {
      status: async () => opts.state ?? 'idle',
      enqueue: async (platform, id, renew) => void enqueued.push(`${platform} ${id.gameName}#${id.tagLine} ${renew}`),
    },
    live: {
      check: async (platform, id, full) => {
        calls.push(`live ${platform} ${id.gameName}#${id.tagLine} ${full}`)
        return { state: 'queued', live: null }
      },
    },
    now: () => NOW,
  })
  return { app, enqueued, calls, searches }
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
    slots: [{ slot: 1, item: 6692, games: 6, wins: 4, minute: 12.5 }],
  })
  expect(await (await app.request('/stats/runes')).json()).toEqual({
    runes: [{ id: 5008, shard: 'flex', games: 9, wins: 5 }],
  })
})

test('GET /stats/items/:item/champions and /stats/runes/:id/champions pass params through and 400 on bad ones', async () => {
  expect(await (await app.request('/stats/items/6692/champions?slot=2')).json()).toEqual({
    champions: [{ championKey: 266, role: 'TOP', games: 6692, wins: 2 }],
  })
  expect(await (await app.request('/stats/items/6692/champions')).json()).toMatchObject({ champions: [{ wins: 0 }] })
  expect(await (await app.request('/stats/runes/5008/champions?shard=flex')).json()).toMatchObject({
    champions: [{ games: 5008, wins: 1 }],
  })
  for (const url of [
    '/stats/items/abc/champions',
    '/stats/items/6692/champions?slot=6',
    '/stats/items/6692/champions?slot=x',
    '/stats/runes/0/champions',
    '/stats/runes/5008/champions?shard=top',
  ])
    expect((await app.request(url)).status).toBe(400)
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

test('GET match detail (SR and non-SR ARAM)', async () => {
  const profile = mockProfile()
  const { app } = setup({ profile })
  const ok = await app.request(`/profiles/euw/Some%20One-EUW/matches/${profile.matches[0]?.id}`)
  expect(ok.status).toBe(200)
  expect(matchDetailSchema.parse(await ok.json()).participants).toHaveLength(10)
  const aram = profile.matches.find((m) => m.queue === 'ARAM')
  expect(aram).toBeDefined()
  const aramRes = await app.request(`/profiles/euw/Some%20One-EUW/matches/${aram?.id}`)
  expect(aramRes.status).toBe(200)
  const aramDetail = matchDetailSchema.parse(await aramRes.json())
  expect(aramDetail.participants.every((p) => p.role === null)).toBe(true)
  expect((await app.request('/profiles/euw/Some%20One-EUW/matches/EUW1_1')).status).toBe(404)
})

test('GET /tiers: defaults to All ranks Global All, newest patch', async () => {
  const { app, calls } = setup()
  const body = tiersResponseSchema.parse(await (await app.request('/tiers')).json())
  expect(calls[0]).toEqual({ role: 'ALL', bracket: 'ALL', region: 'GLOBAL' })
  expect(body.rows).toEqual([tierRow])
  expect(body.meta).toMatchObject({ patch: '16.24', notFetched: false, games: 300 })
  expect(body.you).toBeNull()
})

test('GET /tiers: an unfetched bracket says so, with the next run', async () => {
  const body = tiersResponseSchema.parse(await (await app.request('/tiers?region=KR&bracket=MASTER_PLUS')).json())
  expect(body.meta).toMatchObject({ notFetched: true, region: 'KR', nextRunAt: '2026-12-10T12:00:00.000Z' })
})

test('GET /tiers: me adds own ranked record per champion × role; unknown me → null', async () => {
  const body = tiersResponseSchema.parse(await (await app.request('/tiers?role=TOP&me=euw/Myself-EUW')).json())
  expect(body.you).toEqual([{ championId: 'Aatrox', role: 'TOP', games: 3, wins: 2 }])
  const unknown = tiersResponseSchema.parse(await (await app.request('/tiers?me=euw/Nobody-EUW')).json())
  expect(unknown.you).toBeNull()
})

test('GET /tiers 400s on bad filters', async () => {
  for (const q of ['role=CARRY', 'bracket=IRON', 'region=MARS', 'patch=latest', 'me=mars/Me-EUW', 'me=nonsense']) {
    expect((await app.request(`/tiers?${q}`)).status, q).toBe(400)
  }
})

test('GET /matchups/:key: rows for the role + own record per opponent', async () => {
  const body = matchupsResponseSchema.parse(
    await (await app.request('/matchups/266?role=TOP&me=euw/Myself-EUW')).json(),
  )
  expect(body.rows).toEqual([matchupRow])
  expect(body.you).toEqual([
    { opponentId: 'Darius', games: 2, wins: 1 },
    { opponentId: 'Garen', games: 1, wins: 1 },
  ])
  expect((await app.request('/matchups/266')).status).toBe(400) // role is required
  expect((await app.request('/matchups/aatrox?role=TOP')).status).toBe(400)
})

test('GET /matchups/:a/:b: the pair, its roles and own games vs them', async () => {
  const body = vsResponseSchema.parse(await (await app.request('/matchups/266/122?me=euw/Myself-EUW')).json())
  expect(body).toMatchObject({ role: 'TOP', roles: ['TOP'], matchup: matchupRow })
  expect(body.you).toMatchObject({ games: 2, wins: 1 })
  expect(body.you?.matches.map((m) => m.result)).toEqual(['WIN', 'LOSS'])
  const none = vsResponseSchema.parse(await (await app.request('/matchups/266/1')).json())
  expect(none).toMatchObject({ matchup: null, you: null })
  expect((await app.request('/matchups/266/122?role=MID')).status).toBe(400)
})

test('GET /search/profiles: prefix suggestions on one platform, trimmed q, top 5', async () => {
  const { app, searches } = setup()
  const res = await app.request('/search/profiles?platform=euw&q=%20Some%20')
  expect(res.status).toBe(200)
  expect(profileSuggestionSchema.array().parse(await res.json())).toHaveLength(1)
  expect(searches).toEqual(['EUW1 Some 5'])
  expect(await (await app.request('/search/profiles?platform=na&q=Some')).json()).toEqual([])
})

test('GET /search/profiles 400s on a bad platform or q, and passes wildcards through for the db to escape', async () => {
  const { app, searches } = setup()
  for (const q of [
    'platform=mars&q=Some',
    'q=Some',
    'platform=euw',
    'platform=euw&q=S',
    'platform=euw&q=%20a%20',
    `platform=euw&q=${'x'.repeat(31)}`,
  ]) {
    expect((await app.request(`/search/profiles?${q}`)).status, q).toBe(400)
  }
  expect(searches).toEqual([])
  expect((await app.request('/search/profiles?platform=euw&q=%25_%5C')).status).toBe(200)
  expect(searches).toEqual(['EUW1 %_\\ 5'])
})

test('CORS: desktop webview origins are allowed, preflight included; others get no allow-origin', async () => {
  for (const origin of ['http://tauri.localhost', 'http://localhost:1420']) {
    const res = await app.request('/health', { headers: { Origin: origin } })
    expect(res.headers.get('Access-Control-Allow-Origin'), origin).toBe(origin)
  }
  const pre = await app.request('/profiles/euw/Some%20One-EUW/refresh', {
    method: 'OPTIONS',
    headers: { Origin: 'http://tauri.localhost', 'Access-Control-Request-Method': 'POST' },
  })
  expect(pre.status).toBe(204)
  expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('http://tauri.localhost')
  expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('POST')
  const evil = await app.request('/health', { headers: { Origin: 'https://evil.example' } })
  expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull()
})

test('GET /live: delegates to the live checker (status by default, full with ?full=1); bad Riot ID → 400', async () => {
  const { app, calls } = setup()
  const res = await app.request('/live/euw/Some%20One-EUW')
  expect(liveResponseSchema.parse(await res.json())).toEqual({ state: 'queued', live: null })
  await app.request('/live/euw/Some%20One-EUW?full=1')
  expect(calls.filter((c) => String(c).startsWith('live'))).toEqual([
    'live EUW1 Some One#EUW false',
    'live EUW1 Some One#EUW true',
  ])
  expect((await app.request('/live/zz/x')).status).toBe(400)
})

test('GET /vantage/ping: 503 without a key, 401 on a wrong key, payload with the right one', async () => {
  expect((await app.request('/vantage/ping')).status).toBe(503)
  const keyed = createApp({
    accounts: fakeAccounts().store,
    auth: testAuth(),
    vantage: { key: 'k3y', commit: 'abcdef1234567890' },
    now: () => NOW,
  } as unknown as Parameters<typeof createApp>[0])
  expect((await keyed.request('/vantage/ping')).status).toBe(401)
  expect((await keyed.request('/vantage/ping', { headers: { Authorization: 'Bearer nope' } })).status).toBe(401)
  const res = await keyed.request('/vantage/ping', { headers: { Authorization: 'Bearer k3y' } })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({
    ok: true,
    name: 'towerdive',
    version: 'abcdef1',
    commit: 'abcdef1234567890',
  })
})
