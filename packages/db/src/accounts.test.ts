import type { Queue } from '@towerdive/shared'
import { eq, inArray, like } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import {
  addFavourite,
  attachOAuthIdentity,
  clearBio,
  createSession,
  deleteSession,
  deleteUser,
  favouritePuuids,
  getAccount,
  getSettings,
  linkRiotAccount,
  listFavourites,
  mergeSide,
  mergeUsers,
  ownerForPuuid,
  patchSettings,
  removeFavourite,
  removeOAuthIdentity,
  SESSION_TTL_MS,
  saveCustomisation,
  setFavouriteOrder,
  setLinkVisibility,
  setPrimaryLink,
  unlinkRiotAccount,
  upsertOAuthUser,
  useSession,
} from './accounts.ts'
import { createDb } from './index.ts'
import {
  adminAudit,
  favourites,
  matches,
  matchParticipants,
  oauthAccounts,
  profileCustomisations,
  riotAccounts,
  sessions,
  users,
} from './schema.ts'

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
      await db.delete(adminAudit).where(
        inArray(
          adminAudit.adminId,
          ids.map((i) => i.id),
        ),
      )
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

  test('favourites: manual order (new at the bottom), cap 20, dedupe, stored profile gives icon, rank and current streak', async () => {
    const u = await sign('discord', 'f1', null)
    const fav = (n: number) => ({ platform: 'EUW1' as const, riotId: { gameName: `Fav Player ${n}`, tagLine: 'EUW' } })
    for (let i = 0; i < 20; i++) expect(await addFavourite(db, u, fav(i), at(i * 1000))).toBe('added')
    expect(await addFavourite(db, u, fav(20), at(99_000))).toBe('full')
    expect(await addFavourite(db, u, { ...fav(3), riotId: { gameName: 'fav player 3', tagLine: 'euw' } })).toBe(
      'exists',
    )
    let list = await listFavourites(db, u)
    expect(list).toHaveLength(20)
    expect(list[0]?.riotId.gameName).toBe('Fav Player 0')
    expect(list.at(-1)?.riotId.gameName).toBe('Fav Player 19')
    await removeFavourite(db, u, fav(19))
    expect(await addFavourite(db, u, fav(20), at(99_000))).toBe('added')
    list = await listFavourites(db, u)
    expect(list.at(-1)?.riotId.gameName).toBe('Fav Player 20')
    expect(list.at(-1)).toMatchObject({ profileIconId: null, rank: null, streak: null, towerdive: false })
    // Reorder: exactly the current set, else nothing changes.
    const reversed = [...list].reverse().map((f) => ({ platform: f.platform, riotId: f.riotId }))
    expect(await setFavouriteOrder(db, u, reversed.slice(1))).toBe('mismatch')
    expect(await setFavouriteOrder(db, u, [...reversed.slice(1), reversed[1] as (typeof reversed)[number]])).toBe(
      'mismatch',
    )
    expect(await setFavouriteOrder(db, u, reversed)).toBe('ok')
    expect((await listFavourites(db, u)).map((f) => f.riotId.gameName)).toEqual(reversed.map((f) => f.riotId.gameName))
    expect(await setFavouriteOrder(db, u, [...reversed].reverse())).toBe('ok')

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
      ['ACCT_TEST_R', true, true, 'RANKED_SOLO'], // newest is a remake: skipped by streak and last game
      ['ACCT_TEST_0', false, false, 'ARAM'], // non-SR loss: ignored by streak, still the last game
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
    expect((await listFavourites(db, u)).at(-1)).toMatchObject({
      profileIconId: 29,
      rank: { tier: 'GOLD', division: 'I', lp: 40 },
      streak: { result: 'WIN', count: 2 },
    })

    // Own linked profile cannot be favourited, and linking an already-favourited profile removes it.
    await linkRiotAccount(db, u, {
      puuid: 'acct-test-fav',
      platform: 'EUW1',
      riotId: { gameName: 'Fav Player 20', tagLine: 'EUW' },
    })
    expect((await listFavourites(db, u)).some((f) => f.riotId.gameName === 'Fav Player 20')).toBe(false)
    // The linked account carries the same streak and its newest non-remake game (any queue).
    expect((await getAccount(db, u))?.primary).toMatchObject({
      streak: { result: 'WIN', count: 2 },
      lastGame: {
        matchId: 'ACCT_TEST_0',
        queue: 'ARAM',
        championName: 'Ahri',
        championId: 'Ahri',
        result: 'LOSS',
        endedAt: at(-3_600_000 + 1_800_000).toISOString(),
      },
    })
    expect(await addFavourite(db, u, { platform: 'EUW1', riotId: { gameName: 'fav player 20', tagLine: 'euw' } })).toBe(
      'self',
    )
  })

  test('favourites: towerdive badge + presence puuid follow the link (by Riot ID too) and its Status switch', async () => {
    const u = await sign('discord', 'tp1', null)
    const w = await sign('google', 'tp2', null)
    await addFavourite(db, u, { platform: 'EUW1', riotId: { gameName: 'Pres Friend', tagLine: 'EUW' } })
    await addFavourite(db, u, { platform: 'EUW1', riotId: { gameName: 'Pres Stranger', tagLine: 'EUW' } })
    expect((await listFavourites(db, u)).map((f) => f.towerdive)).toEqual([false, false])
    // The friend links on the desktop app (LCU puuid, matched by platform + Riot ID).
    await linkRiotAccount(db, w, link('tp', 'Pres Friend').input)
    expect((await listFavourites(db, u)).map((f) => f.towerdive)).toEqual([true, false])
    expect(await favouritePuuids(db, u)).toEqual(
      new Map([
        ['euw1:pres friend#euw', 'acct-test-tp'],
        ['euw1:pres stranger#euw', null],
      ]),
    )
    expect(await setLinkVisibility(db, w, 'acct-test-tp', { shareStatus: false })).toBe(true)
    expect((await getAccount(db, w))?.linked[0]?.shareStatus).toBe(false)
    expect((await favouritePuuids(db, u)).get('euw1:pres friend#euw')).toBeNull()
    expect((await listFavourites(db, u))[0]?.towerdive).toBe(true) // badge stays with Status off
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
    await saveCustomisation(db, u, 'acct-test-x', { bio: 'bye' })
    await deleteUser(db, u)
    expect(await db.select().from(profileCustomisations).where(eq(profileCustomisations.userId, u))).toEqual([])
    expect(await getAccount(db, u)).toBeNull()
    expect(await getSettings(db, u)).toEqual({})
    expect(await db.select().from(favourites).where(eq(favourites.userId, u))).toEqual([])
    expect(await db.select().from(sessions).where(eq(sessions.userId, u))).toEqual([])
  })

  const profile = (provider: 'discord' | 'google', id: string) => ({
    provider,
    providerUserId: `acct-test-${id}`,
    email: `${id}@other.test`,
    emailVerified: true,
    displayName: `name-${id}`,
    avatarUrl: null,
  })

  test("connect: a new identity attaches whatever its email; own → same; another user's → that user", async () => {
    const u = await sign('discord', 'c1', 'c1@example.com')
    const v = await sign('google', 'c2', 'c2@example.com')
    expect(await attachOAuthIdentity(db, u, profile('google', 'c3'), T0)).toBe('attached')
    expect(await attachOAuthIdentity(db, u, profile('google', 'c3'))).toBe('same')
    expect(await attachOAuthIdentity(db, u, profile('google', 'c2'))).toEqual({ otherUserId: v })
    const acc = await getAccount(db, u)
    expect(acc?.providers).toEqual(['discord', 'google'])
    expect(acc?.signIns.map((s) => s.handle)).toEqual(['c1@example.com', 'c3@other.test'])
    // Disconnect: refused on the last sign-in, unknown provider → none.
    expect(await removeOAuthIdentity(db, u, 'google')).toBe('removed')
    expect(await removeOAuthIdentity(db, u, 'discord')).toBe('last')
    expect(await removeOAuthIdentity(db, u, 'google')).toBe('none')
    expect((await getAccount(db, u))?.providers).toEqual(['discord'])
  })

  test('merge: identities, links, favourites (yours, then theirs appended, deduped, cap 20) move; current user wins the rest', async () => {
    const u = await sign('discord', 'm1', null)
    const v = await sign('google', 'm2', null)
    await linkRiotAccount(db, u, link('mu', 'Mine').input, at(0))
    await linkRiotAccount(db, v, link('mv', 'Theirs').input, at(1000))
    await linkRiotAccount(db, v, link('mv2', 'Theirs Two').input, at(2000))
    const fav = (n: number) => ({ platform: 'EUW1' as const, riotId: { gameName: `Merge Fav ${n}`, tagLine: 'EUW' } })
    for (let i = 0; i < 12; i++) await addFavourite(db, u, fav(i), at(i * 1000))
    for (let i = 8; i < 20; i++) await addFavourite(db, v, fav(i + 2), at(i * 1000 + 500))
    await addFavourite(db, v, fav(5), at(50_000)) // shared: stays in your spot
    await patchSettings(db, u, { theme: 'noxus' })
    await patchSettings(db, v, { theme: 'ionia', searchRegion: 'kr' })
    await saveCustomisation(db, u, 'acct-test-mu', { theme: 'zaun', bio: '' })
    await saveCustomisation(db, v, 'acct-test-mv', { theme: 'ionia', bio: 'their bio', favChampions: ['Thresh'] })
    await createSession(db, v, 'web')
    expect(await mergeSide(db, v)).toMatchObject({ providers: ['google'], links: 2, favourites: 13 })

    expect(await mergeUsers(db, u, v, at(60_000))).toBe(true)
    const acc = await getAccount(db, u)
    expect(acc?.providers).toEqual(['discord', 'google'])
    expect(acc?.linked.map((l) => l.riotId.gameName).sort()).toEqual(['Mine', 'Theirs', 'Theirs Two'])
    expect(acc?.primary?.riotId.gameName).toBe('Mine')
    expect(acc?.favourites).toHaveLength(20)
    expect(acc?.favourites[0]?.riotId.gameName).toBe('Merge Fav 0')
    expect(acc?.favourites[5]?.riotId.gameName).toBe('Merge Fav 5')
    expect(acc?.favourites.filter((f) => f.riotId.gameName === 'Merge Fav 5')).toHaveLength(1)
    expect(acc?.favourites[12]?.riotId.gameName).toBe('Merge Fav 12') // theirs start after your 12
    expect(acc?.favourites.at(-1)?.riotId.gameName).toBe('Merge Fav 19') // 22 unique: their last 2 dropped
    expect(await getSettings(db, u)).toEqual({ theme: 'noxus', searchRegion: 'kr' })
    // Looks are per account: each moves with its link, nothing blends.
    const lookOf = (name: string) => acc?.linked.find((l) => l.riotId.gameName === name)?.customisation
    expect(lookOf('Mine')).toMatchObject({ theme: 'zaun', bio: '' })
    expect(lookOf('Theirs')).toMatchObject({ theme: 'ionia', bio: 'their bio', favChampions: ['Thresh'] })
    expect(lookOf('Theirs Two')?.savedAt).toBeNull()
    expect(await db.select().from(users).where(eq(users.id, v))).toEqual([])
    expect(await db.select().from(sessions).where(eq(sessions.userId, v))).toEqual([])
    const [row] = await db.select().from(adminAudit).where(eq(adminAudit.targetId, v))
    expect(row).toMatchObject({ adminId: u, action: 'user.merge', targetLabel: 'name-m2' })
    expect(await mergeUsers(db, u, v)).toBe(false) // gone
  })

  test("merge: no primary on the current user → the other user's primary", async () => {
    const u = await sign('discord', 'n1', null)
    const v = await sign('google', 'n2', null)
    await linkRiotAccount(db, v, link('nv', 'Their Main').input, at(0))
    await mergeUsers(db, u, v)
    expect((await getAccount(db, u))?.primary?.riotId.gameName).toBe('Their Main')
  })

  test('customisation: per account, patch per field, visibility switches, owner block hides look-off and unlisted alts', async () => {
    const u = await sign('discord', 'o1', null)
    const v = await sign('google', 'o2', null)
    await linkRiotAccount(db, u, link('oa', 'Main').input, at(0))
    await linkRiotAccount(db, u, link('ob', 'Alt Shown').input, at(1000))
    await linkRiotAccount(db, u, link('oc', 'Alt Hidden').input, at(2000))
    const lookOf = async (puuid: string) =>
      (await getAccount(db, u))?.linked.find((l) => l.puuid === puuid)?.customisation
    expect((await lookOf('acct-test-oa'))?.savedAt).toBeNull()
    expect(await saveCustomisation(db, v, 'acct-test-oa', { bio: 'not mine' })).toBeNull()
    await saveCustomisation(
      db,
      u,
      'acct-test-oa',
      { splash: { championId: 'Thresh', skinNum: 13, focusY: 15 }, bio: 'hi' },
      T0,
    )
    const saved = await saveCustomisation(db, u, 'acct-test-oa', { theme: 'shadow-isles' }, T0)
    expect(saved).toEqual({
      splash: { championId: 'Thresh', skinNum: 13, focusY: 15 },
      theme: 'shadow-isles',
      favChampions: [],
      bio: 'hi',
      textureStrength: 60,
      savedAt: T0.toISOString(),
    })
    expect((await saveCustomisation(db, u, 'acct-test-oa', { textureStrength: 35 }, T0))?.textureStrength).toBe(35)
    await saveCustomisation(db, u, 'acct-test-ob', { theme: 'noxus', bio: 'alt bio' }, T0)
    expect(await lookOf('acct-test-oa')).toMatchObject({ theme: 'shadow-isles', bio: 'hi', textureStrength: 35 })
    expect(await lookOf('acct-test-ob')).toMatchObject({ theme: 'noxus', bio: 'alt bio', textureStrength: 60 })
    expect((await lookOf('acct-test-oc'))?.savedAt).toBeNull()
    expect((await ownerForPuuid(db, 'acct-test-ob'))?.theme).toBe('noxus')
    expect(await setLinkVisibility(db, u, 'acct-test-oc', { listAsAlt: false })).toBe(true)
    expect(await setLinkVisibility(db, u, 'acct-test-nope', { listAsAlt: false })).toBe(false)
    const owner = await ownerForPuuid(db, 'acct-test-oa')
    expect(owner).toMatchObject({ theme: 'shadow-isles', textureStrength: 35 })
    expect(owner?.alts.map((a) => a.riotId.gameName)).toEqual(['Alt Shown'])
    expect(JSON.stringify(owner)).not.toContain(u)
    // Scraped/API puuids never equal the LCU puuid on user_riot_links: platform + Riot ID still finds the owner and excludes self from alts.
    const byId = await ownerForPuuid(db, 'opgg-enc-different', {
      platform: 'EUW1',
      riotId: { gameName: 'main', tagLine: 'euw' },
    })
    expect(byId?.theme).toBe('shadow-isles')
    expect(byId?.alts.map((a) => a.riotId.gameName)).toEqual(['Alt Shown'])
    await setLinkVisibility(db, u, 'acct-test-oa', { showLook: false })
    expect(await ownerForPuuid(db, 'acct-test-oa')).toBeNull()
    expect(await ownerForPuuid(db, 'acct-test-unlinked')).toBeNull()
    expect((await getAccount(db, u))?.linked.find((l) => l.puuid === 'acct-test-oa')).toMatchObject({
      showLook: false,
      listAsAlt: true,
    })
    expect((await clearBio(db, u))?.split(' / ').sort()).toEqual(['alt bio', 'hi'])
    expect((await lookOf('acct-test-oa'))?.bio).toBe('')
    expect((await lookOf('acct-test-ob'))?.bio).toBe('')
    expect(await clearBio(db, u)).toBeNull()
  })
})
