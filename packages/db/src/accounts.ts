// towerdive accounts: OAuth users, sessions, Riot links, favourites, synced settings (SPEC §4).
import { randomUUID } from 'node:crypto'
import {
  type Account,
  type AccountRank,
  type AuthProvider,
  EMPTY_CUSTOMISATION,
  FAVOURITES_CAP,
  type Favourite,
  type FavouriteInput,
  favouriteKey,
  type LinkedAccount,
  type LinkInput,
  type LinkResult,
  type LinkVisibility,
  type MergeSide,
  type MyCustomisation,
  type Platform,
  type ProfileCustomisation,
  type ProfileCustomisationPatch,
  type ProfileOwner,
  type Rank,
  type RiotId,
  type SessionClient,
  type Streak,
  SUMMONERS_RIFT_QUEUES,
  type UserSettings,
} from '@towerdive/shared'
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import type { Db } from './index.ts'
import { riotIdKey } from './profiles.ts'
import {
  adminAudit,
  favourites,
  matches,
  matchParticipants,
  oauthAccounts,
  profileCustomisations,
  riotAccounts,
  sessions,
  userRiotLinkHistory,
  userRiotLinks,
  userSettings,
  users,
} from './schema.ts'

/** Sessions live 90 days from last use (sliding). */
export const SESSION_TTL_MS = 90 * 86_400_000
/** A session's expiry slides at most once per hour (one write per hour per device). */
export const SESSION_SLIDE_MS = 60 * 60_000

export type OAuthProfile = {
  provider: AuthProvider
  providerUserId: string
  email: string | null
  emailVerified: boolean
  displayName: string
  avatarUrl: string | null
}

/**
 * The user for a provider identity: the known one, else the user owning another identity with the same **verified**
 * email (decided 2026-12-11), else a new user (null instead when `allowCreate` is false). Name and avatar follow the latest
 * sign-in.
 */
export async function upsertOAuthUser(db: Db, p: OAuthProfile, now?: Date): Promise<string>
export async function upsertOAuthUser(db: Db, p: OAuthProfile, now: Date, allowCreate: boolean): Promise<string | null>
export async function upsertOAuthUser(
  db: Db,
  p: OAuthProfile,
  now = new Date(),
  allowCreate = true,
): Promise<string | null> {
  const email = p.email?.trim().toLowerCase() || null
  return db.transaction(async (tx) => {
    const [known] = await tx
      .select({ userId: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.provider, p.provider), eq(oauthAccounts.providerUserId, p.providerUserId)))
    let userId = known?.userId
    if (userId) {
      await tx
        .update(oauthAccounts)
        .set({ email, emailVerified: p.emailVerified })
        .where(and(eq(oauthAccounts.provider, p.provider), eq(oauthAccounts.providerUserId, p.providerUserId)))
    } else {
      if (email && p.emailVerified) {
        const [same] = await tx
          .select({ userId: oauthAccounts.userId })
          .from(oauthAccounts)
          .where(and(eq(oauthAccounts.email, email), eq(oauthAccounts.emailVerified, true)))
          .limit(1)
        userId = same?.userId
      }
      // Sign-ins paused for new users: a new identity on a known verified email still joins its user.
      if (!userId && !allowCreate) return null
      if (!userId) {
        userId = randomUUID()
        await tx
          .insert(users)
          .values({ id: userId, displayName: p.displayName, avatarUrl: p.avatarUrl, createdAt: now })
      }
      await tx.insert(oauthAccounts).values({
        provider: p.provider,
        providerUserId: p.providerUserId,
        userId,
        email,
        emailVerified: p.emailVerified,
        createdAt: now,
      })
    }
    await tx.update(users).set({ displayName: p.displayName, avatarUrl: p.avatarUrl }).where(eq(users.id, userId))
    return userId
  })
}

/** The user owning this provider identity; null when none (no writes). */
export async function findOAuthUser(db: Db, provider: AuthProvider, providerUserId: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: oauthAccounts.userId })
    .from(oauthAccounts)
    .where(and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerUserId, providerUserId)))
  return row?.userId ?? null
}

// ─── Sessions ───

export async function createSession(db: Db, userId: string, client: SessionClient, now = new Date()) {
  const id = randomUUID()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)
  await db.insert(sessions).values({ id, userId, client, createdAt: now, lastSeenAt: now, expiresAt })
  return { id, expiresAt }
}

/** The live session's user, sliding its expiry (at most hourly). Expired or unknown → null (an expired row is deleted). */
export async function useSession(db: Db, id: string, now = new Date()): Promise<{ userId: string } | null> {
  const [s] = await db.select().from(sessions).where(eq(sessions.id, id))
  if (!s) return null
  if (s.expiresAt.getTime() <= now.getTime()) {
    await db.delete(sessions).where(eq(sessions.id, id))
    return null
  }
  if (now.getTime() - s.lastSeenAt.getTime() >= SESSION_SLIDE_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) })
      .where(eq(sessions.id, id))
  }
  return { userId: s.userId }
}

export async function deleteSession(db: Db, id: string) {
  await db.delete(sessions).where(eq(sessions.id, id))
}

// ─── Riot links ───

/** Makes the user's most recently seen link primary when none is. */
async function promotePrimary(tx: Pick<Db, 'select' | 'update'>, userId: string) {
  const rows = await tx
    .select({ puuid: userRiotLinks.puuid, isPrimary: userRiotLinks.isPrimary })
    .from(userRiotLinks)
    .where(eq(userRiotLinks.userId, userId))
    .orderBy(desc(userRiotLinks.lastSeenAt))
  if (rows.length === 0 || rows.some((r) => r.isPrimary)) return
  await tx
    .update(userRiotLinks)
    .set({ isPrimary: true })
    .where(eq(userRiotLinks.puuid, rows[0]?.puuid ?? ''))
}

/**
 * The desktop app saw `input` in the League client while `userId` was signed in. A puuid has one owner: linking it from
 * another account moves it (latest wins). The user's first link becomes primary.
 */
export async function linkRiotAccount(db: Db, userId: string, input: LinkInput, now = new Date()): Promise<LinkResult> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(userRiotLinks).where(eq(userRiotLinks.puuid, input.puuid))
    const names = {
      platform: input.platform,
      gameName: input.riotId.gameName,
      tagLine: input.riotId.tagLine,
      lastSeenAt: now,
      ...(input.profileIconId !== undefined && { profileIconId: input.profileIconId }),
    }
    let primary: boolean
    if (existing && existing.userId === userId) {
      await tx.update(userRiotLinks).set(names).where(eq(userRiotLinks.puuid, input.puuid))
      primary = existing.isPrimary
    } else {
      if (existing) {
        await tx.delete(userRiotLinks).where(eq(userRiotLinks.puuid, input.puuid))
        await promotePrimary(tx, existing.userId)
      }
      const [hasPrimary] = await tx
        .select({ puuid: userRiotLinks.puuid })
        .from(userRiotLinks)
        .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.isPrimary, true)))
      primary = !hasPrimary
      await tx.insert(userRiotLinks).values({
        puuid: input.puuid,
        userId,
        isPrimary: primary,
        linkedAt: now,
        ...names,
        profileIconId: input.profileIconId ?? null,
      })
    }
    const seen = await tx
      .insert(userRiotLinkHistory)
      .values({ userId, puuid: input.puuid })
      .onConflictDoNothing()
      .returning({ puuid: userRiotLinkHistory.puuid })
    // Can't keep your own linked account as a favourite.
    await tx
      .delete(favourites)
      .where(
        and(
          eq(favourites.userId, userId),
          or(
            and(eq(favourites.platform, input.platform), eq(favourites.riotIdKey, riotIdKey(input.riotId))),
            eq(favourites.puuid, input.puuid),
          ),
        ),
      )
    return { firstTime: seen.length > 0, primary }
  })
}

/** Unlinks one of the user's accounts; the most recently seen remaining link takes over as primary. False = not theirs. */
export async function unlinkRiotAccount(db: Db, userId: string, puuid: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(userRiotLinks)
      .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.puuid, puuid)))
      .returning({ puuid: userRiotLinks.puuid })
    if (gone.length === 0) return false
    await promotePrimary(tx, userId)
    return true
  })
}

/** Picks the primary ("me"). False = not one of the user's links. */
export async function setPrimaryLink(db: Db, userId: string, puuid: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ puuid: userRiotLinks.puuid })
      .from(userRiotLinks)
      .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.puuid, puuid)))
    if (!row) return false
    await tx
      .update(userRiotLinks)
      .set({ isPrimary: false })
      .where(and(eq(userRiotLinks.userId, userId), ne(userRiotLinks.puuid, puuid)))
    await tx.update(userRiotLinks).set({ isPrimary: true }).where(eq(userRiotLinks.puuid, puuid))
    return true
  })
}

// ─── Favourites ───

/** Adds a favourite at the bottom of the order. "self" for own linked accounts; "full" at the cap; an existing one only stays. */
export async function addFavourite(
  db: Db,
  userId: string,
  input: FavouriteInput,
  now = new Date(),
): Promise<'added' | 'exists' | 'full' | 'self'> {
  return db.transaction(async (tx) => {
    const key = riotIdKey(input.riotId)
    const [stored] = await tx
      .select({ puuid: riotAccounts.puuid })
      .from(riotAccounts)
      .where(and(eq(riotAccounts.platform, input.platform), eq(riotAccounts.riotIdKey, key)))
    const links = await tx
      .select({
        platform: userRiotLinks.platform,
        gameName: userRiotLinks.gameName,
        tagLine: userRiotLinks.tagLine,
        puuid: userRiotLinks.puuid,
      })
      .from(userRiotLinks)
      .where(eq(userRiotLinks.userId, userId))
    if (
      links.some(
        (l) =>
          (l.platform === input.platform && riotIdKey({ gameName: l.gameName, tagLine: l.tagLine }) === key) ||
          (stored?.puuid != null && l.puuid === stored.puuid),
      )
    )
      return 'self'
    const rows = await tx
      .select({ platform: favourites.platform, key: favourites.riotIdKey, position: favourites.position })
      .from(favourites)
      .where(eq(favourites.userId, userId))
    if (rows.some((r) => r.platform === input.platform && r.key === key)) return 'exists'
    if (rows.length >= FAVOURITES_CAP) return 'full'
    await tx.insert(favourites).values({
      userId,
      platform: input.platform,
      riotIdKey: key,
      gameName: input.riotId.gameName,
      tagLine: input.riotId.tagLine,
      puuid: stored?.puuid ?? null,
      createdAt: now,
      position: rows.reduce((m, r) => Math.max(m, r.position + 1), 0),
    })
    return 'added'
  })
}

export async function removeFavourite(db: Db, userId: string, input: FavouriteInput): Promise<void> {
  await db
    .delete(favourites)
    .where(
      and(
        eq(favourites.userId, userId),
        eq(favourites.platform, input.platform),
        eq(favourites.riotIdKey, riotIdKey(input.riotId)),
      ),
    )
}

/** Current run of Summoner's Rift results per puuid from stored games, newest first, remakes and non-SR queues skipped. */
export async function currentStreaks(db: Db, puuids: string[]): Promise<Map<string, Streak>> {
  const out = new Map<string, Streak>()
  if (puuids.length === 0) return out
  const rows = await db
    .select({ puuid: matchParticipants.puuid, win: matchParticipants.win })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(
      and(
        inArray(matchParticipants.puuid, puuids),
        eq(matches.remake, false),
        inArray(matches.queue, [...SUMMONERS_RIFT_QUEUES]),
      ),
    )
    .orderBy(desc(matches.startedAt))
  const done = new Set<string>()
  for (const r of rows) {
    if (!r.puuid || done.has(r.puuid)) continue
    const result = r.win ? 'WIN' : 'LOSS'
    const s = out.get(r.puuid)
    if (!s) out.set(r.puuid, { result, count: 1 })
    else if (s.result === result) s.count++
    else done.add(r.puuid)
  }
  return out
}

const toRank = (r: Rank | null | undefined): AccountRank | null =>
  r ? { tier: r.tier, division: r.division, lp: r.lp } : null

/**
 * The user's favourites in manual order, each with its display row and the towerdive link it matches (by puuid, or by
 * platform + Riot ID since LCU puuids differ from scraped/API ones), if any. `streaks` false skips the streak query.
 */
async function favouriteRows(db: Db, userId: string, streaks = true) {
  const favs = await db
    .select()
    .from(favourites)
    .where(eq(favourites.userId, userId))
    .orderBy(asc(favourites.position), asc(favourites.riotIdKey))
  if (favs.length === 0) return []
  // Stored profile by puuid (survives a Riot ID change) or by platform + Riot ID (stored after the favourite).
  const puuids = favs.flatMap((f) => (f.puuid ? [f.puuid] : []))
  const keys = favs.map((f) => f.riotIdKey)
  const [accounts, links] = await Promise.all([
    db
      .select()
      .from(riotAccounts)
      .where(
        or(puuids.length ? inArray(riotAccounts.puuid, puuids) : sql`false`, inArray(riotAccounts.riotIdKey, keys)),
      ),
    db
      .select({
        puuid: userRiotLinks.puuid,
        platform: userRiotLinks.platform,
        key: linkRiotIdKey,
        shareStatus: userRiotLinks.shareStatus,
      })
      .from(userRiotLinks)
      .where(or(puuids.length ? inArray(userRiotLinks.puuid, puuids) : sql`false`, inArray(linkRiotIdKey, keys))),
  ])
  const byPuuid = new Map(accounts.map((a) => [a.puuid, a]))
  const byKey = new Map(accounts.map((a) => [`${a.platform}:${a.riotIdKey}`, a]))
  const matched = favs.map((f) => (f.puuid && byPuuid.get(f.puuid)) || byKey.get(`${f.platform}:${f.riotIdKey}`))
  const linkOf = (f: (typeof favs)[number], a: (typeof matched)[number]) =>
    links.find((l) => (f.puuid != null && l.puuid === f.puuid) || (a && l.puuid === a.puuid)) ??
    links.find((l) => l.platform === f.platform && l.key === (a ? a.riotIdKey : f.riotIdKey))
  const runs = streaks
    ? await currentStreaks(
        db,
        matched.flatMap((a) => (a ? [a.puuid] : [])),
      )
    : new Map<string, Streak>()
  return favs.map((f, i) => {
    const a = matched[i]
    const link = linkOf(f, a)
    const fav: Favourite = {
      riotId: a ? { gameName: a.gameName, tagLine: a.tagLine } : { gameName: f.gameName, tagLine: f.tagLine },
      platform: f.platform,
      profileIconId: a?.profileIconId ?? null,
      rank: toRank(a?.rank),
      streak: (a && runs.get(a.puuid)) ?? null,
      addedAt: f.createdAt.toISOString(),
      towerdive: !!link,
    }
    return { fav, rowKey: f.riotIdKey, link: link ?? null }
  })
}

export async function listFavourites(db: Db, userId: string): Promise<Favourite[]> {
  return (await favouriteRows(db, userId)).map((r) => r.fav)
}

/**
 * Presence lookup (`GET /me/favourites/presence`): favourite key (`favouriteKey`) → the linked puuid whose presence to
 * read, or null (not a towerdive user, or Status off).
 */
export async function favouritePuuids(db: Db, userId: string): Promise<Map<string, string | null>> {
  const rows = await favouriteRows(db, userId, false)
  return new Map(rows.map((r) => [favouriteKey(r.fav), r.link?.shareStatus ? r.link.puuid : null]))
}

/**
 * `PUT /me/favourites/order`: `order` (keys as `favouriteKey` gives them) must be exactly the current set, else
 * "mismatch" and nothing changes.
 */
export async function setFavouriteOrder(db: Db, userId: string, order: FavouriteInput[]): Promise<'ok' | 'mismatch'> {
  const rows = await favouriteRows(db, userId, false)
  const want = order.map(favouriteKey)
  const byKey = new Map(rows.map((r) => [favouriteKey(r.fav), r]))
  if (want.length !== rows.length || new Set(want).size !== want.length || want.some((k) => !byKey.has(k)))
    return 'mismatch'
  await db.transaction(async (tx) => {
    for (const [i, k] of want.entries()) {
      const r = byKey.get(k)
      if (!r) continue
      await tx
        .update(favourites)
        .set({ position: i })
        .where(
          and(
            eq(favourites.userId, userId),
            eq(favourites.platform, r.fav.platform),
            eq(favourites.riotIdKey, r.rowKey),
          ),
        )
    }
  })
  return 'ok'
}

// ─── Settings ───

export async function getSettings(db: Db, userId: string): Promise<UserSettings> {
  const [row] = await db.select({ data: userSettings.data }).from(userSettings).where(eq(userSettings.userId, userId))
  return row?.data ?? {}
}

/** Merges a validated partial into the stored settings (shallow: each key replaces). */
export async function patchSettings(
  db: Db,
  userId: string,
  patch: UserSettings,
  now = new Date(),
): Promise<UserSettings> {
  const [row] = await db
    .insert(userSettings)
    .values({ userId, data: patch, updatedAt: now })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { data: sql`${userSettings.data} || ${JSON.stringify(patch)}::jsonb`, updatedAt: now },
    })
    .returning({ data: userSettings.data })
  return row?.data ?? patch
}

// ─── Account ───

/**
 * `user_riot_links.puuid` is the League client's UUID, whereas `riot_accounts.puuid` is op.gg's / Riot API's
 * key-encrypted puuid — so they match by puuid OR by platform + lowercased Riot ID.
 */
const linkRiotIdKey = sql`lower(${userRiotLinks.gameName} || '#' || ${userRiotLinks.tagLine})`
const linkMatchesAccount = () =>
  or(
    eq(riotAccounts.puuid, userRiotLinks.puuid),
    and(eq(riotAccounts.platform, userRiotLinks.platform), eq(riotAccounts.riotIdKey, linkRiotIdKey)),
  )

/** Deduplicates a `user_riot_links` left-join by link puuid (preferring an exact puuid match on a rare collision). */
function dedupeLinkRows<A extends { puuid: string } | null>(
  rows: { link: typeof userRiotLinks.$inferSelect; account: A }[],
) {
  const byLink = new Map<string, { link: typeof userRiotLinks.$inferSelect; account: A }>()
  for (const r of rows) {
    const prev = byLink.get(r.link.puuid)
    if (!prev || (r.account && r.account.puuid === r.link.puuid)) byLink.set(r.link.puuid, r)
  }
  return [...byLink.values()]
}

export async function listLinks(db: Db, userId: string): Promise<LinkedAccount[]> {
  const rows = dedupeLinkRows(
    await db
      .select({ link: userRiotLinks, account: riotAccounts })
      .from(userRiotLinks)
      .leftJoin(riotAccounts, linkMatchesAccount())
      .where(eq(userRiotLinks.userId, userId))
      .orderBy(desc(userRiotLinks.lastSeenAt)),
  )
  // Stored games are keyed by the stored account's puuid (LCU puuids can differ).
  const puuids = rows.flatMap((r) => (r.account ? [r.account.puuid] : []))
  const [streaks, lasts, looks] = await Promise.all([
    currentStreaks(db, puuids),
    lastGames(db, puuids),
    db.select().from(profileCustomisations).where(eq(profileCustomisations.userId, userId)),
  ])
  return rows.map(({ link: l, account: a }) => ({
    puuid: l.puuid,
    riotId: { gameName: l.gameName, tagLine: l.tagLine },
    platform: l.platform as Platform,
    profileIconId: a?.profileIconId ?? l.profileIconId ?? null,
    rank: toRank(a?.rank),
    primary: l.isPrimary,
    linkedAt: l.linkedAt.toISOString(),
    lastSeenAt: l.lastSeenAt.toISOString(),
    showLook: l.showLook,
    customisation: toMyLook(looks.find((r) => r.puuid === l.puuid)),
    listAsAlt: l.listAsAlt,
    streak: (a && streaks.get(a.puuid)) ?? null,
    lastGame: (a && lasts.get(a.puuid)) ?? null,
    shareStatus: l.shareStatus,
  }))
}

/** Newest stored non-remake game per puuid, any queue. */
async function lastGames(db: Db, puuids: string[]): Promise<Map<string, NonNullable<LinkedAccount['lastGame']>>> {
  const out = new Map<string, NonNullable<LinkedAccount['lastGame']>>()
  if (puuids.length === 0) return out
  const rows = await db
    .selectDistinctOn([matchParticipants.puuid], {
      puuid: matchParticipants.puuid,
      matchId: matches.id,
      queue: matches.queue,
      championName: matchParticipants.championName,
      championId: matchParticipants.championId,
      win: matchParticipants.win,
      startedAt: matches.startedAt,
      durationSec: matches.durationSec,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(inArray(matchParticipants.puuid, puuids), eq(matches.remake, false)))
    .orderBy(matchParticipants.puuid, desc(matches.startedAt))
  for (const r of rows) {
    if (!r.puuid) continue
    out.set(r.puuid, {
      matchId: r.matchId,
      queue: r.queue,
      championName: r.championName,
      championId: r.championId,
      result: r.win ? 'WIN' : 'LOSS',
      endedAt: new Date(r.startedAt.getTime() + r.durationSec * 1000).toISOString(),
    })
  }
  return out
}

/** `GET /me`; null when the user is gone. `isAdmin` comes from `ADMIN_USER_IDS` (the api knows it, the db doesn't). */
export async function getAccount(db: Db, userId: string, isAdmin = false): Promise<Account | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  if (!user) return null
  const [providers, linked, favs] = await Promise.all([
    db
      .select({ provider: oauthAccounts.provider, email: oauthAccounts.email, createdAt: oauthAccounts.createdAt })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, userId))
      .orderBy(asc(oauthAccounts.createdAt), asc(oauthAccounts.provider)),
    listLinks(db, userId),
    listFavourites(db, userId),
  ])
  return {
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    providers: [...new Set(providers.map((p) => p.provider))],
    signIns: providers.map((p) => ({
      provider: p.provider,
      handle: p.email,
      connectedAt: p.createdAt.toISOString(),
    })),
    linked,
    primary: linked.find((l) => l.primary) ?? null,
    favourites: favs,
    isAdmin,
    id: user.id,
  }
}

/** Deletes the user and everything hanging off it (sessions, identities, links, favourites, settings; FK cascade). */
export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId))
}

// ─── Connect / disconnect / merge (SPEC §4) ───

/**
 * Connects a provider identity to the signed-in user, whatever its email. `attached` = new identity, now theirs;
 * `same` = already theirs (no-op); otherwise the other user owning it (the caller offers a merge).
 */
export async function attachOAuthIdentity(
  db: Db,
  userId: string,
  p: OAuthProfile,
  now = new Date(),
): Promise<'attached' | 'same' | { otherUserId: string }> {
  const email = p.email?.trim().toLowerCase() || null
  return db.transaction(async (tx) => {
    const [known] = await tx
      .select({ userId: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.provider, p.provider), eq(oauthAccounts.providerUserId, p.providerUserId)))
    if (known) return known.userId === userId ? 'same' : { otherUserId: known.userId }
    await tx.insert(oauthAccounts).values({
      provider: p.provider,
      providerUserId: p.providerUserId,
      userId,
      email,
      emailVerified: p.emailVerified,
      createdAt: now,
    })
    return 'attached'
  })
}

/** Disconnects every identity of `provider` from the user. `last` = refused, it would leave no sign-in. */
export async function removeOAuthIdentity(
  db: Db,
  userId: string,
  provider: AuthProvider,
): Promise<'removed' | 'last' | 'none'> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ provider: oauthAccounts.provider })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, userId))
    const mine = rows.filter((r) => r.provider === provider).length
    if (mine === 0) return 'none'
    if (mine === rows.length) return 'last'
    await tx.delete(oauthAccounts).where(and(eq(oauthAccounts.userId, userId), eq(oauthAccounts.provider, provider)))
    return 'removed'
  })
}

/** One side of the merge dialog; null when the user is gone. */
export async function mergeSide(db: Db, userId: string): Promise<MergeSide | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  if (!user) return null
  const [ids, links, favs] = await Promise.all([
    db
      .select({ provider: oauthAccounts.provider })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, userId))
      .orderBy(asc(oauthAccounts.createdAt)),
    db.select({ n: sql<number>`count(*)::int` }).from(userRiotLinks).where(eq(userRiotLinks.userId, userId)),
    db.select({ n: sql<number>`count(*)::int` }).from(favourites).where(eq(favourites.userId, userId)),
  ])
  return {
    displayName: user.displayName,
    providers: [...new Set(ids.map((i) => i.provider))],
    createdAt: user.createdAt.toISOString(),
    links: links[0]?.n ?? 0,
    favourites: favs[0]?.n ?? 0,
  }
}

/**
 * Merges `fromId` into `intoId` in one transaction: identities, Riot links (+ history) and favourites move (`intoId`'s
 * order, then `fromId`'s appended, deduped, capped); `intoId`'s settings keys win, `fromId`'s fill gaps; each account's look moves with
 * it (`intoId`'s wins on a clash); `intoId`'s
 * primary link stays (else `fromId`'s). Then `fromId` is deleted (its sessions with it) and the merge is audit-logged
 * with `intoId` as actor. False when either user is gone or they're the same.
 */
export async function mergeUsers(db: Db, intoId: string, fromId: string, now = new Date()): Promise<boolean> {
  if (intoId === fromId) return false
  return db.transaction(async (tx) => {
    const both = await tx
      .select()
      .from(users)
      .where(inArray(users.id, [intoId, fromId]))
    const from = both.find((u) => u.id === fromId)
    if (both.length !== 2 || !from) return false

    await tx.update(oauthAccounts).set({ userId: intoId }).where(eq(oauthAccounts.userId, fromId))

    const [intoPrimary] = await tx
      .select({ puuid: userRiotLinks.puuid })
      .from(userRiotLinks)
      .where(and(eq(userRiotLinks.userId, intoId), eq(userRiotLinks.isPrimary, true)))
    await tx
      .update(userRiotLinks)
      .set({ userId: intoId, ...(intoPrimary && { isPrimary: false }) })
      .where(eq(userRiotLinks.userId, fromId))
    await promotePrimary(tx, intoId)
    const history = await tx
      .select({ puuid: userRiotLinkHistory.puuid })
      .from(userRiotLinkHistory)
      .where(eq(userRiotLinkHistory.userId, fromId))
    if (history.length)
      await tx
        .insert(userRiotLinkHistory)
        .values(history.map((h) => ({ userId: intoId, puuid: h.puuid })))
        .onConflictDoNothing()

    // Favourites: into's in order, then from's appended (deduped by platform + Riot ID), dropping own linked accounts, cap 20.
    const ownLinks = await tx
      .select({
        platform: userRiotLinks.platform,
        gameName: userRiotLinks.gameName,
        tagLine: userRiotLinks.tagLine,
        puuid: userRiotLinks.puuid,
      })
      .from(userRiotLinks)
      .where(eq(userRiotLinks.userId, intoId))
    const ownKeys = new Set(
      ownLinks.map((l) => `${l.platform}:${riotIdKey({ gameName: l.gameName, tagLine: l.tagLine })}`),
    )
    const ownPuuids = new Set(ownLinks.map((l) => l.puuid))
    const favs = await tx
      .select()
      .from(favourites)
      .where(inArray(favourites.userId, [intoId, fromId]))
    const byKey = new Map<string, (typeof favs)[number]>()
    const ordered = favs.sort(
      (a, b) =>
        Number(a.userId === fromId) - Number(b.userId === fromId) ||
        a.position - b.position ||
        a.riotIdKey.localeCompare(b.riotIdKey),
    )
    for (const f of ordered) {
      const k = `${f.platform}:${f.riotIdKey}`
      if (ownKeys.has(k) || (f.puuid != null && ownPuuids.has(f.puuid)) || byKey.has(k)) continue
      byKey.set(k, f)
    }
    const kept = [...byKey.values()].slice(0, FAVOURITES_CAP)
    await tx.delete(favourites).where(inArray(favourites.userId, [intoId, fromId]))
    if (kept.length) await tx.insert(favourites).values(kept.map((f, position) => ({ ...f, userId: intoId, position })))

    // Settings: into's keys win (jsonb `||` keeps the right side).
    const settings = await tx
      .select()
      .from(userSettings)
      .where(inArray(userSettings.userId, [intoId, fromId]))
    const sFrom = settings.find((s) => s.userId === fromId)
    if (sFrom) {
      const data = { ...sFrom.data, ...settings.find((s) => s.userId === intoId)?.data }
      await tx
        .insert(userSettings)
        .values({ userId: intoId, data, updatedAt: now })
        .onConflictDoUpdate({ target: userSettings.userId, set: { data, updatedAt: now } })
    }

    // Looks are per account: from's move over, into's wins where both have one for the same puuid.
    const fromLooks = await tx.select().from(profileCustomisations).where(eq(profileCustomisations.userId, fromId))
    if (fromLooks.length)
      await tx
        .insert(profileCustomisations)
        .values(fromLooks.map((l) => ({ ...l, userId: intoId })))
        .onConflictDoNothing()

    await tx.delete(users).where(eq(users.id, fromId))
    await tx.insert(adminAudit).values({
      adminId: intoId,
      action: 'user.merge',
      targetType: 'user',
      targetId: fromId,
      targetLabel: from.displayName,
      details: { new: intoId },
      createdAt: now,
    })
    return true
  })
}

// ─── Profile customisation (SPEC §3.1) ───

type LookRow = typeof profileCustomisations.$inferSelect
const toLook = (r: LookRow | undefined): ProfileCustomisation =>
  r
    ? {
        splash:
          r.splashChampion != null
            ? {
                championId: r.splashChampion,
                skinNum: r.splashSkin ?? 0,
                ...(r.splashFocusY != null && { focusY: r.splashFocusY }),
              }
            : null,
        theme: r.theme,
        favChampions: r.favChampions,
        bio: r.bio,
        textureStrength: r.textureStrength,
      }
    : { ...EMPTY_CUSTOMISATION }

const toMyLook = (r: LookRow | undefined): MyCustomisation => ({
  ...toLook(r),
  savedAt: r?.updatedAt.toISOString() ?? null,
})

/** Applies a validated patch (each field replaces) to one of the user's links; null when the puuid isn't theirs. */
export async function saveCustomisation(
  db: Db,
  userId: string,
  puuid: string,
  patch: ProfileCustomisationPatch,
  now = new Date(),
): Promise<MyCustomisation | null> {
  const mine = and(eq(profileCustomisations.userId, userId), eq(profileCustomisations.puuid, puuid))
  const [[link], [cur]] = await Promise.all([
    db
      .select({ puuid: userRiotLinks.puuid })
      .from(userRiotLinks)
      .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.puuid, puuid))),
    db.select().from(profileCustomisations).where(mine),
  ])
  if (!link) return null
  const next = { ...toLook(cur), ...patch }
  const row = {
    splashChampion: next.splash?.championId ?? null,
    splashSkin: next.splash?.skinNum ?? null,
    splashFocusY: next.splash?.focusY ?? null,
    theme: next.theme,
    favChampions: next.favChampions,
    bio: next.bio,
    textureStrength: next.textureStrength,
    updatedAt: now,
  }
  const [saved] = await db
    .insert(profileCustomisations)
    .values({ userId, puuid, ...row })
    .onConflictDoUpdate({ target: [profileCustomisations.userId, profileCustomisations.puuid], set: row })
    .returning()
  return toMyLook(saved)
}

/** Admin "Clear bio": empties every bio the user saved. Returns the old bios (" / "-joined), null when none. */
export async function clearBio(db: Db, userId: string, now = new Date()): Promise<string | null> {
  const hasBio = and(eq(profileCustomisations.userId, userId), ne(profileCustomisations.bio, ''))
  const old = await db.select({ bio: profileCustomisations.bio }).from(profileCustomisations).where(hasBio)
  if (old.length === 0) return null
  await db.update(profileCustomisations).set({ bio: '', updatedAt: now }).where(hasBio)
  return old.map((o) => o.bio).join(' / ')
}

/** `PUT /me/presence`: the link's Status switch, or null when the puuid isn't linked to this user. */
export async function linkShareStatus(db: Db, userId: string, puuid: string): Promise<boolean | null> {
  const [l] = await db
    .select({ share: userRiotLinks.shareStatus })
    .from(userRiotLinks)
    .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.puuid, puuid)))
  return l ? l.share : null
}

/**
 * The puuid to read public presence for on a profile (`GET /live`): the linked account with this platform + Riot ID,
 * only when its Status is on; null = not a towerdive user, or Status off.
 */
export async function statusPuuid(db: Db, platform: Platform, riotId: RiotId): Promise<string | null> {
  const [l] = await db
    .select({ puuid: userRiotLinks.puuid, share: userRiotLinks.shareStatus })
    .from(userRiotLinks)
    .where(and(eq(userRiotLinks.platform, platform), eq(linkRiotIdKey, riotIdKey(riotId))))
    .orderBy(desc(userRiotLinks.lastSeenAt))
    .limit(1)
  return l?.share ? l.puuid : null
}

/** The Look / List as alt / Status switches on one of the user's links. False = not theirs. */
export async function setLinkVisibility(db: Db, userId: string, puuid: string, v: LinkVisibility): Promise<boolean> {
  const r = await db
    .update(userRiotLinks)
    .set(v)
    .where(and(eq(userRiotLinks.userId, userId), eq(userRiotLinks.puuid, puuid)))
    .returning({ puuid: userRiotLinks.puuid })
  return r.length > 0
}

/**
 * The public `owner` block of a profile: null unless the profile matches a linked account (by puuid, or by platform +
 * Riot ID since LCU puuids differ from scraped/API puuids) and its Look is on. `alts` = the user's other links with
 * "List as alt" on (hidden ones never leave the db).
 */
export async function ownerForPuuid(
  db: Db,
  puuid: string,
  who?: { platform: Platform; riotId: RiotId },
): Promise<ProfileOwner | null> {
  const match = who
    ? or(
        eq(userRiotLinks.puuid, puuid),
        and(eq(userRiotLinks.platform, who.platform), eq(linkRiotIdKey, riotIdKey(who.riotId))),
      )
    : eq(userRiotLinks.puuid, puuid)
  const [link] = await db.select().from(userRiotLinks).where(match).orderBy(desc(userRiotLinks.lastSeenAt)).limit(1)
  if (!link?.showLook) return null
  const [look, rawOthers] = await Promise.all([
    db
      .select()
      .from(profileCustomisations)
      .where(and(eq(profileCustomisations.userId, link.userId), eq(profileCustomisations.puuid, link.puuid))),
    db
      .select({ link: userRiotLinks, account: riotAccounts })
      .from(userRiotLinks)
      .leftJoin(riotAccounts, linkMatchesAccount())
      .where(
        and(
          eq(userRiotLinks.userId, link.userId),
          ne(userRiotLinks.puuid, link.puuid),
          eq(userRiotLinks.listAsAlt, true),
        ),
      )
      .orderBy(desc(userRiotLinks.isPrimary), desc(userRiotLinks.lastSeenAt)),
  ])
  const others = dedupeLinkRows(rawOthers)
  return {
    ...toLook(look[0]),
    alts: others.map(({ link: l, account: a }) => ({
      platform: l.platform as Platform,
      riotId: { gameName: l.gameName, tagLine: l.tagLine },
      profileIconId: a?.profileIconId ?? l.profileIconId ?? null,
      rank: toRank(a?.rank),
    })),
  }
}
