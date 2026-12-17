import { accountSchema } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { type AppDeps, createApp } from './app.ts'
import { safeReturn, signSession, verifySession, withFlag } from './auth.ts'
import { fakeAccounts, fakeAdmin, testAuth } from './fake-accounts.ts'
import { memoryPresence } from './presence.ts'

function setup(adminIds: string[] = []) {
  const accounts = fakeAccounts()
  const admin = fakeAdmin(accounts, adminIds)
  const auth = testAuth()
  const presence = memoryPresence()
  const app = createApp({
    accounts: accounts.store,
    admin: admin.deps,
    auth,
    presence: presence.store,
    live: { check: async () => ({ state: 'ready', live: { inGame: false, checkedAt: '2026-12-15T10:00:00.000Z' } }) },
  } as unknown as AppDeps)
  return { app, accounts, auth, admin, presence }
}

/** Runs start → callback; returns the callback response. */
async function signIn(app: ReturnType<typeof setup>['app'], query = 'client=web&return=/tier-list', code = 'good') {
  const start = await app.request(`/auth/discord/start?${query}`)
  expect(start.status).toBe(302)
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  return app.request(`/auth/discord/callback?code=${code}&state=${state}`, { headers: { Cookie: cookie } })
}
const tokenFrom = (res: Response) => /td_session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? ''

test('web sign-in: state checked, httpOnly cookie on COOKIE_DOMAIN, back to the page with ?signedIn=<provider>', async () => {
  const { app } = setup()
  const res = await signIn(app)
  expect(res.status).toBe(302)
  expect(res.headers.get('location')).toBe('https://web.test/tier-list?signedIn=discord')
  const set = res.headers.get('set-cookie') ?? ''
  expect(set).toMatch(/td_session=/)
  expect(set).toMatch(/HttpOnly/)
  expect(set).toMatch(/Secure/)
  expect(set).toMatch(/SameSite=Lax/)
  expect(set).toMatch(/Domain=\.web\.test/)
  const me = await app.request('/me', { headers: { Authorization: `Bearer ${tokenFrom(res)}` } })
  expect(me.status).toBe(200)
  expect(accountSchema.parse(await me.json()).displayName).toBe('liam.plays')
})

test('callback errors go back with ?authError=1; wrong state, bad code and unknown provider never sign in', async () => {
  const { app } = setup()
  const bad = await signIn(app, 'client=web&return=/x', 'nope')
  expect(bad.headers.get('location')).toBe('https://web.test/x?authError=1')
  const start = await app.request('/auth/discord/start?return=/x')
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const forged = await app.request('/auth/discord/callback?code=good&state=forged', { headers: { Cookie: cookie } })
  expect(forged.headers.get('location')).toBe('https://web.test/x?authError=1')
  expect(forged.headers.get('set-cookie') ?? '').not.toMatch(/td_session=[^;]/)
  expect((await app.request('/auth/google/start')).status).toBe(404) // not configured
  expect((await app.request('/auth/github/start')).status).toBe(404)
})

test('/auth/providers lists only configured providers', async () => {
  const res = await setup().app.request('/auth/providers')
  expect(await res.json()).toEqual({ providers: ['discord'] })
})

test('return path: only same-site paths survive', () => {
  expect(safeReturn('/profile/euw/A-B?x=1')).toBe('/profile/euw/A-B?x=1')
  expect(safeReturn('//evil.test')).toBe('/')
  expect(safeReturn('/\\evil.test')).toBe('/')
  expect(safeReturn('https://evil.test')).toBe('/')
  expect(safeReturn(undefined)).toBe('/')
  expect(withFlag('https://web.test', '/a?signedIn=1&b=2', 'authError')).toBe('https://web.test/a?b=2&authError=1')
})

test('desktop: one-time code via towerdive:// deep link, single use', async () => {
  const { app } = setup()
  const res = await signIn(app, 'client=desktop')
  const loc = res.headers.get('location') ?? ''
  expect(loc).toMatch(/^towerdive:\/\/auth\?code=/)
  expect(res.headers.get('set-cookie') ?? '').not.toMatch(/td_session=[^;]/)
  const code = new URL(loc).searchParams.get('code')
  const ex = (c: string | null) =>
    app.request('/auth/desktop/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: c }),
    })
  const first = await ex(code)
  expect(first.status).toBe(200)
  const { token } = (await first.json()) as { token: string }
  expect(await verifySession(token, testAuth().secret)).toMatch(/^sid-/)
  expect((await ex(code)).status).toBe(400)
})

test('/me routes: 401 without a valid session; sign-out revokes the row', async () => {
  const { app, auth } = setup()
  expect((await app.request('/me')).status).toBe(401)
  const forged = await signSession('sid-404', auth.secret)
  expect((await app.request('/me', { headers: { Authorization: `Bearer ${forged}` } })).status).toBe(401)
  const other = await signSession('sid-1', new TextEncoder().encode('x'.repeat(40)))
  expect((await app.request('/me', { headers: { Authorization: `Bearer ${other}` } })).status).toBe(401)
  const token = tokenFrom(await signIn(app))
  const h = { Authorization: `Bearer ${token}` }
  expect((await app.request('/auth/sign-out', { method: 'POST', headers: h })).status).toBe(204)
  expect((await app.request('/me', { headers: h })).status).toBe(401)
})

test('favourites, settings, links and delete', async () => {
  const { app } = setup()
  const token = tokenFrom(await signIn(app))
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: h, ...(body !== undefined && { body: JSON.stringify(body) }) })
  const fav = (n: number) => ({ platform: 'EUW1', riotId: { gameName: `Player ${n}`, tagLine: 'EUW' } })

  expect((await send('POST', '/me/favourites', fav(0))).status).toBe(201)
  expect((await send('POST', '/me/favourites', fav(0))).status).toBe(200)
  expect((await send('POST', '/me/favourites', { platform: 'XX' })).status).toBe(400)
  for (let i = 1; i < 20; i++) await send('POST', '/me/favourites', fav(i))
  expect((await send('POST', '/me/favourites', fav(20))).status).toBe(409)
  const after = await send('DELETE', '/me/favourites', fav(0))
  expect(((await after.json()) as unknown[]).length).toBe(19)

  expect(await (await send('PATCH', '/me/settings', { searchRegion: 'kr' })).json()).toEqual({ searchRegion: 'kr' })
  expect((await send('PATCH', '/me/settings', { searchRegion: 'mars' })).status).toBe(400)
  expect(await (await send('GET', '/me/settings')).json()).toEqual({ searchRegion: 'kr' })

  const link = { puuid: 'p1', platform: 'EUW1', riotId: { gameName: 'Mine', tagLine: 'EUW' } }
  expect(await (await send('POST', '/me/links', link)).json()).toEqual({ firstTime: true, primary: true })
  expect(await (await send('POST', '/me/links', link)).json()).toEqual({ firstTime: false, primary: true })
  expect(
    (await send('POST', '/me/favourites', { platform: 'EUW1', riotId: { gameName: 'mine', tagLine: 'euw' } })).status,
  ).toBe(400)
  expect((await send('PATCH', '/me/links/p9', { primary: true })).status).toBe(404)
  expect((await send('DELETE', '/me/links/p1')).status).toBe(200)

  // Linking an already-favourited profile drops it from favourites.
  const alt = { puuid: 'p2', platform: 'EUW1', riotId: { gameName: 'My Alt', tagLine: 'EUW' } }
  expect((await send('POST', '/me/favourites', { platform: 'EUW1', riotId: alt.riotId })).status).toBe(201)
  expect((await send('POST', '/me/links', alt)).status).toBe(200)
  const meAfterLink = (await (await send('GET', '/me')).json()) as { favourites: { riotId: { gameName: string } }[] }
  expect(meAfterLink.favourites.some((f) => f.riotId.gameName === 'My Alt')).toBe(false)

  expect((await send('DELETE', '/me')).status).toBe(204)
  expect((await send('GET', '/me')).status).toBe(401)
})

test('sign-ins existing: a known identity gets in, a new one is sent back with authError=signins_paused', async () => {
  const { app, admin } = setup()
  expect((await signIn(app)).headers.get('location')).toBe('https://web.test/tier-list?signedIn=discord')
  await admin.deps.store.patchSettings({ signIns: 'existing' }, 'x', false)
  expect((await signIn(app)).headers.get('location')).toBe('https://web.test/tier-list?signedIn=discord')
  const blocked = await signIn(app, 'client=web&return=/tier-list', 'other')
  expect(blocked.headers.get('location')).toBe('https://web.test/tier-list?authError=signins_paused')
  expect(blocked.headers.get('set-cookie') ?? '').not.toMatch(/td_session=[^;]/)
  const desktop = await signIn(app, 'client=desktop', 'other')
  expect(desktop.headers.get('location')).toBe('towerdive://auth?error=signins_paused')
})

test('sign-ins closed: only ADMIN_USER_IDS get in, even if they already have an account', async () => {
  const { app, admin } = setup(['user-1'])
  await signIn(app) // creates user-1
  await admin.deps.store.patchSettings({ signIns: 'closed' }, 'x', false)
  expect((await signIn(app)).headers.get('location')).toBe('https://web.test/tier-list?signedIn=discord')
  const other = await signIn(app, 'client=web&return=/tier-list', 'other')
  expect(other.headers.get('location')).toBe('https://web.test/tier-list?authError=signins_paused')
  const { app: app2, admin: a2 } = setup()
  await signIn(app2)
  await a2.deps.store.patchSettings({ signIns: 'closed' }, 'x', false)
  expect((await signIn(app2)).headers.get('location')).toBe('https://web.test/tier-list?authError=signins_paused')
})

test('sign-ins closed: a non-admin is turned away before any write (existing user keeps their old name)', async () => {
  const { app, accounts, admin } = setup(['user-1'])
  await signIn(app) // user-1 (admin) exists
  await signIn(app, 'client=web&return=/', 'other') // user-2 exists, still open
  await admin.deps.store.patchSettings({ signIns: 'closed' }, 'x', false)
  const before = accounts.users.get('user-2')?.name
  const res = await signIn(app, 'client=web&return=/', 'other')
  expect(res.headers.get('location')).toBe('https://web.test/?authError=signins_paused')
  expect(accounts.users.size).toBe(2)
  expect(accounts.users.get('user-2')?.name).toBe(before)
})

/** Link-mode start (with the browser's session cookie or a desktop link code) → callback; returns the callback. */
async function connect(
  app: ReturnType<typeof setup>['app'],
  auth: { token?: string; code?: string },
  provider = 'other',
) {
  const q = auth.code ? `mode=link&code=${auth.code}` : 'mode=link'
  const start = await app.request(`/auth/discord/start?${q}`, {
    headers: auth.token ? { Cookie: `td_session=${auth.token}` } : {},
  })
  const loc = start.headers.get('location') ?? ''
  if (!loc.startsWith('https://provider.test')) return start
  const state = new URL(loc).searchParams.get('state')
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  return app.request(`/auth/discord/callback?code=${provider}&state=${state}`, { headers: { Cookie: cookie } })
}
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' })

test('connect: a new identity attaches (no email match), own → already, signed out → authError', async () => {
  const { app, accounts } = setup()
  const token = tokenFrom(await signIn(app))
  const res = await connect(app, { token }, 'third')
  expect(res.headers.get('location')).toBe('https://web.test/settings?section=account&connected=discord')
  expect(res.headers.get('set-cookie') ?? '').not.toMatch(/td_session=[^;]/)
  expect(accounts.users.get('user-1')?.ids.has('discord:discord-3')).toBe(true)
  const again = await connect(app, { token }, 'third')
  expect(again.headers.get('location')).toBe('https://web.test/settings?section=account&connected=already')
  const anon = await connect(app, {})
  expect(anon.headers.get('location')).toBe('https://web.test/settings?section=account&connectError=1')
})

test('connect works while sign-ins are closed (no new user is created)', async () => {
  const { app, admin, accounts } = setup()
  const token = tokenFrom(await signIn(app))
  await admin.deps.store.patchSettings({ signIns: 'closed' }, 'x', false)
  const res = await connect(app, { token }, 'third')
  expect(res.headers.get('location')).toMatch(/connected=discord$/)
  expect(accounts.users.size).toBe(1)
})

test('desktop connect: a 60 s single-use link code stands in for the cookie', async () => {
  const { app, accounts } = setup()
  const token = tokenFrom(await signIn(app))
  const { code } = (await (await app.request('/me/link-code', { method: 'POST', headers: bearer(token) })).json()) as {
    code: string
  }
  expect((await connect(app, { code }, 'third')).headers.get('location')).toMatch(/connected=discord$/)
  expect(accounts.users.get('user-1')?.ids.size).toBe(2)
  expect((await connect(app, { code }, 'third')).headers.get('location')).toMatch(/connectError=1$/)
})

test('connect a login owned by another account → merge offer; merge moves it and deletes the other', async () => {
  const { app, accounts } = setup()
  await signIn(app, 'client=web&return=/', 'other')
  const token = tokenFrom(await signIn(app))
  const other = (await accounts.store.findOAuthUser('discord', 'discord-2')) ?? ''
  const me = (await accounts.store.findOAuthUser('discord', 'discord-1')) ?? ''
  const res = await connect(app, { token }, 'other')
  const merge = new URL(res.headers.get('location') ?? '').searchParams.get('merge') ?? ''
  expect(merge).not.toBe('')
  const preview = await app.request(`/me/merge/${merge}`, { headers: bearer(token) })
  expect(await preview.json()).toMatchObject({
    provider: 'discord',
    current: { displayName: 'liam.plays' },
    other: { displayName: 'other.person' },
  })
  // Someone else's token never works.
  const stranger = tokenFrom(await signIn(app, 'client=web&return=/', 'third'))
  expect((await app.request(`/me/merge/${merge}`, { method: 'POST', headers: bearer(stranger) })).status).toBe(404)
  const done = await app.request(`/me/merge/${merge}`, { method: 'POST', headers: bearer(token) })
  expect(done.status).toBe(200)
  expect(accounts.merges).toEqual([{ into: me, from: other }])
  expect(accounts.users.has(other)).toBe(false)
  expect((await app.request(`/me/merge/${merge}`, { method: 'POST', headers: bearer(token) })).status).toBe(404)
})

test('merge: an admin account is never merged into a non-admin (403)', async () => {
  const { app, accounts } = setup(['user-1'])
  await signIn(app, 'client=web&return=/', 'other') // user-1, admin
  const token = tokenFrom(await signIn(app)) // user-2
  const res = await connect(app, { token }, 'other')
  const merge = new URL(res.headers.get('location') ?? '').searchParams.get('merge') ?? ''
  expect((await app.request(`/me/merge/${merge}`, { headers: bearer(token) })).status).toBe(403)
  expect((await app.request(`/me/merge/${merge}`, { method: 'POST', headers: bearer(token) })).status).toBe(403)
  expect(accounts.users.has('user-1')).toBe(true)
})

test('disconnect: 409 on the last sign-in, 404 when not connected', async () => {
  const { app } = setup()
  const token = tokenFrom(await signIn(app))
  const del = (p: string) => app.request(`/me/providers/${p}`, { method: 'DELETE', headers: bearer(token) })
  expect((await del('discord')).status).toBe(409)
  expect((await del('google')).status).toBe(404)
  expect((await del('github')).status).toBe(404)
})

test('favourites order: exactly the current set, else 400; new favourites go to the bottom', async () => {
  const { app } = setup()
  const h = { Authorization: `Bearer ${tokenFrom(await signIn(app))}`, 'Content-Type': 'application/json' }
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: h, ...(body !== undefined && { body: JSON.stringify(body) }) })
  const fav = (n: number) => ({ platform: 'EUW1', riotId: { gameName: `Player ${n}`, tagLine: 'EUW' } })
  for (let i = 0; i < 3; i++) await send('POST', '/me/favourites', fav(i))
  const names = async (r: Response) =>
    ((await r.json()) as { riotId: { gameName: string } }[]).map((f) => f.riotId.gameName)
  expect((await send('PUT', '/me/favourites/order', [fav(2), fav(0)])).status).toBe(400)
  expect((await send('PUT', '/me/favourites/order', [fav(2), fav(0), fav(0)])).status).toBe(400)
  expect((await send('PUT', '/me/favourites/order', [fav(2), fav(0), fav(9)])).status).toBe(400)
  expect((await send('PUT', '/me/favourites/order', { nope: 1 })).status).toBe(400)
  const ok = await send('PUT', '/me/favourites/order', [fav(2), fav(0), fav(1)])
  expect(await names(ok)).toEqual(['Player 2', 'Player 0', 'Player 1'])
  expect(await names(await send('POST', '/me/favourites', fav(3)))).toEqual([
    'Player 2',
    'Player 0',
    'Player 1',
    'Player 3',
  ])
})

test('presence: heartbeat only for own linked puuid, Status off deletes, favouriters read a key → presence map', async () => {
  const { app, presence } = setup()
  // B: signed in on the desktop app with a linked account.
  const hb = {
    Authorization: `Bearer ${tokenFrom(await signIn(app, 'client=web', 'other'))}`,
    'Content-Type': 'application/json',
  }
  // A: favourites B and a stranger.
  const ha = { Authorization: `Bearer ${tokenFrom(await signIn(app))}`, 'Content-Type': 'application/json' }
  const as = (h: Record<string, string>) => (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: h, ...(body !== undefined && { body: JSON.stringify(body) }) })
  const a = as(ha)
  const b = as(hb)
  const bLink = { puuid: 'pb', platform: 'EUW1', riotId: { gameName: 'Bee', tagLine: 'EUW' } }
  await b('POST', '/me/links', bLink)
  await a('POST', '/me/favourites', { platform: 'EUW1', riotId: { gameName: 'bee', tagLine: 'euw' } })
  await a('POST', '/me/favourites', { platform: 'EUW1', riotId: { gameName: 'Stranger', tagLine: 'EUW' } })
  const favs = (await (await a('GET', '/me')).json()) as { favourites: { towerdive: boolean }[] }
  expect(favs.favourites.map((f) => f.towerdive)).toEqual([true, false])

  const beat = { puuid: 'pb', state: 'inGame', since: '2026-12-15T10:00:00.000Z' }
  expect((await b('PUT', '/me/presence', { ...beat, puuid: 'not-mine' })).status).toBe(403)
  expect((await b('PUT', '/me/presence', { ...beat, state: 'dancing' })).status).toBe(400)
  expect((await app.request('/me/presence', { method: 'PUT', body: JSON.stringify(beat) })).status).toBe(401)
  expect((await b('PUT', '/me/presence', beat)).status).toBe(204)
  expect(await (await a('GET', '/me/favourites/presence')).json()).toEqual({
    'euw1:bee#euw': { state: 'inGame', since: beat.since },
    'euw1:stranger#euw': null,
  })

  // Status off: the key goes at once and heartbeats stop writing (204).
  expect((await b('PATCH', '/me/links/pb/visibility', { shareStatus: false })).status).toBe(200)
  expect(presence.map.has('pb')).toBe(false)
  expect((await b('PUT', '/me/presence', beat)).status).toBe(204)
  expect(presence.map.has('pb')).toBe(false)
  const off = (await (await a('GET', '/me/favourites/presence')).json()) as Record<string, unknown>
  expect(off['euw1:bee#euw']).toBeNull()

  // Back on, then sign-out / quit: DELETE clears every linked key.
  await b('PATCH', '/me/links/pb/visibility', { shareStatus: true })
  await b('PUT', '/me/presence', { ...beat, state: 'online' })
  expect(presence.map.get('pb')?.state).toBe('online')
  expect((await b('DELETE', '/me/presence')).status).toBe(204)
  expect(presence.map.has('pb')).toBe(false)
})

test('champ select: /live shows only the public phase (Status on); the full session is owner-only', async () => {
  const { app } = setup()
  const hb = {
    Authorization: `Bearer ${tokenFrom(await signIn(app, 'client=web', 'other'))}`,
    'Content-Type': 'application/json',
  }
  const ha = { Authorization: `Bearer ${tokenFrom(await signIn(app))}`, 'Content-Type': 'application/json' }
  const as = (h: Record<string, string>) => (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: h, ...(body !== undefined && { body: JSON.stringify(body) }) })
  const a = as(ha)
  const b = as(hb)
  await b('POST', '/me/links', { puuid: 'pb', platform: 'EUW1', riotId: { gameName: 'Bee', tagLine: 'EUW' } })
  const since = '2026-12-15T10:00:00.000Z'
  const live = async () => (await (await app.request('/live/euw/bee-euw')).json()) as { client: unknown }
  const mine = { platform: 'EUW1', riotId: { gameName: 'Bee', tagLine: 'EUW' } }

  expect((await live()).client).toBeNull()
  await b('PUT', '/me/presence', { puuid: 'pb', state: 'champSelect', since })
  expect((await live()).client).toEqual({ state: 'champSelect', since })
  await b('PUT', '/me/presence', { puuid: 'pb', state: 'lobby', since })
  expect((await live()).client).toBeNull()

  const detail = {
    localPlayerCellId: 0,
    assignedPosition: 'middle',
    pickIntentChampionId: null,
    championId: 103,
    locked: false,
    timerPhase: 'BAN_PICK',
    spell1Id: 4,
    spell2Id: 14,
    selectedSkinId: null,
    queueId: 420,
    isCustomGame: false,
    allies: [{ cellId: 0, championId: 103, pickIntentChampionId: null, assignedPosition: 'middle', locked: false }],
    enemies: [{ cellId: 5, championId: null }],
    allyBans: [],
    bans: [],
    pickAction: null,
    banAction: null,
  }
  expect((await b('PUT', '/me/champ-select', { puuid: 'not-mine', since, detail })).status).toBe(403)
  expect((await b('PUT', '/me/champ-select', { puuid: 'pb', since, detail: { nope: 1 } })).status).toBe(400)
  expect((await b('PUT', '/me/champ-select', { puuid: 'pb', since, detail })).status).toBe(204)
  expect(await (await b('GET', '/me/champ-select')).json()).toEqual({ since, detail, ...mine })
  // Someone else (signed in, not the owner) never gets it; signed out is 401.
  expect(await (await a('GET', '/me/champ-select')).json()).toBeNull()
  expect((await app.request('/me/champ-select')).status).toBe(401)
  // Status off hides the public phase but the owner's own view keeps working.
  await b('PUT', '/me/presence', { puuid: 'pb', state: 'champSelect', since })
  await b('PATCH', '/me/links/pb/visibility', { shareStatus: false })
  expect((await live()).client).toBeNull()
  expect(await (await b('GET', '/me/champ-select')).json()).toEqual({ since, detail, ...mine })
  // Ended / quit: gone.
  await b('PUT', '/me/champ-select', { puuid: 'pb', since, detail: null })
  expect(await (await b('GET', '/me/champ-select')).json()).toBeNull()
})
