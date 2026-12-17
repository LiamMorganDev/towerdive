// Admin panel store (/admin): user list + detail, audit log, site settings, data figures. Auth checks live in the api.

import { createHash } from 'node:crypto'
import {
  ADMIN_USERS_PAGE_SIZE,
  type AdminDataCounts,
  type AdminUserDetail,
  type AdminUserRow,
  type AdminUsers,
  type AdminUsersQuery,
  type AuditAction,
  type AuditDetails,
  type AuditPage,
  type AuditRow,
  type AuditTargetType,
  type AuthProvider,
  type Platform,
  type SessionClient,
  SITE_SETTINGS_DEFAULTS,
  type SiteSettings,
  type SiteSettingsPatch,
} from '@towerdive/shared'
import { and, asc, count, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm'
import { listLinks } from './accounts.ts'
import type { Db } from './index.ts'
import {
  adminAudit,
  favourites,
  matches,
  mergedBuilds,
  oauthAccounts,
  profileCustomisations,
  riotAccounts,
  sessions,
  siteSettings,
  tierStats,
  userRiotLinks,
  userSettings,
  users,
} from './schema.ts'
import { listAdminUserSquads } from './squads.ts'

const DAY_MS = 86_400_000
/** Audit rows older than this are pruned (the panel says "Kept for 1 year"). */
export const AUDIT_KEEP_MS = 365 * DAY_MS

const iso = (d: Date | string) => new Date(d).toISOString()
const isoOrNull = (d: Date | string | null) => (d ? iso(d) : null)
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

// ─── Users ───

/** Qualified on purpose: drizzle renders `${users.id}` as a bare "id" in a one-table select, which a subquery on
 * `sessions` would read as its own `id`. */
const uid = sql`"users"."id"`

/** Escapes LIKE wildcards so `q` matches literally. */
const likeArg = (q: string) => `%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`

export async function countUsers(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(users)
  return r?.n ?? 0
}

export async function countNewUsers(db: Db, now = new Date()): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(users)
    .where(gte(users.createdAt, new Date(now.getTime() - 7 * DAY_MS)))
  return r?.n ?? 0
}

/** `GET /admin/users`: 50 per page. `adminIds` = `ADMIN_USER_IDS` (sets `isAdmin`). */
export async function listAdminUsers(
  db: Db,
  query: AdminUsersQuery,
  adminIds: readonly string[],
  now = new Date(),
): Promise<AdminUsers> {
  const q = query.q?.trim()
  const match: SQL | undefined = q
    ? sql`(lower(${users.displayName}) like ${likeArg(q)}
        or exists (select 1 from ${oauthAccounts} o where o.user_id = ${uid} and o.email like ${likeArg(q)})
        or exists (select 1 from ${userRiotLinks} l where l.user_id = ${uid}
          and lower(l.game_name || '#' || l.tag_line) like ${likeArg(q)}))`
    : undefined
  const lastActive = sql<Date | null>`(select max(s.last_seen_at) from ${sessions} s where s.user_id = ${uid})`
  // Whitelisted expressions only; `dir` is one of two enum values. Ties fall back to id so pages are stable.
  const sortKey: Record<AdminUsersQuery['sort'], SQL> = {
    joined: sql`${users.createdAt}`,
    active: lastActive,
    name: sql`lower(${users.displayName})`,
    links: sql`(select count(*) from ${userRiotLinks} l where l.user_id = ${uid})`,
    favs: sql`(select count(*) from ${favourites} f where f.user_id = ${uid})`,
    sessions: sql`(select count(*) from ${sessions} s where s.user_id = ${uid})`,
  }
  const dir = query.dir ?? (query.sort === 'name' ? 'asc' : 'desc')
  const order = [
    sql`${sortKey[query.sort]} ${dir === 'asc' ? sql.raw('asc') : sql.raw('desc')} nulls last`,
    asc(users.id),
  ]
  const [rows, [total], newThisWeek] = await Promise.all([
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        createdAt: users.createdAt,
        lastActiveAt: lastActive,
        providers: sql<AuthProvider[] | null>`(select array_agg(distinct o.provider order by o.provider)
          from ${oauthAccounts} o where o.user_id = ${uid})`,
        email: sql<string | null>`(select o.email from ${oauthAccounts} o
          where o.user_id = ${uid} and o.email is not null order by o.created_at limit 1)`,
        primary: sql<{ gameName: string; tagLine: string; platform: Platform } | null>`(select json_build_object(
          'gameName', l.game_name, 'tagLine', l.tag_line, 'platform', l.platform)
          from ${userRiotLinks} l where l.user_id = ${uid} and l.is_primary limit 1)`,
        links: sql<number>`(select count(*)::int from ${userRiotLinks} l where l.user_id = ${uid})`,
        favourites: sql<number>`(select count(*)::int from ${favourites} f where f.user_id = ${uid})`,
        sessions: sql<number>`(select count(*)::int from ${sessions} s where s.user_id = ${uid})`,
      })
      .from(users)
      .where(match)
      .orderBy(...order)
      .limit(ADMIN_USERS_PAGE_SIZE)
      .offset((query.page - 1) * ADMIN_USERS_PAGE_SIZE),
    db.select({ n: count() }).from(users).where(match),
    countNewUsers(db, now),
  ])
  return {
    total: total?.n ?? 0,
    newThisWeek,
    rows: rows.map(
      (r): AdminUserRow => ({
        id: r.id,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
        isAdmin: adminIds.includes(r.id),
        providers: r.providers ?? [],
        email: r.email,
        primary: r.primary
          ? { riotId: { gameName: r.primary.gameName, tagLine: r.primary.tagLine }, platform: r.primary.platform }
          : null,
        links: r.links,
        favourites: r.favourites,
        sessions: r.sessions,
        createdAt: iso(r.createdAt),
        lastActiveAt: isoOrNull(r.lastActiveAt),
      }),
    ),
  }
}

/** Sign-ups per UTC day for the last `days` days (oldest first, ending today; empty days = 0). */
export async function signupsPerDay(db: Db, days = 30, now = new Date()): Promise<{ date: string; count: number }[]> {
  const today = Date.parse(utcDay(now.getTime()))
  const from = new Date(today - (days - 1) * DAY_MS)
  const rows = await db
    .select({ date: sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, n: count() })
    .from(users)
    .where(gte(users.createdAt, from))
    .groupBy(sql`1`)
  const by = new Map(rows.map((r) => [r.date, r.n]))
  return Array.from({ length: days }, (_, i) => {
    const date = utcDay(from.getTime() + i * DAY_MS)
    return { date, count: by.get(date) ?? 0 }
  })
}

/** `GET /admin/users/:id`; null when the user is gone. */
export async function getAdminUser(
  db: Db,
  userId: string,
  adminIds: readonly string[],
): Promise<AdminUserDetail | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  if (!user) return null
  const [identities, links, sess, [favs], [settings], audit, looks, userSquads] = await Promise.all([
    db
      .select({ provider: oauthAccounts.provider, email: oauthAccounts.email, createdAt: oauthAccounts.createdAt })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, userId))
      .orderBy(asc(oauthAccounts.createdAt), asc(oauthAccounts.provider)),
    listLinks(db, userId),
    db
      .select({
        id: sessions.id,
        client: sessions.client,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
      })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.lastSeenAt)),
    db.select({ n: count() }).from(favourites).where(eq(favourites.userId, userId)),
    db.select({ n: count() }).from(userSettings).where(eq(userSettings.userId, userId)),
    listAudit(db, { limit: 50, target: userId }),
    db
      .select({ bio: profileCustomisations.bio })
      .from(profileCustomisations)
      .where(eq(profileCustomisations.userId, userId)),
    listAdminUserSquads(db, userId),
  ])
  return {
    user: {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      isAdmin: adminIds.includes(user.id),
      createdAt: iso(user.createdAt),
      lastActiveAt: isoOrNull(sess[0]?.lastSeenAt ?? null),
    },
    identities: identities.map((i) => ({ ...i, createdAt: iso(i.createdAt) })),
    links,
    sessions: sess.map((s) => ({
      key: sessionKey(s.id),
      client: s.client,
      createdAt: iso(s.createdAt),
      lastSeenAt: iso(s.lastSeenAt),
    })),
    counts: {
      sessions: sess.length,
      signIns: identities.length,
      links: links.length,
      favourites: favs?.n ?? 0,
      hasSettings: (settings?.n ?? 0) > 0,
    },
    bio: looks
      .map((l) => l.bio)
      .filter(Boolean)
      .join(' / '),
    squads: userSquads,
    audit: audit.rows,
  }
}

/** "Sign out everywhere": deletes every session of the user. Returns how many went. */
export async function deleteUserSessions(db: Db, userId: string): Promise<number> {
  const gone = await db.delete(sessions).where(eq(sessions.userId, userId)).returning({ id: sessions.id })
  return gone.length
}

/** The admin-facing handle of a session: its id never leaves the api (the JWT carries it). */
export const sessionKey = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16)

/** Signs one session out by its `sessionKey`. Returns its client, or null when the user has no such session. */
export async function deleteUserSession(db: Db, userId: string, key: string): Promise<SessionClient | null> {
  const mine = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId))
  const hit = mine.find((s) => sessionKey(s.id) === key)
  if (!hit) return null
  const [gone] = await db.delete(sessions).where(eq(sessions.id, hit.id)).returning({ client: sessions.client })
  return gone?.client ?? null
}

// ─── Audit ───

export type AuditInput = {
  adminId: string
  action: AuditAction
  targetType: AuditTargetType
  targetId: string
  targetLabel: string
  details?: AuditDetails
}

export async function insertAudit(db: Db, a: AuditInput, now = new Date()): Promise<number> {
  const [row] = await db
    .insert(adminAudit)
    .values({ ...a, details: a.details ?? {}, createdAt: now })
    .returning({ id: adminAudit.id })
  return row?.id ?? 0
}

/** Newest first; `before` = an audit id (exclusive), `target` = a target id. */
export async function listAudit(
  db: Db,
  opts: { before?: number | undefined; limit: number; target?: string | undefined },
): Promise<AuditPage> {
  const rows = await db
    .select({ a: adminAudit, adminName: users.displayName })
    .from(adminAudit)
    .leftJoin(users, eq(users.id, adminAudit.adminId))
    .where(
      and(
        opts.before ? lt(adminAudit.id, opts.before) : undefined,
        opts.target ? eq(adminAudit.targetId, opts.target) : undefined,
      ),
    )
    .orderBy(desc(adminAudit.id))
    .limit(opts.limit + 1)
  const page = rows.slice(0, opts.limit)
  return {
    rows: page.map(({ a, adminName }): AuditRow => ({ ...a, adminName, createdAt: iso(a.createdAt) })),
    nextBefore: rows.length > opts.limit ? (page.at(-1)?.a.id ?? null) : null,
  }
}

/** Deletes audit rows older than a year (worker, daily). Returns how many went. */
export async function pruneAudit(db: Db, now = new Date()): Promise<number> {
  const gone = await db
    .delete(adminAudit)
    .where(lt(adminAudit.createdAt, new Date(now.getTime() - AUDIT_KEEP_MS)))
    .returning({ id: adminAudit.id })
  return gone.length
}

// ─── Site settings ───

/** Stored settings over the defaults, so a key added later still has a value. */
const withDefaults = (d: SiteSettingsPatch | undefined, base = SITE_SETTINGS_DEFAULTS): SiteSettings => ({
  banner: d?.banner ?? base.banner,
  maintenance: d?.maintenance ?? base.maintenance,
  signIns: d?.signIns ?? base.signIns,
  sources: { ...base.sources, ...d?.sources },
})

export async function getSiteSettings(db: Db): Promise<SiteSettings> {
  const [row] = await db.select({ data: siteSettings.data }).from(siteSettings).where(eq(siteSettings.id, 1))
  return withDefaults(row?.data)
}

const PANELS = {
  banner: ['settings.banner', 'Announcement banner'],
  maintenance: ['settings.maintenance', 'Maintenance mode'],
  signIns: ['settings.sign_ins', 'Sign-ins'],
  sources: ['settings.sources', 'Data sources'],
} as const

/** One audit row (old → new) per patched panel whose value actually changed. */
export function settingsAuditInputs(
  patch: SiteSettingsPatch,
  old: SiteSettings,
  next: SiteSettings,
  adminId: string,
  undo = false,
): AuditInput[] {
  return (Object.keys(patch) as (keyof typeof PANELS)[])
    .filter((k) => JSON.stringify(old[k]) !== JSON.stringify(next[k]))
    .map((k) => ({
      adminId,
      action: PANELS[k][0],
      targetType: 'settings' as const,
      targetId: k,
      targetLabel: PANELS[k][1],
      details: { old: old[k], new: next[k], ...(undo && { undo }) },
    }))
}

/**
 * Replaces the patched top-level keys (one panel each) and writes their audit rows in the same transaction.
 * Returns old and new (the Undo button re-saves `old`).
 */
export async function patchSiteSettings(
  db: Db,
  patch: SiteSettingsPatch,
  adminId: string,
  now = new Date(),
  undo = false,
): Promise<{ old: SiteSettings; new: SiteSettings }> {
  return db.transaction(async (tx) => {
    await tx
      .insert(siteSettings)
      .values({ id: 1, data: SITE_SETTINGS_DEFAULTS, updatedAt: now, updatedBy: null })
      .onConflictDoNothing()
    const [row] = await tx.select().from(siteSettings).where(eq(siteSettings.id, 1)).for('update')
    const old = withDefaults(row?.data)
    const next = withDefaults(patch, old)
    await tx.update(siteSettings).set({ data: next, updatedAt: now, updatedBy: adminId }).where(eq(siteSettings.id, 1))
    const rows = settingsAuditInputs(patch, old, next, adminId, undo)
    if (rows.length)
      await tx.insert(adminAudit).values(rows.map((r) => ({ ...r, details: r.details ?? {}, createdAt: now })))
    return { old, new: next }
  })
}

// ─── Data figures (System) ───

export async function dataCounts(db: Db): Promise<AdminDataCounts> {
  const [[profiles], [matchRows], [newest], [tierRows], [size]] = await Promise.all([
    db.select({ n: count() }).from(riotAccounts),
    db.select({ n: count() }).from(matches),
    db
      .select({ patch: mergedBuilds.patch })
      .from(mergedBuilds)
      .groupBy(mergedBuilds.patch)
      .orderBy(sql`string_to_array(${mergedBuilds.patch}, '.')::int[] desc`)
      .limit(1),
    db.select({ n: count() }).from(tierStats),
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`),
  ])
  const patch = newest?.patch ?? null
  const [builds] = patch
    ? await db.select({ n: count() }).from(mergedBuilds).where(eq(mergedBuilds.patch, patch))
    : [{ n: 0 }]
  return {
    profiles: profiles?.n ?? 0,
    matches: matchRows?.n ?? 0,
    builds: { patch, count: builds?.n ?? 0 },
    tierRows: tierRows?.n ?? 0,
    dbBytes: Number(size?.bytes ?? 0),
  }
}

/** Postgres check: runs `select 1` and returns the database size in bytes (throws when unreachable). */
export async function pingDb(db: Db): Promise<number> {
  const [r] = await db.execute<{ bytes: string }>(sql`select 1, pg_database_size(current_database())::text as bytes`)
  return Number(r?.bytes ?? 0)
}
