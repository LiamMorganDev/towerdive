import { accountSchema } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { type AppDeps, createApp } from './app.ts'
import { safeReturn, signSession, verifySession, withFlag } from './auth.ts'
import { fakeAccounts, fakeAdmin, testAuth } from './fake-accounts.ts'

function setup(adminIds: string[] = []) {
  const accounts = fakeAccounts()
  const admin = fakeAdmin(accounts, adminIds)
  const auth = testAuth()
  const app = createApp({ accounts: accounts.store, admin: admin.deps, auth } as unknown as AppDeps)
  return { app, accounts, auth, admin }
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
  expect((await send('PATCH', '/me/links/p9', { primary: true })).status).toBe(404)
  expect((await send('DELETE', '/me/links/p1')).status).toBe(200)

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
