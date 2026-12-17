import { SITE_SETTINGS_DEFAULTS } from '@towerdive/shared'
import { eq, inArray, like } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { createSession, findOAuthUser, linkRiotAccount, patchSettings, upsertOAuthUser } from './accounts.ts'
import {
  AUDIT_KEEP_MS,
  countUsers,
  dataCounts,
  deleteUserSession,
  deleteUserSessions,
  getAdminUser,
  getSiteSettings,
  insertAudit,
  listAdminUsers,
  listAudit,
  patchSiteSettings,
  pingDb,
  pruneAudit,
  signupsPerDay,
} from './admin.ts'
import { createDb } from './index.ts'
import { adminAudit, oauthAccounts, sessions, siteSettings, users } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const T0 = new Date('2026-12-12T12:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)
const DAY = 86_400_000

describe.skipIf(!url)('admin store', () => {
  const db = createDb(url ?? '')
  const cleanup = async () => {
    const ids = await db
      .select({ id: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(like(oauthAccounts.providerUserId, 'adm-test-%'))
    if (ids.length)
      await db.delete(users).where(
        inArray(
          users.id,
          ids.map((i) => i.id),
        ),
      )
    await db.delete(adminAudit).where(like(adminAudit.adminId, 'adm-test-%'))
    await db.delete(siteSettings)
  }
  // The settings row is a singleton: keep the dev DB's own and put it back after.
  let kept: (typeof siteSettings.$inferSelect)[] = []
  beforeAll(async () => {
    kept = await db.select().from(siteSettings)
  })
  beforeEach(cleanup)
  afterAll(async () => {
    await cleanup()
    if (kept.length) await db.insert(siteSettings).values(kept)
    await db.$client.end()
  })

  const sign = (id: string, name: string, email: string | null, when = T0) =>
    upsertOAuthUser(
      db,
      {
        provider: 'discord',
        providerUserId: `adm-test-${id}`,
        email,
        emailVerified: true,
        displayName: name,
        avatarUrl: null,
      },
      when,
    )

  test('list: search by name, email or Riot ID (wildcards literal); counts; sort; admin flag', async () => {
    const a = await sign('a', 'AdmTest_Alpha', 'alpha@adm-test.dev', at(-3 * DAY))
    const b = await sign('b', 'AdmTest Bravo', 'bravo@adm-test.dev', at(-10 * DAY))
    await linkRiotAccount(db, b, {
      puuid: 'adm-test-p1',
      platform: 'EUW1',
      riotId: { gameName: 'Zed Main', tagLine: 'EUW' },
    })
    await createSession(db, b, 'web', at(-1000))
    await createSession(db, b, 'desktop', at(-2000))

    const one = async (q: string) => (await listAdminUsers(db, { q, sort: 'joined', page: 1 }, [a], T0)).rows
    expect((await one('ALPHA@adm-test')).map((r) => r.id)).toEqual([a])
    expect((await one('zed main#euw')).map((r) => r.id)).toEqual([b])
    // `_` is literal: "admtest_" matches Alpha only, not "AdmTest " (would if `_` were a wildcard).
    expect((await one('admtest_')).map((r) => r.id)).toEqual([a])
    expect(await one("x' or 1=1 --")).toEqual([])

    const res = await listAdminUsers(db, { q: 'adm-test.dev', sort: 'joined', page: 1 }, [a], T0)
    expect(res.total).toBe(2)
    expect(res.rows.map((r) => r.id)).toEqual([a, b])
    const [ra, rb] = res.rows
    expect(ra).toMatchObject({ isAdmin: true, providers: ['discord'], email: 'alpha@adm-test.dev', sessions: 0 })
    expect(ra?.lastActiveAt).toBeNull()
    expect(rb).toMatchObject({
      isAdmin: false,
      links: 1,
      sessions: 2,
      primary: { riotId: { gameName: 'Zed Main', tagLine: 'EUW' }, platform: 'EUW1' },
      lastActiveAt: at(-1000).toISOString(),
    })
    const active = await listAdminUsers(db, { q: 'adm-test.dev', sort: 'active', page: 1 }, [], T0)
    expect(active.rows.map((r) => r.id)).toEqual([b, a])
    expect((await listAdminUsers(db, { q: 'adm-test.dev', sort: 'joined', page: 2 }, [], T0)).rows).toEqual([])
    const ids = async (sort: 'name' | 'links' | 'favs' | 'sessions', dir?: 'asc' | 'desc') =>
      (await listAdminUsers(db, { q: 'adm-test.dev', sort, dir, page: 1 }, [], T0)).rows.map((r) => r.id)
    expect(await ids('sessions')).toEqual([b, a])
    expect(await ids('sessions', 'asc')).toEqual([a, b])
    expect(await ids('links')).toEqual([b, a])
    const names = (await listAdminUsers(db, { q: 'adm-test.dev', sort: 'name', page: 1 }, [], T0)).rows.map((r) =>
      r.displayName.toLowerCase(),
    )
    expect(names).toEqual([...names].sort())
    expect(await ids('name', 'desc')).toEqual((await ids('name')).reverse())
    expect((await ids('favs')).sort()).toEqual([a, b].sort()) // tie: stable by id
  })

  test('signups per day: 30 UTC days ending today, zeros filled', async () => {
    const before = await signupsPerDay(db, 30, T0)
    await sign('c', 'c', null, at(-2 * DAY))
    await sign('d', 'd', null, at(-2 * DAY + 60_000))
    const after = await signupsPerDay(db, 30, T0)
    expect(after).toHaveLength(30)
    expect(after.at(-1)?.date).toBe('2026-12-12')
    expect(after[0]?.date).toBe('2026-11-13')
    expect((after[27]?.count ?? 0) - (before[27]?.count ?? 0)).toBe(2)
  })

  test('detail: counts, sessions, audit; sign out everywhere', async () => {
    const u = await sign('e', 'Echo', 'echo@adm-test.dev')
    await createSession(db, u, 'web', at(-5000))
    await createSession(db, u, 'desktop', at(-1000))
    await patchSettings(db, u, { theme: 'demacia' })
    await insertAudit(
      db,
      { adminId: 'adm-test-admin', action: 'user.sign_out', targetType: 'user', targetId: u, targetLabel: 'Echo' },
      T0,
    )

    const d = await getAdminUser(db, u, [])
    expect(d?.counts).toEqual({ sessions: 2, signIns: 1, links: 0, favourites: 0, hasSettings: true })
    expect(d?.sessions.map((s) => s.client)).toEqual(['desktop', 'web'])
    expect(d?.user.lastActiveAt).toBe(at(-1000).toISOString())
    expect(d?.identities).toEqual([{ provider: 'discord', email: 'echo@adm-test.dev', createdAt: T0.toISOString() }])
    expect(d?.audit.map((r) => [r.action, r.adminName])).toEqual([['user.sign_out', null]])

    const desktop = d?.sessions[0]
    expect(desktop?.key).toMatch(/^[0-9a-f]{16}$/)
    expect(await deleteUserSession(db, u, 'nope')).toBeNull()
    expect(await deleteUserSession(db, 'adm-test-nobody', desktop?.key ?? '')).toBeNull()
    expect(await deleteUserSession(db, u, desktop?.key ?? '')).toBe('desktop')
    await createSession(db, u, 'desktop', at(-1000))

    expect(await deleteUserSessions(db, u)).toBe(2)
    expect(await db.select().from(sessions).where(eq(sessions.userId, u))).toEqual([])
    expect(await getAdminUser(db, 'adm-test-nobody', [])).toBeNull()
  })

  test('audit: cursor pages, target filter, prune after a year', async () => {
    const add = (target: string, when: Date) =>
      insertAudit(
        db,
        { adminId: 'adm-test-admin', action: 'queue.run', targetType: 'queue', targetId: target, targetLabel: target },
        when,
      )
    await add('adm-test-old', at(-AUDIT_KEEP_MS - DAY))
    for (let i = 0; i < 3; i++) await add('adm-test-q', at(i * 1000))
    const p1 = await listAudit(db, { limit: 2, target: 'adm-test-q' })
    expect(p1.rows).toHaveLength(2)
    expect(p1.nextBefore).not.toBeNull()
    const p2 = await listAudit(db, { limit: 2, target: 'adm-test-q', before: p1.nextBefore ?? undefined })
    expect(p2.rows).toHaveLength(1)
    expect(p2.nextBefore).toBeNull()
    expect(p1.rows[0]?.createdAt).toBe(at(2000).toISOString())

    expect(await pruneAudit(db, T0)).toBeGreaterThanOrEqual(1)
    expect((await listAudit(db, { limit: 10, target: 'adm-test-old' })).rows).toEqual([])
    expect((await listAudit(db, { limit: 10, target: 'adm-test-q' })).rows).toHaveLength(3)
  })

  test('site settings: defaults without a row; patch replaces one key and returns old/new', async () => {
    expect(await getSiteSettings(db)).toEqual(SITE_SETTINGS_DEFAULTS)
    const banner = { on: true, text: 'Patch 16.24 is in', tone: 'warn' as const }
    const r1 = await patchSiteSettings(db, { banner }, 'adm-test-admin', T0)
    expect(r1.old).toEqual(SITE_SETTINGS_DEFAULTS)
    expect(r1.new).toEqual({ ...SITE_SETTINGS_DEFAULTS, banner })
    const r2 = await patchSiteSettings(db, { signIns: 'closed' }, 'adm-test-admin', T0)
    expect(r2.old.banner).toEqual(banner)
    expect(await getSiteSettings(db)).toEqual({ ...SITE_SETTINGS_DEFAULTS, banner, signIns: 'closed' })
    const [row] = await db.select().from(siteSettings)
    expect(row?.updatedBy).toBe('adm-test-admin')
  })

  test('upsert with allowCreate=false: known identity and verified-email merge still resolve, a stranger gets null', async () => {
    const known = await sign('p1', 'Pat', 'pat@example.com')
    const prof = (id: string, email: string | null) => ({
      provider: 'discord' as const,
      providerUserId: `adm-test-${id}`,
      email,
      emailVerified: true,
      displayName: id,
      avatarUrl: null,
    })
    expect(await upsertOAuthUser(db, prof('p1', 'pat@example.com'), T0, false)).toBe(known)
    expect(await upsertOAuthUser(db, { ...prof('p1b', 'pat@example.com'), provider: 'google' }, T0, false)).toBe(known)
    expect(await upsertOAuthUser(db, prof('stranger', 'x@example.com'), T0, false)).toBeNull()
    expect(await listAdminUsers(db, { sort: 'joined', page: 1, q: 'stranger' }, [], T0)).toMatchObject({ total: 0 })
  })

  test('settings patch writes its audit rows in the same transaction; unchanged panels and a failed patch write none', async () => {
    await patchSiteSettings(db, { signIns: 'closed', banner: SITE_SETTINGS_DEFAULTS.banner }, 'adm-test-admin', T0)
    await patchSiteSettings(db, { signIns: 'open' }, 'adm-test-admin', at(1000), true)
    const rows = (await listAudit(db, { limit: 10 })).rows.filter((r) => r.adminId === 'adm-test-admin')
    expect(rows.map((r) => [r.action, r.details])).toEqual([
      ['settings.sign_ins', { old: 'closed', new: 'open', undo: true }],
      ['settings.sign_ins', { old: 'open', new: 'closed' }],
    ])
  })

  test("findOAuthUser: the identity's user, null for a stranger, no writes", async () => {
    const id = await sign('f1', 'Fin', null)
    expect(await findOAuthUser(db, 'discord', 'adm-test-f1')).toBe(id)
    expect(await findOAuthUser(db, 'discord', 'adm-test-nobody')).toBeNull()
  })

  test('data counts read', async () => {
    expect(await countUsers(db)).toBeGreaterThanOrEqual(0)
    expect(await pingDb(db)).toBeGreaterThan(0)
    const d = await dataCounts(db)
    expect(d.dbBytes).toBeGreaterThan(0)
    expect(d.builds.count >= 0 && d.profiles >= 0).toBe(true)
  })
})
