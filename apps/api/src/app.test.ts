import type { YouRow } from '@towerdive/db'
import {
  type Account,
  adminCrawlerSchema,
  adminOverviewSchema,
  healthSchema,
  type LpReport,
  liveResponseSchema,
  type MatchupRow,
  type MergedBuild,
  matchDetailSchema,
  matchupsResponseSchema,
  mergedBuildSchema,
  mockMatchDetail,
  mockProfile,
  mySquadsSchema,
  type Profile,
  profileResponseSchema,
  profileSquadSchema,
  profileSuggestionSchema,
  type RefreshState,
  squadPageSchema,
  squadSchema,
  type TierRow,
  tiersResponseSchema,
  vsChampionsResponseSchema,
  vsResponseSchema,
} from '@towerdive/shared'
import { expect, test } from 'vitest'
import { type AppDeps, createApp, type ProfileRefresher } from './app.ts'
import { signSession } from './auth.ts'
import { fakeAccounts, fakeAdmin, fakeProfile, testAuth } from './fake-accounts.ts'
import { fakeSquads } from './fake-squads.ts'
import { memoryPresence } from './presence.ts'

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
  variants: [],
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
  const lpReports: LpReport[] = []
  const acc = fakeAccounts()
  const sq = fakeSquads(acc)
  const app = createApp({
    accounts: acc.store,
    presence: memoryPresence().store,
    squads: sq.store,
    admin: fakeAdmin(acc).deps,
    auth: testAuth(),
    tiers: {
      get: async (q) => {
        calls.push(q)
        const has = q.region === 'GLOBAL' || q.region === 'EUW'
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
      enemyRows: async (platform, id) =>
        platform === 'EUW1' && id.gameName === 'Myself'
          ? [
              { matchId: 'EUW1_1', role: 'MIDDLE', win: true, opponentId: 'Syndra', opponentRole: 'MIDDLE' },
              { matchId: 'EUW1_2', role: 'MIDDLE', win: false, opponentId: 'Syndra', opponentRole: 'BOTTOM' },
            ]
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
    insertLpReport: async (r) => void lpReports.push(r),
    profiles: {
      status: async () => opts.state ?? 'idle',
      enqueue: async (platform, id, renew, history = 'recent') =>
        void enqueued.push(`${platform} ${id.gameName}#${id.tagLine} ${renew} ${history}`),
    },
    live: {
      check: async (platform, id, full) => {
        calls.push(`live ${platform} ${id.gameName}#${id.tagLine} ${full}`)
        return { state: 'queued', live: null }
      },
    },
    now: () => NOW,
  })
  return { app, enqueued, calls, searches, lpReports }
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
  expect(profileResponseSchema.parse(await res.json())).toEqual({ profile: null, refresh: 'queued', owner: null })
  expect(enqueued).toEqual(['EUW1 Some One#EUW false deep'])
})

test('GET /profiles: fresh profile is served without a refresh; stale one queues one', async () => {
  const fresh = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(5) } })
  const body = profileResponseSchema.parse(await (await fresh.app.request('/profiles/euw/Some%20One-EUW')).json())
  expect(body.refresh).toBe('idle')
  expect(body.profile?.riotId.gameName).toBe('Nightlane')
  expect(fresh.enqueued).toEqual([])

  const stale = setup({ profile: { ...mockProfile(), refreshedAt: minutesAgo(30) } })
  await stale.app.request('/profiles/euw/Some%20One-EUW')
  expect(stale.enqueued).toEqual(['EUW1 Some One#EUW false recent'])
})

test('GET /profiles: a not_found job is reported and not re-queued', async () => {
  const { app, enqueued } = setup({ state: 'not_found' })
  expect(await (await app.request('/profiles/euw/Some%20One-EUW')).json()).toEqual({
    profile: null,
    refresh: 'not_found',
    owner: null,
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
  expect(old.enqueued).toEqual(['EUW1 Some One#EUW true deep'])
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

test('GET /tiers: defaults to All ranks EUW All, newest patch', async () => {
  const { app, calls } = setup()
  const body = tiersResponseSchema.parse(await (await app.request('/tiers')).json())
  expect(calls[0]).toEqual({ role: 'ALL', bracket: 'ALL', region: 'EUW' })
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

test('GET /profiles/:p/:id/vs-champions: own record per enemy champion, lane record in the role', async () => {
  const { app, enqueued } = setup()
  const body = vsChampionsResponseSchema.parse(
    await (await app.request('/profiles/euw/Myself-EUW/vs-champions?role=MIDDLE')).json(),
  )
  expect(body.rows).toEqual([{ opponentId: 'Syndra', games: 2, wins: 1, laneGames: 1, laneWins: 1 }])
  // Not stored: empty, never a refresh.
  const none = await app.request('/profiles/euw/Nobody-EUW/vs-champions?role=TOP')
  expect(vsChampionsResponseSchema.parse(await none.json()).rows).toEqual([])
  expect(enqueued).toEqual([])
  expect((await app.request('/profiles/euw/Myself-EUW/vs-champions')).status).toBe(400)
  expect((await app.request('/profiles/mars/Myself-EUW/vs-champions?role=TOP')).status).toBe(400)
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
  expect(liveResponseSchema.parse(await res.json())).toEqual({ state: 'queued', live: null, client: null })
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
    admin: fakeAdmin(fakeAccounts()).deps,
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

test('GET /homepage/stats: 503 without a key, 401 on a wrong key, stable { label, value } array', async () => {
  expect((await app.request('/homepage/stats')).status).toBe(503)
  const keyed = createApp({
    accounts: fakeAccounts().store,
    admin: fakeAdmin(fakeAccounts()).deps,
    auth: testAuth(),
    vantage: { commit: 'abcdef1234567890' },
    homepage: { key: 'k3y' },
    now: () => NOW,
  } as unknown as Parameters<typeof createApp>[0])
  expect((await keyed.request('/homepage/stats')).status).toBe(401)
  expect((await keyed.request('/homepage/stats', { headers: { 'x-api-key': 'nope' } })).status).toBe(401)
  const res = await keyed.request('/homepage/stats?apiKey=k3y')
  expect(res.status).toBe(200)
  const body = (await res.json()) as { label: string; value: unknown }[]
  expect(body.map((r) => r.label)).toEqual([
    'Users',
    'New users (7d)',
    'Profiles',
    'Matches',
    'Services',
    'Queued',
    'Failed jobs',
    'Version',
    'Commit',
  ])
  expect(body[8]?.value).toBe('abcdef1')
  expect((await keyed.request('/homepage/stats', { headers: { 'x-api-key': 'k3y' } })).status).toBe(200)
})

// ─── Admin ───

function adminSetup() {
  const acc = fakeAccounts()
  const admin = fakeAdmin(acc, ['user-1'])
  const enqueued: string[] = []
  const profiles: ProfileRefresher = {
    status: async () => 'idle',
    enqueue: async (p, id, renew, history) =>
      void enqueued.push(`${p} ${id.gameName}#${id.tagLine} ${renew} ${history}`),
  }
  const app = createApp({ accounts: acc.store, admin: admin.deps, auth: testAuth(), profiles } as unknown as AppDeps)
  /** Signs in as a fresh user (user-1 is the first = the admin) and returns request headers. */
  const user = async (name: string) => {
    const id = (await acc.store.upsertOAuthUser(
      {
        provider: 'discord',
        providerUserId: name,
        email: null,
        emailVerified: false,
        displayName: name,
        avatarUrl: null,
      },
      true,
    )) as string
    const { id: sid } = await acc.store.createSession(id, 'web')
    return {
      id,
      h: { Authorization: `Bearer ${await signSession(sid, testAuth().secret)}`, 'Content-Type': 'application/json' },
    }
  }
  return { app, acc, admin, user, enqueued }
}

test('/admin/*: 404 for a signed-in non-admin, 401 signed out, 200 for an admin; /me carries isAdmin', async () => {
  const { app, user } = adminSetup()
  const root = await user('root') // user-1
  const pleb = await user('pleb')
  for (const [m, path] of [
    ['GET', '/admin/overview'],
    ['GET', '/admin/system'],
    ['GET', '/admin/users'],
    ['GET', '/admin/users/user-1'],
    ['POST', '/admin/users/user-1/sign-out'],
    ['DELETE', '/admin/users/user-1'],
    ['DELETE', '/admin/users/user-1/links/p1'],
    ['GET', '/admin/settings'],
    ['PATCH', '/admin/settings'],
    ['GET', '/admin/releases'],
    ['GET', '/admin/audit'],
    ['POST', '/admin/queues/builds/run'],
    ['GET', '/admin/crawler'],
    ['POST', '/admin/crawler/EUW1/pause'],
    ['POST', '/admin/profiles/euw/Some%20One-EUW/full-refresh'],
  ] as const) {
    expect((await app.request(path, { method: m, headers: pleb.h })).status, `${m} ${path}`).toBe(404)
    expect((await app.request(path, { method: m })).status, `${m} ${path} signed out`).toBe(401)
  }
  expect((await app.request('/admin/overview', { headers: root.h })).status).toBe(200)
  expect(await (await app.request('/me', { headers: root.h })).json()).toMatchObject({ isAdmin: true, id: root.id })
  expect(((await (await app.request('/me', { headers: pleb.h })).json()) as { isAdmin: boolean }).isAdmin).toBe(false)
})

test('/admin/overview survives GitHub being down; /admin/releases 502s', async () => {
  const { app, admin, user } = adminSetup()
  const root = await user('root')
  admin.state.releasesFail = true
  const o = adminOverviewSchema.parse(await (await app.request('/admin/overview', { headers: root.h })).json())
  expect(o.versions).toMatchObject({ site: '0.4.0', desktop: null, releasedAt: null })
  expect(o.newestReleases).toEqual([])
  expect(o.services.map((x) => x.id)).toEqual(['api', 'riot', 'umami'])
  expect(o.health).toMatchObject({ ok: 1, total: 2, problems: ['Riot API key: Key not set'] })
  expect((await app.request('/admin/releases', { headers: root.h })).status).toBe(502)
})

test('user actions: admin targets are refused (403), others work and write an audit row each', async () => {
  const { app, acc, admin, user } = adminSetup()
  const root = await user('root')
  const pleb = await user('pleb')
  const send = (method: string, path: string) => app.request(path, { method, headers: root.h })
  await acc.store.linkRiotAccount(pleb.id, {
    puuid: 'p1',
    platform: 'EUW1',
    riotId: { gameName: 'Mine', tagLine: 'EUW' },
  })

  for (const [m, path] of [
    ['POST', `/admin/users/${root.id}/sign-out`],
    ['DELETE', `/admin/users/${root.id}/sessions/any`],
    ['DELETE', `/admin/users/${root.id}/links/p1`],
    ['DELETE', `/admin/users/${root.id}`],
  ] as const) {
    expect((await send(m, path)).status, path).toBe(403)
  }
  expect(admin.audit).toHaveLength(0)
  expect((await send('DELETE', '/admin/users/nobody')).status).toBe(404)

  const { id: extra } = await acc.store.createSession(pleb.id, 'web')
  expect((await send('DELETE', `/admin/users/${pleb.id}/sessions/nope`)).status).toBe(404)
  expect((await send('DELETE', `/admin/users/${pleb.id}/sessions/${extra}`)).status).toBe(204)
  expect(await (await send('POST', `/admin/users/${pleb.id}/sign-out`)).json()).toEqual({ count: 1 })
  expect((await send('DELETE', `/admin/users/${pleb.id}/links/p9`)).status).toBe(404)
  expect((await send('DELETE', `/admin/users/${pleb.id}/links/p1`)).status).toBe(204)
  expect((await send('DELETE', `/admin/users/${pleb.id}`)).status).toBe(204)
  expect(admin.audit.map((a) => [a.action, a.targetType, a.targetId, a.targetLabel, a.adminId])).toEqual([
    ['user.delete', 'user', pleb.id, 'pleb', root.id],
    ['user.unlink', 'user', pleb.id, 'pleb', root.id],
    ['user.sign_out', 'user', pleb.id, 'pleb', root.id],
    ['user.sign_out_session', 'user', pleb.id, 'pleb', root.id],
  ])
  expect(admin.audit[1]?.details).toEqual({ old: 'Mine#EUW' })
  expect(admin.audit[3]?.details).toEqual({ old: 'web' })
})

test('settings: bad patch → 400; each changed panel is audited old → new; Undo is flagged; unchanged panels are not', async () => {
  const { app, admin, user } = adminSetup()
  const root = await user('root')
  const patch = (body: unknown, q = '') =>
    app.request(`/admin/settings${q}`, { method: 'PATCH', headers: root.h, body: JSON.stringify(body) })
  for (const bad of [
    {},
    { signIns: 'nobody' },
    { banner: { on: true, text: 'x'.repeat(201), tone: 'info' } },
    { banner: { on: true, text: 'hi', tone: 'info', link: 'javascript:alert(1)' } },
    { nope: 1 },
  ]) {
    expect((await patch(bad)).status, JSON.stringify(bad)).toBe(400)
  }
  expect(admin.audit).toHaveLength(0)

  expect((await patch({ banner: { on: true, text: 'x', tone: 'info', linkLabel: 'y'.repeat(41) } })).status).toBe(400)
  const banner = {
    on: true,
    text: 'Back soon',
    tone: 'warn',
    link: 'https://example.com/s',
    linkLabel: ' Status page ',
  }
  expect((await patch({ banner, signIns: 'open' })).status).toBe(200)
  expect(admin.audit.map((a) => [a.action, a.targetId])).toEqual([['settings.banner', 'banner']])
  expect(admin.audit[0]?.details).toMatchObject({
    old: { on: false, text: '', tone: 'info' },
    new: { text: 'Back soon' },
  })

  await patch({ banner: { on: false, text: '', tone: 'info' } }, '?undo=1')
  expect(admin.audit[0]?.details).toMatchObject({ undo: true, new: { on: false } })

  const cfg = (await (await app.request('/site-config')).json()) as Record<string, unknown>
  expect(Object.keys(cfg).sort()).toEqual(['banner', 'maintenance', 'signIns']) // public: no source switches
  expect(cfg.banner).toEqual({ on: false, text: '', tone: 'info' }) // cache dropped by the PATCH
})

test('profile full refresh: queues a renewing full job and writes an audit row; bad Riot ID 400', async () => {
  const { app, admin, user, enqueued } = adminSetup()
  const root = await user('root')
  const post = (path: string) => app.request(path, { method: 'POST', headers: root.h })
  expect((await post('/admin/profiles/euw/nodash/full-refresh')).status).toBe(400)
  const res = await post('/admin/profiles/euw/Some%20One-EUW/full-refresh')
  expect(res.status).toBe(202)
  expect(enqueued).toEqual(['EUW1 Some One#EUW true full'])
  expect(admin.audit[0]).toMatchObject({
    action: 'profile.full_refresh',
    targetType: 'profile',
    targetId: 'EUW1/Some One#EUW',
    targetLabel: 'Some One#EUW',
  })
})

test('queues: run only for builds/tiers; retry/clear audited with counts', async () => {
  const { app, admin, user } = adminSetup()
  const root = await user('root')
  const post = (path: string) => app.request(path, { method: 'POST', headers: root.h })
  expect((await post('/admin/queues/live/run')).status).toBe(400)
  expect((await post('/admin/queues/nope/run')).status).toBe(404)
  expect((await post('/admin/queues/builds/explode')).status).toBe(404)
  expect(await (await post('/admin/queues/tiers/run')).json()).toEqual({ count: 1 })
  await post('/admin/queues/live/retry-failed')
  await post('/admin/queues/profiles/clear-failed')
  expect(admin.queueCalls).toEqual(['tiers run', 'live retry-failed', 'profiles clear-failed'])
  expect(admin.audit.map((a) => a.action)).toEqual(['queue.clear_failed', 'queue.retry_failed', 'queue.run'])
})

test('crawler: GET answers the contract; platform actions are audited (retry with its count), refusals are not', async () => {
  const { app, admin, user } = adminSetup()
  const root = await user('root')
  const post = (path: string) => app.request(path, { method: 'POST', headers: root.h })
  adminCrawlerSchema.parse(await (await app.request('/admin/crawler', { headers: root.h })).json())
  expect((await post('/admin/crawler/NOPE/pause')).status).toBe(404)
  expect((await post('/admin/crawler/EUW1/explode')).status).toBe(404)
  expect(admin.crawlerCalls).toEqual([])

  expect(await (await post('/admin/crawler/euw1/pause')).json()).toEqual({ count: 1 }) // the code is case-insensitive
  expect((await post('/admin/crawler/EUW1/sync')).status).toBe(409) // paused
  expect(await (await post('/admin/crawler/EUW1/resume')).json()).toEqual({ count: 1 })
  expect(await (await post('/admin/crawler/EUW1/sync')).json()).toEqual({ count: 1 })
  admin.state.busy = true
  expect((await post('/admin/crawler/KR/sync')).status).toBe(409) // already syncing
  admin.state.busy = false
  expect(await (await post('/admin/crawler/KR/retry-failed')).json()).toEqual({ count: 3 })

  expect(admin.crawlerCalls).toEqual(['EUW1 pause', 'EUW1 resume', 'EUW1 sync', 'KR retry-failed'])
  expect(admin.audit.map((a) => [a.action, a.targetType, a.targetId, a.details.count])).toEqual([
    ['crawler.retry_failed', 'platform', 'KR', 3],
    ['crawler.sync', 'platform', 'EUW1', undefined],
    ['crawler.resume', 'platform', 'EUW1', undefined],
    ['crawler.pause', 'platform', 'EUW1', undefined],
  ])
  const ov = adminOverviewSchema.parse(await (await app.request('/admin/overview', { headers: root.h })).json())
  expect(ov.crawler).toMatchObject({ platforms: 11, paused: 0 })
})

test('/admin/users and /admin/audit reject bad queries', async () => {
  const { app, user } = adminSetup()
  const root = await user('root')
  for (const q of [
    '/admin/users?sort=bogus',
    '/admin/users?dir=sideways',
    '/admin/users?sort=name;drop',
    '/admin/users?page=0',
    '/admin/audit?limit=1000',
  ]) {
    expect((await app.request(q, { headers: root.h })).status, q).toBe(400)
  }
})

test('Sentry is admin-only and handles missing configuration', async () => {
  const { app, user } = adminSetup()
  const root = await user('root')
  const pleb = await user('pleb')
  expect((await app.request('/admin/sentry', { headers: pleb.h })).status).toBe(404)
  expect((await app.request('/admin/sentry?status=bad', { headers: root.h })).status).toBe(400)
  expect(await (await app.request('/admin/sentry', { headers: root.h })).json()).toBeNull()
})

test('/admin/visitors hands the Umami share URL to admins only; run now → 409 while that job is queued, no audit row', async () => {
  const { app, admin, user } = adminSetup()
  const root = await user('root')
  const pleb = await user('pleb')
  expect(await (await app.request('/admin/visitors', { headers: root.h })).json()).toEqual({
    shareUrl: 'https://stats.example.test/share/abc',
  })
  expect((await app.request('/admin/visitors', { headers: pleb.h })).status).toBe(404)
  admin.state.busy = true
  const res = await app.request('/admin/queues/builds/run', { method: 'POST', headers: root.h })
  expect(res.status).toBe(409)
  expect(await res.json()).toEqual({ error: 'builds is already running or queued' })
  expect(admin.audit).toHaveLength(0)
})

test('customisation: per account save + bio filter; profile owner only with Look on, hidden alts never sent', async () => {
  const acc = fakeAccounts()
  const sq = fakeSquads(acc)
  const app = createApp({
    accounts: acc.store,
    squads: sq.store,
    admin: fakeAdmin(acc).deps,
    auth: testAuth(),
    // Scraped/API puuid differs from the League client's UUID on user_riot_links; owner still matches by platform+Riot ID.
    getProfile: async () => ({
      ...mockProfile(),
      puuid: 'opgg-enc-main',
      platform: 'EUW1',
      riotId: { gameName: 'Main', tagLine: 'EUW' },
    }),
    profiles: { status: async () => 'idle', enqueue: async () => {} },
  } as unknown as AppDeps)
  const uid = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  const s = await acc.store.createSession(uid, 'web')
  const h = {
    Authorization: `Bearer ${await signSession(s.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }
  for (const [puuid, gameName] of [
    ['p-main', 'Main'],
    ['p-alt', 'Alt'],
    ['p-hidden', 'Hidden'],
  ] as const)
    await acc.store.linkRiotAccount(uid, { puuid, platform: 'EUW1', riotId: { gameName, tagLine: 'EUW' } })
  const putTo = (puuid: string, b: unknown) =>
    app.request(`/me/links/${puuid}/customisation`, { method: 'PUT', headers: h, body: JSON.stringify(b) })
  const put = (b: unknown) => putTo('p-main', b)
  const lookOf = async (res: Response, puuid: string) =>
    ((await res.json()) as Account).linked.find((l) => l.puuid === puuid)?.customisation
  expect((await putTo('p-nope', { bio: 'hi' })).status).toBe(404)
  expect((await put({ bio: 'my site www.me.test' })).status).toBe(400)
  expect(await (await put({ bio: 'you retard' })).json()).toEqual({ error: 'bio_blocked' })
  expect(await (await put({ bio: 'see example.com' })).json()).toEqual({ error: 'bio_link' })
  expect((await put({ bio: 'x'.repeat(101) })).status).toBe(400)
  expect((await put({ favChampions: ['Thresh', 'Thresh'] })).status).toBe(400)
  expect((await put({ favChampions: ['A', 'B', 'C', 'D'] })).status).toBe(400)
  expect((await put({ textureStrength: 101 })).status).toBe(400)
  expect((await put({ textureStrength: -5 })).status).toBe(400)
  const ok = await put({ bio: '  Hook main.  ', theme: 'shadow-isles', splash: { championId: 'Thresh', skinNum: 13 } })
  expect(await lookOf(ok, 'p-main')).toMatchObject({ bio: 'Hook main.', theme: 'shadow-isles', textureStrength: 60 })
  const next = await put({ textureStrength: 25 })
  expect(await lookOf(next, 'p-main')).toMatchObject({ theme: 'shadow-isles', textureStrength: 25 })
  // The alt keeps its own (blank) look.
  expect(await lookOf(await putTo('p-alt', { theme: 'noxus' }), 'p-alt')).toMatchObject({ theme: 'noxus', bio: '' })
  const vis = (puuid: string, b: unknown) =>
    app.request(`/me/links/${puuid}/visibility`, { method: 'PATCH', headers: h, body: JSON.stringify(b) })
  expect((await vis('p-hidden', { listAsAlt: false })).status).toBe(200)
  expect((await vis('p-nope', { listAsAlt: false })).status).toBe(404)
  expect((await vis('p-alt', {})).status).toBe(400)

  const view = async () => profileResponseSchema.parse(await (await app.request('/profiles/euw/Main-EUW')).json())
  const r = await view()
  expect(r.owner).toMatchObject({ theme: 'shadow-isles', textureStrength: 25 })
  expect(r.owner?.alts.map((a) => a.riotId.gameName)).toEqual(['Alt'])
  const raw = JSON.stringify(r)
  expect(raw).not.toContain(uid)
  expect(raw).not.toContain('liam.plays')
  expect(raw).not.toContain('me@example.com')
  await vis('p-main', { showLook: false })
  expect((await view()).owner).toBeNull()
})

test('admin clear bio: audit-logged; nothing to clear → 404', async () => {
  const acc = fakeAccounts()
  const admin = fakeAdmin(acc, ['user-1'])
  const app = createApp({ accounts: acc.store, admin: admin.deps, auth: testAuth() } as unknown as AppDeps)
  const adminId = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  const target =
    (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile, providerUserId: 'x2' }, true)) ?? ''
  const s = await acc.store.createSession(adminId, 'web')
  const h = { Authorization: `Bearer ${await signSession(s.id, testAuth().secret)}` }
  const clear = () => app.request(`/admin/users/${target}/clear-bio`, { method: 'POST', headers: h })
  expect((await clear()).status).toBe(404)
  await acc.store.linkRiotAccount(target, { puuid: 'p-t', platform: 'EUW1', riotId: { gameName: 'T', tagLine: 'EUW' } })
  await acc.store.saveCustomisation(target, 'p-t', { bio: 'rude words' })
  expect((await clear()).status).toBe(204)
  expect(acc.links.get(target)?.[0]?.customisation.bio).toBe('')
  expect(admin.audit[0]).toMatchObject({ action: 'user.clear_bio', targetId: target, details: { old: 'rude words' } })
})

test('squads: create/cap/size/bio-filter/unique, owner-only edit/delete, leave by linked puuid, profile panel', async () => {
  const acc = fakeAccounts()
  const sq = fakeSquads(acc)
  const admin = fakeAdmin(acc, ['user-1'])
  const app = createApp({
    accounts: acc.store,
    squads: sq.store,
    admin: admin.deps,
    auth: testAuth(),
    profiles: { status: async () => 'idle', enqueue: async () => {} },
    now: () => NOW,
  } as unknown as AppDeps)

  const ownerId = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  const otherId =
    (await acc.store.upsertOAuthUser(
      { provider: 'discord', ...fakeProfile, providerUserId: 'd-2', displayName: 'other' },
      true,
    )) ?? ''
  await acc.store.linkRiotAccount(otherId, {
    puuid: 'puuid-bob',
    platform: 'EUW1',
    riotId: { gameName: 'Bob', tagLine: 'EUW' },
  })
  const ownerSess = await acc.store.createSession(ownerId, 'web')
  const otherSess = await acc.store.createSession(otherId, 'web')
  const hOwner = {
    Authorization: `Bearer ${await signSession(ownerSess.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }
  const hOther = {
    Authorization: `Bearer ${await signSession(otherSess.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }

  const twoMembers = [
    { gameName: 'Alice', tagLine: 'EUW', role: 'TOP' },
    { gameName: 'Bob', tagLine: 'EUW', role: 'JUNGLE' },
  ]
  const create = (body: unknown, headers = hOwner) =>
    app.request('/me/squads', { method: 'POST', headers, body: JSON.stringify(body) })

  // Size validation: <2 or >10 → 400
  expect((await create({ name: 'Solo', platform: 'EUW1', members: [twoMembers[0]] })).status).toBe(400)
  const eleven = Array.from({ length: 11 }, (_, i) => ({ gameName: `Player${i}`, tagLine: 'EUW' }))
  expect((await create({ name: 'Eleven', platform: 'EUW1', members: eleven })).status).toBe(400)

  // Bio filter on name and tagline
  expect(await (await create({ name: 'see example.com', platform: 'EUW1', members: twoMembers })).json()).toEqual({
    error: 'bio_link',
    field: 'name',
  })
  expect(
    await (await create({ name: 'Good Name', tagline: 'you retard', platform: 'EUW1', members: twoMembers })).json(),
  ).toEqual({ error: 'bio_blocked', field: 'tagline' })

  // Create valid squad
  const r1 = await create({ name: 'Night Owls', tagline: 'Late night flex', platform: 'EUW1', members: twoMembers })
  expect(r1.status).toBe(201)
  const squad1 = (await r1.json()) as { id: string; slug: string }
  expect(squad1.slug).toBe('night-owls')

  // Duplicate slug → 409 taken
  expect((await create({ name: 'night owls!', platform: 'EUW1', members: twoMembers })).status).toBe(409)

  // Cap at 5 owned squads
  for (let i = 2; i <= 5; i++) {
    expect((await create({ name: `Squad ${i}`, platform: 'EUW1', members: twoMembers })).status).toBe(201)
  }
  const r6 = await create({ name: 'Squad 6', platform: 'EUW1', members: twoMembers })
  expect(r6.status).toBe(409)
  expect(await r6.json()).toEqual({ error: 'full' })

  // Owner-only edit & delete
  expect(
    (
      await app.request(`/me/squads/${squad1.id}`, {
        method: 'PATCH',
        headers: hOther,
        body: JSON.stringify({ name: 'Hijack' }),
      })
    ).status,
  ).toBe(403)
  expect((await app.request(`/me/squads/${squad1.id}`, { method: 'DELETE', headers: hOther })).status).toBe(403)

  // My squads: owner sees 5 owned, other sees memberOf
  const myOwner = mySquadsSchema.parse(await (await app.request('/me/squads', { headers: hOwner })).json())
  expect(myOwner.owned).toHaveLength(5)
  const myOther = mySquadsSchema.parse(await (await app.request('/me/squads', { headers: hOther })).json())
  expect(myOther.memberOf.length).toBeGreaterThanOrEqual(1)

  // Profile squads panel
  const profSquads = (await (await app.request('/profiles/euw/Bob-EUW/squads')).json()) as { slug: string }[]
  expect(profSquads.some((s) => s.slug === 'night-owls')).toBe(true)

  // Viewer roles on GET /squads/:slug
  const asOwner = squadPageSchema.parse(await (await app.request('/squads/night-owls', { headers: hOwner })).json())
  expect(asOwner.viewerRole).toBe('owner')
  const asMember = squadPageSchema.parse(await (await app.request('/squads/night-owls', { headers: hOther })).json())
  expect(asMember.viewerRole).toBe('member')
  const asVisitor = squadPageSchema.parse(await (await app.request('/squads/night-owls')).json())
  expect(asVisitor.viewerRole).toBe('visitor')

  // Leave by linked puuid
  expect((await app.request(`/me/squads/${squad1.id}/membership`, { method: 'DELETE', headers: hOther })).status).toBe(
    204,
  )
  const afterLeave = squadPageSchema.parse(await (await app.request('/squads/night-owls', { headers: hOther })).json())
  expect(afterLeave.viewerRole).toBe('visitor')

  // Owner deletes squad
  expect((await app.request(`/me/squads/${squad1.id}`, { method: 'DELETE', headers: hOwner })).status).toBe(204)
  expect((await app.request('/squads/night-owls')).status).toBe(404)
})

test('squads: refresh fan-out respects 15m stale on GET and 2m cooldown on POST', async () => {
  const acc = fakeAccounts()
  const enqueued: { riotId: string; renew: boolean }[] = []
  const sq = fakeSquads(acc, {
    memberRefreshedAt: {
      'fresh#euw': minutesAgo(1), // within 2 min cooldown & not stale
      'warm#euw': minutesAgo(5), // past 2 min cooldown, not stale (<15 min)
      'stale#euw': minutesAgo(30), // stale (>15 min)
    },
  })
  const app = createApp({
    accounts: acc.store,
    squads: sq.store,
    admin: fakeAdmin(acc).deps,
    auth: testAuth(),
    profiles: {
      status: async () => 'idle',
      enqueue: async (_p: string, r: { gameName: string; tagLine: string }, renew: boolean) => {
        enqueued.push({ riotId: `${r.gameName}#${r.tagLine}`, renew })
      },
    },
    now: () => NOW,
  } as unknown as AppDeps)

  const uid = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  await sq.store.create(uid, {
    name: 'Refresh Test',
    tagline: '',
    iconId: null,
    platform: 'EUW1',
    members: [
      { gameName: 'Fresh', tagLine: 'EUW', role: null },
      { gameName: 'Warm', tagLine: 'EUW', role: null },
      { gameName: 'Stale', tagLine: 'EUW', role: null },
    ],
  })

  // GET queues only stale (>15 min)
  const getRes = await app.request('/squads/refresh-test')
  expect(getRes.status).toBe(200)
  expect(enqueued).toEqual([{ riotId: 'Stale#EUW', renew: false }])

  // POST /refresh queues warm + stale, skips fresh (<2 min cooldown) silently
  enqueued.length = 0
  const postRes = await app.request('/squads/refresh-test/refresh', { method: 'POST' })
  expect(postRes.status).toBe(202)
  expect(await postRes.json()).toEqual({ refreshing: true, queued: 2, skipped: 1 })
  expect(enqueued.map((e) => e.riotId).sort()).toEqual(['Stale#EUW', 'Warm#EUW'])
})

test('admin squads: rename, transfer, add/remove member, delete all write audit rows', async () => {
  const acc = fakeAccounts()
  const sq = fakeSquads(acc)
  const admin = fakeAdmin(acc, ['user-1'])
  const app = createApp({
    accounts: acc.store,
    squads: sq.store,
    admin: admin.deps,
    auth: testAuth(),
    profiles: { status: async () => 'idle', enqueue: async () => {} },
    now: () => NOW,
  } as unknown as AppDeps)

  const adminId = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  const user2 =
    (await acc.store.upsertOAuthUser(
      { provider: 'discord', ...fakeProfile, providerUserId: 'd-2', displayName: 'NewOwner' },
      true,
    )) ?? ''
  const s = await acc.store.createSession(adminId, 'web')
  const h = {
    Authorization: `Bearer ${await signSession(s.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }

  const created = await sq.store.create(adminId, {
    name: 'Old Squad',
    tagline: '',
    iconId: null,
    platform: 'EUW1',
    members: [
      { gameName: 'Alice', tagLine: 'EUW', role: null },
      { gameName: 'Bob', tagLine: 'EUW', role: null },
    ],
  })
  if (typeof created === 'string') throw new Error(created)
  const id = created.squad.id

  // List & detail
  expect(((await (await app.request('/admin/squads?q=old', { headers: h })).json()) as { total: number }).total).toBe(1)
  expect((await app.request(`/admin/squads/${id}`, { headers: h })).status).toBe(200)

  // Rename + Transfer
  expect(
    (
      await app.request(`/admin/squads/${id}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ name: 'New Squad', ownerId: user2 }),
      })
    ).status,
  ).toBe(200)
  expect(admin.audit.map((a) => a.action)).toContain('squad.rename')
  expect(admin.audit.map((a) => a.action)).toContain('squad.transfer')

  // Add member
  expect(
    (
      await app.request(`/admin/squads/${id}/members`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ gameName: 'Cara', tagLine: 'EUW' }),
      })
    ).status,
  ).toBe(201)
  expect(admin.audit[0]).toMatchObject({ action: 'squad.add_member', targetType: 'squad', targetId: id })

  // Remove member
  expect(
    (
      await app.request(`/admin/squads/${id}/members/${encodeURIComponent('cara#euw')}`, {
        method: 'DELETE',
        headers: h,
      })
    ).status,
  ).toBe(200)
  expect(admin.audit[0]).toMatchObject({ action: 'squad.remove_member', targetType: 'squad', targetId: id })

  // Cannot remove below 2 members → 409 too_few
  expect(
    (
      await app.request(`/admin/squads/${id}/members/${encodeURIComponent('bob#euw')}`, {
        method: 'DELETE',
        headers: h,
      })
    ).status,
  ).toBe(409)

  // Delete squad
  expect((await app.request(`/admin/squads/${id}`, { method: 'DELETE', headers: h })).status).toBe(204)
  expect(admin.audit[0]).toMatchObject({ action: 'squad.delete', targetType: 'squad', targetId: id })
})

test('squads look: create/patch all look fields, 5 icon types, bio-filter on tag, validation, owner-only 403, summary & profile hydration', async () => {
  const acc = fakeAccounts()
  const sq = fakeSquads(acc)
  const app = createApp({
    accounts: acc.store,
    squads: sq.store,
    admin: fakeAdmin(acc).deps,
    auth: testAuth(),
    profiles: { status: async () => 'idle', enqueue: async () => {} },
    now: () => NOW,
  } as unknown as AppDeps)

  const ownerId = (await acc.store.upsertOAuthUser({ provider: 'discord', ...fakeProfile }, true)) ?? ''
  const otherId =
    (await acc.store.upsertOAuthUser(
      { provider: 'discord', ...fakeProfile, providerUserId: 'd-2', displayName: 'other' },
      true,
    )) ?? ''
  await acc.store.linkRiotAccount(ownerId, {
    puuid: 'puuid-owner',
    platform: 'EUW1',
    riotId: { gameName: 'Alice', tagLine: 'EUW' },
    profileIconId: 42,
  })
  const ownerSess = await acc.store.createSession(ownerId, 'web')
  const otherSess = await acc.store.createSession(otherId, 'web')
  const hOwner = {
    Authorization: `Bearer ${await signSession(ownerSess.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }
  const hOther = {
    Authorization: `Bearer ${await signSession(otherSess.id, testAuth().secret)}`,
    'Content-Type': 'application/json',
  }
  const twoMembers = [
    { gameName: 'Alice', tagLine: 'EUW', role: 'TOP' },
    { gameName: 'Bob', tagLine: 'EUW', role: 'JUNGLE' },
  ]

  // Bio filter on tag (create)
  const badTagRes = await app.request('/me/squads', {
    method: 'POST',
    headers: hOwner,
    body: JSON.stringify({ name: 'Clean Squad', tag: 'nazi', platform: 'EUW1', members: twoMembers }),
  })
  expect(badTagRes.status).toBe(400)
  expect(await badTagRes.json()).toEqual({ error: 'bio_blocked', field: 'tag' })

  // Invalid theme / splash pairing / >3 signature champs on create → 400
  expect(
    (
      await app.request('/me/squads', {
        method: 'POST',
        headers: hOwner,
        body: JSON.stringify({ name: 'Bad Theme', theme: 'bogus', platform: 'EUW1', members: twoMembers }),
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await app.request('/me/squads', {
        method: 'POST',
        headers: hOwner,
        body: JSON.stringify({ name: 'Bad Splash', splashChampion: 'Ahri', platform: 'EUW1', members: twoMembers }),
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await app.request('/me/squads', {
        method: 'POST',
        headers: hOwner,
        body: JSON.stringify({
          name: 'Too Many',
          signatureChampions: ['Ahri', 'Lux', 'Jinx', 'Thresh'],
          platform: 'EUW1',
          members: twoMembers,
        }),
      })
    ).status,
  ).toBe(400)

  // Create squad with no explicit icon → effectiveIcon falls back to owner's primary linked icon (42)
  const createdRes = await app.request('/me/squads', {
    method: 'POST',
    headers: hOwner,
    body: JSON.stringify({
      name: 'Ionia Five',
      tag: 'ion',
      theme: 'ionia',
      splashChampion: 'Ahri',
      splashSkin: 7,
      signatureChampions: ['Ahri', 'Yasuo', 'LeeSin'],
      defaultQueue: 'RANKED_FLEX',
      defaultSeason: 'this',
      platform: 'EUW1',
      members: twoMembers,
    }),
  })
  expect(createdRes.status).toBe(201)
  const created = squadSchema.parse(await createdRes.json())
  expect(created).toMatchObject({
    tag: 'ION',
    icon: null,
    iconId: null,
    effectiveIcon: { type: 'profile', value: '42' },
    effectiveIconId: 42,
    theme: 'ionia',
    splashChampion: 'Ahri',
    splashSkin: 7,
    signatureChampions: ['Ahri', 'Yasuo', 'LeeSin'],
    defaultQueue: 'RANKED_FLEX',
    defaultSeason: 'this',
  })

  // Non-owner cannot patch look fields → 403
  expect(
    (
      await app.request(`/me/squads/${created.id}`, {
        method: 'PATCH',
        headers: hOther,
        body: JSON.stringify({ theme: 'noxus' }),
      })
    ).status,
  ).toBe(403)

  // Bio filter on tag (patch)
  const badPatchTag = await app.request(`/me/squads/${created.id}`, {
    method: 'PATCH',
    headers: hOwner,
    body: JSON.stringify({ tag: 'kys' }),
  })
  expect(badPatchTag.status).toBe(400)
  expect(await badPatchTag.json()).toEqual({ error: 'bio_blocked', field: 'tag' })

  // Invalid patch payloads → 400
  for (const bad of [
    { theme: 'nope' },
    { splashChampion: 'Ahri' },
    { splashChampion: 'Ahri', splashSkin: null },
    { signatureChampions: ['Ahri', 'Lux', 'Jinx', 'Thresh'] },
  ]) {
    expect(
      (
        await app.request(`/me/squads/${created.id}`, {
          method: 'PATCH',
          headers: hOwner,
          body: JSON.stringify(bad),
        })
      ).status,
    ).toBe(400)
  }

  // Patch across all 5 icon types and verify iconId / effectiveIconId sync
  const iconCases = [
    { icon: { type: 'profile', value: '588' }, expectedId: 588 },
    { icon: { type: 'champion', value: 'Ahri' }, expectedId: null },
    { icon: { type: 'item', value: '3089' }, expectedId: null },
    { icon: { type: 'rune', value: 'perk-images/Styles/Domination/Electrocute/Electrocute.png' }, expectedId: null },
    { icon: { type: 'spell', value: 'SummonerFlash' }, expectedId: null },
  ] as const

  for (const { icon, expectedId } of iconCases) {
    const res = await app.request(`/me/squads/${created.id}`, {
      method: 'PATCH',
      headers: hOwner,
      body: JSON.stringify({ icon }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      icon,
      effectiveIcon: icon,
      iconId: expectedId,
      effectiveIconId: expectedId,
    })
  }

  // Hydrated look fields appear on GET /me/squads (SquadSummary) & GET /profiles/.../squads (ProfileSquad)
  const my = mySquadsSchema.parse(await (await app.request('/me/squads', { headers: hOwner })).json())
  expect(my.owned[0]).toMatchObject({
    tag: 'ION',
    icon: { type: 'spell', value: 'SummonerFlash' },
    effectiveIcon: { type: 'spell', value: 'SummonerFlash' },
    iconId: null,
    effectiveIconId: null,
    theme: 'ionia',
    splashChampion: 'Ahri',
    splashSkin: 7,
    signatureChampions: ['Ahri', 'Yasuo', 'LeeSin'],
    defaultQueue: 'RANKED_FLEX',
    defaultSeason: 'this',
  })

  const profSquads = profileSquadSchema.array().parse(await (await app.request('/profiles/euw/Bob-EUW/squads')).json())
  expect(profSquads[0]).toMatchObject({
    slug: 'ionia-five',
    tag: 'ION',
    icon: { type: 'spell', value: 'SummonerFlash' },
    effectiveIcon: { type: 'spell', value: 'SummonerFlash' },
    effectiveIconId: null,
    theme: 'ionia',
    splashChampion: 'Ahri',
    splashSkin: 7,
    signatureChampions: ['Ahri', 'Yasuo', 'LeeSin'],
    defaultQueue: 'RANKED_FLEX',
    defaultSeason: 'this',
  })

  // Default lineup size round-trips on the squad
  const minRes = await app.request(`/me/squads/${created.id}`, {
    method: 'PATCH',
    headers: hOwner,
    body: JSON.stringify({ defaultMin: 3 }),
  })
  expect(minRes.status).toBe(200)
  expect(await minRes.json()).toMatchObject({ defaultMin: 3 })

  // Clearing icon resets to owner's primary icon fallback
  const clearedRes = await app.request(`/me/squads/${created.id}`, {
    method: 'PATCH',
    headers: hOwner,
    body: JSON.stringify({
      icon: null,
      splashChampion: null,
      splashSkin: null,
      theme: null,
      defaultQueue: null,
      defaultSeason: null,
    }),
  })
  expect(clearedRes.status).toBe(200)
  expect(await clearedRes.json()).toMatchObject({
    icon: null,
    iconId: null,
    effectiveIcon: { type: 'profile', value: '42' },
    effectiveIconId: 42,
    theme: null,
    splashChampion: null,
    splashSkin: null,
    defaultQueue: null,
    defaultSeason: null,
  })
})

test('POST /lp-reports: stores a valid report, refuses bad, stale and flooding ones', async () => {
  const { app, lpReports } = setup()
  const report = {
    platform: 'EUW1',
    gameName: 'Some One',
    tagLine: 'EUW',
    gameId: 7123,
    queue: 'RANKED_SOLO_5x5',
    lpDelta: 21,
    tier: 'GOLD',
    division: 'II',
    lp: 47,
    endedAt: NOW.getTime() - 10 * 60_000,
  }
  const post = (b: unknown, ip = '1.1.1.1') =>
    app.request('/lp-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(b),
    })
  expect((await post(report)).status).toBe(202)
  expect(lpReports).toEqual([report])
  expect((await post({ ...report, queue: 'ARAM' })).status).toBe(400)
  expect((await post({ ...report, endedAt: NOW.getTime() - 25 * 3600_000 })).status).toBe(400)
  expect(lpReports).toHaveLength(1)
  // Per-player cap holds across IPs.
  for (let i = 1; i < 30; i++) expect((await post(report, `2.2.2.${i}`)).status).toBe(202)
  expect((await post(report, '3.3.3.3')).status).toBe(429)
})
