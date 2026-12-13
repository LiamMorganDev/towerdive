import type { Queue } from '@towerdive/shared'
import { eq, inArray, like } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import {
  addFavourite,
  createSession,
  deleteSession,
  deleteUser,
  getAccount,
  getSettings,
  linkRiotAccount,
  listFavourites,
  patchSettings,
  removeFavourite,
  SESSION_TTL_MS,
  setPrimaryLink,
  unlinkRiotAccount,
  upsertOAuthUser,
  useSession,
} from './accounts.ts'
import { createDb } from './index.ts'
import { favourites, matches, matchParticipants, oauthAccounts, riotAccounts, sessions, users } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const T0 = new Date('2026-12-11T12:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)

describe.skipIf(!url)('accounts store', () => {
  const db = createDb(url ?? '')
  const cleanup = async () => {
    const ids = await db
      .select({ id: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(like(oauthAccounts.providerUserId, 'acct-test-%'))
    if (ids.length)
      await db.delete(users).where(
        inArray(
          users.id,
          ids.map((i) => i.id),
        ),
      )
    await db.delete(matches).where(like(matches.id, 'ACCT_TEST%'))
    await db.delete(riotAccounts).where(like(riotAccounts.puuid, 'acct-test-%'))
  }
  beforeEach(cleanup)
  afterAll(async () => {
    await cleanup()
    await db.$client.end()
  })

  const sign = (provider: 'discord' | 'google', id: string, email: string | null, emailVerified = true) =>
    upsertOAuthUser(
      db,
      {
        provider,
        providerUserId: `acct-test-${id}`,
        email,
        emailVerified,
        displayName: `name-${id}`,
        avatarUrl: null,
      },
      T0,
    )

  test('same verified email merges; unverified never does; a known identity keeps its user', async () => {
    const a = await sign('discord', 'd1', 'Me@Example.com')
    const b = await sign('google', 'g1', 'me@example.com')
    expect(b).toBe(a)
    const c = await sign('google', 'g2', 'me@example.com', false)
    expect(c).not.toBe(a)
    expect(await sign('discord', 'd1', 'other@example.com')).toBe(a)
    expect((await getAccount(db, a))?.providers).toEqual(['discord', 'google'])
    expect((await getAccount(db, a))?.displayName).toBe('name-d1')
  })

  test('sessions: slide at most hourly, expire after 90 days idle, revoke on delete', async () => {
    const u = await sign('discord', 's1', null)
    const s = await createSession(db, u, 'web', T0)
    expect(await useSession(db, s.id, at(30 * 60_000))).toEqual({ userId: u })
    let [row] = await db.select().from(sessions).where(eq(sessions.id, s.id))
    expect(row?.expiresAt.getTime()).toBe(T0.getTime() + SESSION_TTL_MS) // < 1 h: no write
    await useSession(db, s.id, at(2 * 60 * 60_000))
    ;[row] = await db.select().from(sessions).where(eq(sessions.id, s.id))
    expect(row?.expiresAt.getTime()).toBe(T0.getTime() + 2 * 60 * 60_000 + SESSION_TTL_MS)
    expect(await useSession(db, s.id, at(2 * 60 * 60_000 + SESSION_TTL_MS))).toBeNull()
    const s2 = await createSession(db, u, 'desktop', T0)
    await deleteSession(db, s2.id)
    expect(await useSession(db, s2.id, T0)).toBeNull()
  })

  const link = (puuid: string, name: string, ms = 0) => ({
    input: { puuid: `acct-test-${puuid}`, platform: 'EUW1' as const, riotId: { gameName: name, tagLine: 'EUW' } },
    now: at(ms),
  })

  test('links: first is primary, puuid moves to the latest user, primary falls to the most recently seen', async () => {
    const u = await sign('discord', 'l1', null)
    const v = await sign('discord', 'l2', null)
    const p1 = link('p1', 'First')
    expect(await linkRiotAccount(db, u, p1.input, p1.now)).toEqual({ firstTime: true, primary: true })
    const p2 = link('p2', 'Second', 1000)
    expect(await linkRiotAccount(db, u, p2.input, p2.now)).toEqual({ firstTime: true, primary: false })
    const p3 = link('p3', 'Third', 2000)
    await linkRiotAccount(db, u, p3.input, p3.now)
    expect(await linkRiotAccount(db, u, p1.input, at(500))).toEqual({ firstTime: false, primary: true })

    // Unlink the primary → most recently seen (p3) takes over.
    expect(await unlinkRiotAccount(db, u, 'acct-test-p1')).toBe(true)
    expect((await getAccount(db, u))?.primary?.riotId.gameName).toBe('Third')
    // Relink is silent (not first time) and doesn't steal primary.
    expect(await linkRiotAccount(db, u, p1.input, at(3000))).toEqual({ firstTime: false, primary: false })

    // Another user links p3: it moves; u's primary falls to the most recently seen remaining (p1).
    expect(await linkRiotAccount(db, v, p3.input, at(4000))).toEqual({ firstTime: true, primary: true })
    const acc = await getAccount(db, u)
    expect(acc?.linked.map((l) => l.riotId.gameName)).toEqual(['First', 'Second'])
    expect(acc?.primary?.riotId.gameName).toBe('First')

    expect(await setPrimaryLink(db, u, 'acct-test-p2')).toBe(true)
    expect((await getAccount(db, u))?.linked.filter((l) => l.primary).map((l) => l.riotId.gameName)).toEqual(['Second'])
    expect(await setPrimaryLink(db, u, 'acct-test-p3')).toBe(false)
    expect(await unlinkRiotAccount(db, u, 'acct-test-p3')).toBe(false)
  })

  test('favourites: newest first, cap 20, dedupe, stored profile gives icon, rank and current streak', async () => {
    const u = await sign('discord', 'f1', null)
    const fav = (n: number) => ({ platform: 'EUW1' as const, riotId: { gameName: `Fav Player ${n}`, tagLine: 'EUW' } })
    for (let i = 0; i < 20; i++) expect(await addFavourite(db, u, fav(i), at(i * 1000))).toBe('added')
    expect(await addFavourite(db, u, fav(20), at(99_000))).toBe('full')
    expect(await addFavourite(db, u, { ...fav(3), riotId: { gameName: 'fav player 3', tagLine: 'euw' } })).toBe(
      'exists',
    )
    let list = await listFavourites(db, u)
    expect(list).toHaveLength(20)
    expect(list[0]?.riotId.gameName).toBe('Fav Player 19')
    await removeFavourite(db, u, fav(19))
    expect(await addFavourite(db, u, fav(20), at(99_000))).toBe('added')
    list = await listFavourites(db, u)
    expect(list[0]?.riotId.gameName).toBe('Fav Player 20')
    expect(list[0]).toMatchObject({ profileIconId: null, rank: null, streak: null })

    // A stored profile (saved after the favourite) fills icon, rank and SR-only streak:
    // ARAM loss (newest) ignored; then W, remake (skipped), W, L → 2W.
    await db.insert(riotAccounts).values({
      puuid: 'acct-test-fav',
      platform: 'EUW1',
      gameName: 'Fav Player 20',
      tagLine: 'EUW',
      riotIdKey: 'fav player 20#euw',
      level: 100,
      profileIconId: 29,
      rank: { queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'I', lp: 40, wins: 10, losses: 9 },
      lastSeasonRank: null,
      championPool: [],
      sources: [],
      refreshedAt: T0,
    })
    const games: [string, boolean, boolean, Queue][] = [
      ['ACCT_TEST_0', false, false, 'ARAM'], // non-SR loss: ignored
      ['ACCT_TEST_1', true, false, 'RANKED_SOLO'],
      ['ACCT_TEST_2', false, true, 'RANKED_SOLO'], // remake
      ['ACCT_TEST_3', true, false, 'NORMAL_DRAFT'],
      ['ACCT_TEST_4', false, false, 'RANKED_SOLO'],
      ['ACCT_TEST_5', true, false, 'RANKED_SOLO'],
    ]
    for (const [i, [id, win, remake, queue]] of games.entries()) {
      await db.insert(matches).values({
        id,
        platform: 'EUW1',
        queue,
        patch: '16.24',
        season: 16,
        startedAt: at(-i * 3_600_000),
        durationSec: 1800,
        remake,
        winningTeam: win ? 'BLUE' : 'RED',
        firstDragon: null,
      })
      await db.insert(matchParticipants).values({
        matchId: id,
        slot: 0,
        puuid: 'acct-test-fav',
        gameName: 'Fav Player 20',
        tagLine: 'EUW',
        championId: 'Ahri',
        championName: 'Ahri',
        team: 'BLUE',
        role: queue === 'ARAM' ? null : 'MIDDLE',
        win,
        kills: 1,
        deaths: 1,
        assists: 1,
        cs: 1,
        damage: 1,
        gold: 1,
        visionScore: 1,
        items: [],
        placement: 1,
      })
    }
    expect((await listFavourites(db, u))[0]).toMatchObject({
      profileIconId: 29,
      rank: { tier: 'GOLD', division: 'I', lp: 40 },
      streak: { result: 'WIN', count: 2 },
    })
  })

  test('settings merge per key; delete removes the user and everything hanging off it', async () => {
    const u = await sign('discord', 'x1', null)
    await patchSettings(db, u, { theme: 'noxus', searchRegion: 'kr' })
    expect(await patchSettings(db, u, { searchRegion: 'euw', autoImport: true })).toEqual({
      theme: 'noxus',
      searchRegion: 'euw',
      autoImport: true,
    })
    await addFavourite(db, u, { platform: 'EUW1', riotId: { gameName: 'Gone Soon', tagLine: 'EUW' } })
    await linkRiotAccount(db, u, link('x', 'Linked').input)
    await createSession(db, u, 'web')
    await deleteUser(db, u)
    expect(await getAccount(db, u)).toBeNull()
    expect(await getSettings(db, u)).toEqual({})
    expect(await db.select().from(favourites).where(eq(favourites.userId, u))).toEqual([])
    expect(await db.select().from(sessions).where(eq(sessions.userId, u))).toEqual([])
  })
})
