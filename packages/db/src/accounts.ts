// towerdive accounts: OAuth users, sessions, Riot links, favourites, synced settings (SPEC §4).
import { randomUUID } from 'node:crypto'
import {
  type Account,
  type AccountRank,
  type AuthProvider,
  FAVOURITES_CAP,
  type Favourite,
  type FavouriteInput,
  type LinkedAccount,
  type LinkInput,
  type LinkResult,
  type Platform,
  type Rank,
  type SessionClient,
  type Streak,
  type UserSettings,
} from '@towerdive/shared'
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import type { Db } from './index.ts'
import { riotIdKey } from './profiles.ts'
import {
  favourites,
  matches,
  matchParticipants,
  oauthAccounts,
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

/** Adds a favourite (newest first). "full" at the cap; an existing one only stays. */
export async function addFavourite(
  db: Db,
  userId: string,
  input: FavouriteInput,
  now = new Date(),
): Promise<'added' | 'exists' | 'full'> {
  return db.transaction(async (tx) => {
    const key = riotIdKey(input.riotId)
    const rows = await tx
      .select({ platform: favourites.platform, key: favourites.riotIdKey })
      .from(favourites)
      .where(eq(favourites.userId, userId))
    if (rows.some((r) => r.platform === input.platform && r.key === key)) return 'exists'
    if (rows.length >= FAVOURITES_CAP) return 'full'
    const [stored] = await tx
      .select({ puuid: riotAccounts.puuid })
      .from(riotAccounts)
      .where(and(eq(riotAccounts.platform, input.platform), eq(riotAccounts.riotIdKey, key)))
    await tx.insert(favourites).values({
      userId,
      platform: input.platform,
      riotIdKey: key,
      gameName: input.riotId.gameName,
      tagLine: input.riotId.tagLine,
      puuid: stored?.puuid ?? null,
      createdAt: now,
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

/** Current run of results per puuid from stored games, newest first, remakes skipped. */
export async function currentStreaks(db: Db, puuids: string[]): Promise<Map<string, Streak>> {
  const out = new Map<string, Streak>()
  if (puuids.length === 0) return out
  const rows = await db
    .select({ puuid: matchParticipants.puuid, win: matchParticipants.win })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(inArray(matchParticipants.puuid, puuids), eq(matches.remake, false)))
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

export async function listFavourites(db: Db, userId: string): Promise<Favourite[]> {
  const favs = await db
    .select()
    .from(favourites)
    .where(eq(favourites.userId, userId))
    .orderBy(desc(favourites.createdAt), asc(favourites.riotIdKey))
  if (favs.length === 0) return []
  // Stored profile by puuid (survives a Riot ID change) or by platform + Riot ID (stored after the favourite).
  const puuids = favs.flatMap((f) => (f.puuid ? [f.puuid] : []))
  const accounts = await db
    .select()
    .from(riotAccounts)
    .where(
      or(
        puuids.length ? inArray(riotAccounts.puuid, puuids) : sql`false`,
        inArray(
          riotAccounts.riotIdKey,
          favs.map((f) => f.riotIdKey),
        ),
      ),
    )
  const byPuuid = new Map(accounts.map((a) => [a.puuid, a]))
  const byKey = new Map(accounts.map((a) => [`${a.platform}:${a.riotIdKey}`, a]))
  const matched = favs.map((f) => (f.puuid && byPuuid.get(f.puuid)) || byKey.get(`${f.platform}:${f.riotIdKey}`))
  const streaks = await currentStreaks(
    db,
    matched.flatMap((a) => (a ? [a.puuid] : [])),
  )
  return favs.map((f, i) => {
    const a = matched[i]
    return {
      riotId: a ? { gameName: a.gameName, tagLine: a.tagLine } : { gameName: f.gameName, tagLine: f.tagLine },
      platform: f.platform,
      profileIconId: a?.profileIconId ?? null,
      rank: toRank(a?.rank),
      streak: (a && streaks.get(a.puuid)) ?? null,
      addedAt: f.createdAt.toISOString(),
    }
  })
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

export async function listLinks(db: Db, userId: string): Promise<LinkedAccount[]> {
  const rows = await db
    .select({ link: userRiotLinks, account: riotAccounts })
    .from(userRiotLinks)
    .leftJoin(riotAccounts, eq(riotAccounts.puuid, userRiotLinks.puuid))
    .where(eq(userRiotLinks.userId, userId))
    .orderBy(desc(userRiotLinks.lastSeenAt))
  return rows.map(({ link: l, account: a }) => ({
    puuid: l.puuid,
    riotId: { gameName: l.gameName, tagLine: l.tagLine },
    platform: l.platform as Platform,
    profileIconId: a?.profileIconId ?? l.profileIconId ?? null,
    rank: toRank(a?.rank),
    primary: l.isPrimary,
    linkedAt: l.linkedAt.toISOString(),
    lastSeenAt: l.lastSeenAt.toISOString(),
  }))
}

/** `GET /me`; null when the user is gone. `isAdmin` comes from `ADMIN_USER_IDS` (the api knows it, the db doesn't). */
export async function getAccount(db: Db, userId: string, isAdmin = false): Promise<Account | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  if (!user) return null
  const [providers, linked, favs] = await Promise.all([
    db
      .select({ provider: oauthAccounts.provider })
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
