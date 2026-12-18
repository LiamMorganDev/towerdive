import { randomUUID } from 'node:crypto'
import {
  type AdminSquadAddMember,
  type AdminSquadDetail,
  type AdminSquadPatch,
  type AdminSquadRow,
  type AdminSquads,
  type AdminUserSquad,
  type AuthProvider,
  type MySquads,
  type Platform,
  type ProfileSquad,
  type RiotId,
  SQUAD_MEMBERS_MAX,
  SQUAD_MEMBERS_MIN,
  SQUADS_CAP,
  type Squad,
  type SquadFilters,
  type SquadIcon,
  type SquadInput,
  type SquadMember,
  type SquadPatch,
  type SquadSuggestion,
  type SquadSummary,
  slugify,
  squadMemberSlug,
  squadRiotIdKey,
} from '@towerdive/shared'
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { type EncounterRow, encounters } from './encounters.ts'
import type { Db } from './index.ts'
import {
  adminAudit,
  matches,
  matchParticipants,
  oauthAccounts,
  riotAccounts,
  squadMembers,
  squads,
  userRiotLinks,
  users,
} from './schema.ts'
import { type SquadMatchRow, squadStats } from './squad-stats.ts'

const DEFAULT_FILTERS: SquadFilters = { with: [], exact: false, q: 'ALL', season: 'all' }
/** The owner's default preset (queue / season / lineup size), so hub, nav and profile rows match the squad page. */
const presetFilters = (s: Squad): SquadFilters => {
  // Same as the page's squadDefaults: capped at the squad size; 2 (or unset) = 2+.
  const min = s.defaultMin ? Math.min(s.defaultMin, s.members.length) : undefined
  return {
    ...DEFAULT_FILTERS,
    q: s.defaultQueue ?? 'ALL',
    season: s.defaultSeason ?? 'all',
    ...(min && min > SQUAD_MEMBERS_MIN && { min }),
  }
}
const iso = (d: Date | string) => new Date(d).toISOString()
const likeArg = (q: string) => `%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; cause?: { code?: unknown } }
  return e.code === '23505' || e.cause?.code === '23505'
}

type SquadRow = typeof squads.$inferSelect

export type HydratedSquad = {
  squad: Squad
  /** Per-member `riotIdKey` → newest `riot_accounts.refreshedAt` ISO string, or null if unstored. */
  memberRefreshedAt: Record<string, string | null>
}

async function hydrateSquads(db: Db, rows: SquadRow[]): Promise<HydratedSquad[]> {
  if (rows.length === 0) return []
  const squadIds = rows.map((r) => r.id)
  const ownerIds = [...new Set(rows.map((r) => r.ownerId))]

  const [memberRows, ownerRows, ownerPrimaryLinks] = await Promise.all([
    db.select().from(squadMembers).where(inArray(squadMembers.squadId, squadIds)),
    db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, ownerIds)),
    db
      .select({
        userId: userRiotLinks.userId,
        puuid: userRiotLinks.puuid,
        profileIconId: userRiotLinks.profileIconId,
      })
      .from(userRiotLinks)
      .where(and(inArray(userRiotLinks.userId, ownerIds), eq(userRiotLinks.isPrimary, true))),
  ])

  const ownerNameById = new Map(ownerRows.map((u) => [u.id, u.displayName]))

  // Gather all riot accounts needed for members + owner primary links
  const allPuuids = new Set<string>()
  const keysByPlatform = new Map<Platform, Set<string>>()
  for (const m of memberRows) {
    if (m.puuid) allPuuids.add(m.puuid)
    const set = keysByPlatform.get(m.platform) ?? new Set<string>()
    set.add(m.riotIdKey)
    keysByPlatform.set(m.platform, set)
  }
  for (const l of ownerPrimaryLinks) allPuuids.add(l.puuid)

  const accountClauses = []
  if (allPuuids.size > 0) accountClauses.push(inArray(riotAccounts.puuid, [...allPuuids]))
  for (const [platform, keys] of keysByPlatform) {
    accountClauses.push(and(eq(riotAccounts.platform, platform), inArray(riotAccounts.riotIdKey, [...keys])))
  }

  const storedAccounts =
    accountClauses.length > 0
      ? await db
          .select({
            puuid: riotAccounts.puuid,
            platform: riotAccounts.platform,
            riotIdKey: riotAccounts.riotIdKey,
            profileIconId: riotAccounts.profileIconId,
            refreshedAt: riotAccounts.refreshedAt,
          })
          .from(riotAccounts)
          .where(accountClauses.length === 1 ? accountClauses[0] : or(...accountClauses))
      : []

  const acctByPuuid = new Map(storedAccounts.map((a) => [a.puuid, a]))
  const acctByPlatformKey = new Map(storedAccounts.map((a) => [`${a.platform}:${a.riotIdKey}`, a]))

  const ownerIconById = new Map<string, number | null>()
  for (const l of ownerPrimaryLinks) {
    const stored = acctByPuuid.get(l.puuid)
    ownerIconById.set(l.userId, stored?.profileIconId ?? l.profileIconId ?? null)
  }

  const membersBySquad = new Map<string, typeof memberRows>()
  for (const m of memberRows) {
    const list = membersBySquad.get(m.squadId) ?? []
    list.push(m)
    membersBySquad.set(m.squadId, list)
  }

  return rows.map((r) => {
    const ms = (membersBySquad.get(r.id) ?? []).sort(
      (a, b) => a.addedAt.getTime() - b.addedAt.getTime() || a.riotIdKey.localeCompare(b.riotIdKey),
    )
    const memberRefreshedAt: Record<string, string | null> = {}
    const members: SquadMember[] = ms.map((m) => {
      const acct =
        (m.puuid ? acctByPuuid.get(m.puuid) : undefined) ?? acctByPlatformKey.get(`${m.platform}:${m.riotIdKey}`)
      memberRefreshedAt[m.riotIdKey] = acct ? iso(acct.refreshedAt) : null
      return {
        riotIdKey: m.riotIdKey,
        slug: squadMemberSlug(m.gameName, m.tagLine),
        gameName: m.gameName,
        tagLine: m.tagLine,
        puuid: m.puuid ?? acct?.puuid ?? null,
        role: m.role,
        profileIconId: acct?.profileIconId ?? null,
        addedAt: iso(m.addedAt),
      }
    })
    const icon: SquadIcon | null =
      r.iconType && r.iconValue
        ? { type: r.iconType, value: r.iconValue }
        : r.iconId !== null
          ? { type: 'profile', value: String(r.iconId) }
          : null
    const fallbackProfileIconId =
      ownerIconById.get(r.ownerId) ?? members.find((m) => m.profileIconId !== null)?.profileIconId ?? null
    const effectiveIcon: SquadIcon | null =
      icon ?? (fallbackProfileIconId !== null ? { type: 'profile', value: String(fallbackProfileIconId) } : null)
    const iconId = icon?.type === 'profile' ? Number(icon.value) : null
    const effectiveIconId = effectiveIcon?.type === 'profile' ? Number(effectiveIcon.value) : null
    return {
      squad: {
        id: r.id,
        slug: r.slug,
        name: r.name,
        tagline: r.tagline,
        tag: r.tag,
        iconId,
        effectiveIconId,
        icon,
        effectiveIcon,
        theme: r.theme,
        splashChampion: r.splashChampion,
        splashSkin: r.splashSkin,
        splashFocusY: r.splashFocusY,
        textureStrength: r.textureStrength,
        signatureChampions: r.signatureChampions,
        defaultQueue: r.defaultQueue,
        defaultSeason: r.defaultSeason,
        defaultMin: r.defaultMin,
        platform: r.platform,
        ownerId: r.ownerId,
        ownerName: ownerNameById.get(r.ownerId) ?? 'Unknown',
        createdAt: iso(r.createdAt),
        updatedAt: iso(r.updatedAt),
        members,
      },
      memberRefreshedAt,
    }
  })
}

/** Reads stored matches on `platform` where any squad member participated, with all 10 participants per match. */
export async function getSquadMatches(
  db: Db,
  platform: Platform,
  members: readonly Pick<SquadMember, 'puuid' | 'riotIdKey'>[],
): Promise<SquadMatchRow[]> {
  if (members.length < 2) return []
  const puuids = members.map((m) => m.puuid).filter((p): p is string => p !== null)
  const keys = members.map((m) => m.riotIdKey.toLowerCase())

  const conds = []
  if (puuids.length > 0) conds.push(inArray(matchParticipants.puuid, puuids))
  if (keys.length > 0) {
    conds.push(inArray(sql<string>`lower(${matchParticipants.gameName} || '#' || ${matchParticipants.tagLine})`, keys))
  }
  if (conds.length === 0) return []

  const matched = await db
    .selectDistinct({
      id: matches.id,
      queue: matches.queue,
      season: matches.season,
      startedAt: matches.startedAt,
      durationSec: matches.durationSec,
      remake: matches.remake,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matches.platform, platform), conds.length === 1 ? conds[0] : or(...conds)))

  if (matched.length === 0) return []
  const matchIds = matched.map((m) => m.id)
  const participants = await db
    .select({
      matchId: matchParticipants.matchId,
      puuid: matchParticipants.puuid,
      gameName: matchParticipants.gameName,
      tagLine: matchParticipants.tagLine,
      profileIconId: matchParticipants.profileIconId,
      championId: matchParticipants.championId,
      championName: matchParticipants.championName,
      team: matchParticipants.team,
      role: matchParticipants.role,
      win: matchParticipants.win,
      kills: matchParticipants.kills,
      deaths: matchParticipants.deaths,
      assists: matchParticipants.assists,
      damage: matchParticipants.damage,
    })
    .from(matchParticipants)
    .where(inArray(matchParticipants.matchId, matchIds))

  const byMatch = new Map<string, SquadMatchRow['participants']>()
  for (const p of participants) {
    const list = byMatch.get(p.matchId) ?? []
    list.push({
      puuid: p.puuid,
      gameName: p.gameName,
      tagLine: p.tagLine,
      profileIconId: p.profileIconId,
      championId: p.championId,
      championName: p.championName,
      team: p.team,
      role: p.role,
      win: p.win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damage: p.damage,
    })
    byMatch.set(p.matchId, list)
  }

  return matched.map((m) => ({
    matchId: m.id,
    queue: m.queue,
    season: m.season,
    startedAt: m.startedAt,
    durationSec: m.durationSec,
    remake: m.remake,
    participants: byMatch.get(m.id) ?? [],
  }))
}

async function toSummary(db: Db, squad: Squad): Promise<SquadSummary> {
  const rows = await getSquadMatches(db, squad.platform, squad.members)
  const stats = squadStats(squad.members, rows, presetFilters(squad))
  return {
    id: squad.id,
    slug: squad.slug,
    name: squad.name,
    tagline: squad.tagline,
    tag: squad.tag,
    iconId: squad.iconId,
    effectiveIconId: squad.effectiveIconId,
    icon: squad.icon,
    effectiveIcon: squad.effectiveIcon,
    theme: squad.theme,
    splashChampion: squad.splashChampion,
    splashSkin: squad.splashSkin,
    signatureChampions: squad.signatureChampions,
    defaultQueue: squad.defaultQueue,
    defaultSeason: squad.defaultSeason,
    platform: squad.platform,
    ownerId: squad.ownerId,
    ownerName: squad.ownerName,
    memberCount: squad.members.length,
    memberIcons: squad.members.map((m) => m.profileIconId),
    games: stats.totals.games,
    wins: stats.totals.wins,
    losses: stats.totals.losses,
    winRate: stats.totals.winRate,
    createdAt: squad.createdAt,
    updatedAt: squad.updatedAt,
  }
}

async function lookupPuuids(db: Db, platform: Platform, keys: string[]): Promise<Map<string, string>> {
  if (keys.length === 0) return new Map()
  const rows = await db
    .select({ riotIdKey: riotAccounts.riotIdKey, puuid: riotAccounts.puuid })
    .from(riotAccounts)
    .where(and(eq(riotAccounts.platform, platform), inArray(riotAccounts.riotIdKey, keys)))
  return new Map(rows.map((r) => [r.riotIdKey, r.puuid]))
}

// ─── Public & User CRUD ───

export async function getSquadBySlug(db: Db, slug: string): Promise<HydratedSquad | null> {
  const [row] = await db.select().from(squads).where(eq(squads.slug, slug.toLowerCase()))
  if (!row) return null
  return (await hydrateSquads(db, [row]))[0] ?? null
}

export async function getSquadById(db: Db, id: string): Promise<HydratedSquad | null> {
  const [row] = await db.select().from(squads).where(eq(squads.id, id))
  if (!row) return null
  return (await hydrateSquads(db, [row]))[0] ?? null
}

export async function createSquad(
  db: Db,
  ownerId: string,
  input: SquadInput,
  now = new Date(),
): Promise<{ squad: Squad } | 'full' | 'taken' | 'bad_slug'> {
  const slug = slugify(input.name)
  if (!slug) return 'bad_slug'

  const keys = input.members.map((m) => squadRiotIdKey(m.gameName, m.tagLine))
  const puuidMap = await lookupPuuids(db, input.platform, keys)
  const id = randomUUID()

  let result: 'ok' | 'full' | 'taken'
  try {
    result = await db.transaction(async (tx) => {
      const owned = await tx.select({ id: squads.id }).from(squads).where(eq(squads.ownerId, ownerId))
      if (owned.length >= SQUADS_CAP) return 'full' as const
      const [existing] = await tx.select({ id: squads.id }).from(squads).where(eq(squads.slug, slug))
      if (existing) return 'taken' as const

      const iconCols =
        input.icon != null
          ? {
              iconType: input.icon.type,
              iconValue: input.icon.value,
              iconId: input.icon.type === 'profile' ? Number(input.icon.value) : null,
            }
          : input.iconId != null
            ? { iconType: 'profile' as const, iconValue: String(input.iconId), iconId: input.iconId }
            : { iconType: null, iconValue: null, iconId: null }

      await tx.insert(squads).values({
        id,
        slug,
        name: input.name,
        tagline: input.tagline ?? '',
        tag: input.tag ?? '',
        ...iconCols,
        theme: input.theme ?? null,
        splashChampion: input.splashChampion ?? null,
        splashSkin: input.splashSkin ?? null,
        splashFocusY: input.splashFocusY ?? null,
        signatureChampions: input.signatureChampions ?? [],
        defaultQueue: input.defaultQueue ?? null,
        defaultSeason: input.defaultSeason ?? null,
        defaultMin: input.defaultMin ?? null,
        platform: input.platform,
        ownerId,
        createdAt: now,
        updatedAt: now,
      })
      await tx.insert(squadMembers).values(
        input.members.map((m) => {
          const key = squadRiotIdKey(m.gameName, m.tagLine)
          return {
            squadId: id,
            platform: input.platform,
            riotIdKey: key,
            gameName: m.gameName,
            tagLine: m.tagLine,
            puuid: puuidMap.get(key) ?? null,
            role: m.role ?? null,
            addedAt: now,
          }
        }),
      )
      return 'ok' as const
    })
  } catch (err) {
    if (isUniqueViolation(err)) return 'taken'
    throw err
  }

  if (result !== 'ok') return result
  const hydrated = await getSquadById(db, id)
  if (!hydrated) throw new Error('created squad missing')
  return { squad: hydrated.squad }
}

export async function updateSquad(
  db: Db,
  ownerId: string,
  squadId: string,
  patch: SquadPatch,
  now = new Date(),
): Promise<{ squad: Squad } | 'not_found' | 'forbidden' | 'taken' | 'bad_slug'> {
  const [current] = await db.select().from(squads).where(eq(squads.id, squadId))
  if (!current) return 'not_found'
  if (current.ownerId !== ownerId) return 'forbidden'

  let nextSlug = current.slug
  if (patch.name !== undefined) {
    nextSlug = slugify(patch.name)
    if (!nextSlug) return 'bad_slug'
  }

  const puuidMap =
    patch.members !== undefined
      ? await lookupPuuids(
          db,
          current.platform,
          patch.members.map((m) => squadRiotIdKey(m.gameName, m.tagLine)),
        )
      : new Map<string, string>()

  let status: 'ok' | 'taken'
  try {
    status = await db.transaction(async (tx) => {
      if (nextSlug !== current.slug) {
        const [taken] = await tx.select({ id: squads.id }).from(squads).where(eq(squads.slug, nextSlug))
        if (taken && taken.id !== squadId) return 'taken' as const
      }
      const iconPatch =
        patch.icon !== undefined
          ? patch.icon === null
            ? { iconType: null, iconValue: null, iconId: null }
            : {
                iconType: patch.icon.type,
                iconValue: patch.icon.value,
                iconId: patch.icon.type === 'profile' ? Number(patch.icon.value) : null,
              }
          : patch.iconId !== undefined
            ? patch.iconId === null
              ? { iconType: null, iconValue: null, iconId: null }
              : { iconType: 'profile' as const, iconValue: String(patch.iconId), iconId: patch.iconId }
            : {}

      await tx
        .update(squads)
        .set({
          ...(patch.name !== undefined && { name: patch.name, slug: nextSlug }),
          ...(patch.tagline !== undefined && { tagline: patch.tagline }),
          ...(patch.tag !== undefined && { tag: patch.tag }),
          ...iconPatch,
          ...(patch.theme !== undefined && { theme: patch.theme }),
          ...(patch.splashChampion !== undefined && { splashChampion: patch.splashChampion }),
          ...(patch.splashSkin !== undefined && { splashSkin: patch.splashSkin }),
          ...(patch.splashFocusY !== undefined && { splashFocusY: patch.splashFocusY }),
          ...(patch.textureStrength !== undefined && { textureStrength: patch.textureStrength }),
          ...(patch.signatureChampions !== undefined && { signatureChampions: patch.signatureChampions }),
          ...(patch.defaultQueue !== undefined && { defaultQueue: patch.defaultQueue }),
          ...(patch.defaultSeason !== undefined && { defaultSeason: patch.defaultSeason }),
          ...(patch.defaultMin !== undefined && { defaultMin: patch.defaultMin }),
          updatedAt: now,
        })
        .where(eq(squads.id, squadId))

      if (patch.members !== undefined) {
        const oldMembers = await tx.select().from(squadMembers).where(eq(squadMembers.squadId, squadId))
        const oldAddedAt = new Map(oldMembers.map((m) => [m.riotIdKey, m.addedAt]))
        const oldPuuid = new Map(oldMembers.map((m) => [m.riotIdKey, m.puuid]))
        await tx.delete(squadMembers).where(eq(squadMembers.squadId, squadId))
        await tx.insert(squadMembers).values(
          patch.members.map((m) => {
            const key = squadRiotIdKey(m.gameName, m.tagLine)
            return {
              squadId,
              platform: current.platform,
              riotIdKey: key,
              gameName: m.gameName,
              tagLine: m.tagLine,
              puuid: puuidMap.get(key) ?? oldPuuid.get(key) ?? null,
              role: m.role ?? null,
              addedAt: oldAddedAt.get(key) ?? now,
            }
          }),
        )
      }
      return 'ok' as const
    })
  } catch (err) {
    if (isUniqueViolation(err)) return 'taken'
    throw err
  }

  if (status !== 'ok') return status
  const hydrated = await getSquadById(db, squadId)
  if (!hydrated) return 'not_found'
  return { squad: hydrated.squad }
}

export async function deleteSquad(
  db: Db,
  ownerId: string,
  squadId: string,
): Promise<'deleted' | 'not_found' | 'forbidden'> {
  const [row] = await db.select({ id: squads.id, ownerId: squads.ownerId }).from(squads).where(eq(squads.id, squadId))
  if (!row) return 'not_found'
  if (row.ownerId !== ownerId) return 'forbidden'
  await db.delete(squads).where(eq(squads.id, squadId))
  return 'deleted'
}

/** Removes any member rows in `squadId` matching the caller's linked puuids (or linked Riot IDs on the squad's platform). */
export async function leaveSquad(
  db: Db,
  userId: string,
  squadId: string,
): Promise<'left' | 'not_found' | 'not_member'> {
  const [sq] = await db.select({ id: squads.id, platform: squads.platform }).from(squads).where(eq(squads.id, squadId))
  if (!sq) return 'not_found'

  const links = await db
    .select({
      puuid: userRiotLinks.puuid,
      platform: userRiotLinks.platform,
      gameName: userRiotLinks.gameName,
      tagLine: userRiotLinks.tagLine,
    })
    .from(userRiotLinks)
    .where(eq(userRiotLinks.userId, userId))
  if (links.length === 0) return 'not_member'

  const puuids = links.map((l) => l.puuid)
  const keys = links.filter((l) => l.platform === sq.platform).map((l) => squadRiotIdKey(l.gameName, l.tagLine))

  const matchConds = [inArray(squadMembers.puuid, puuids)]
  if (keys.length > 0) matchConds.push(inArray(squadMembers.riotIdKey, keys))

  const gone = await db
    .delete(squadMembers)
    .where(and(eq(squadMembers.squadId, squadId), matchConds.length === 1 ? matchConds[0] : or(...matchConds)))
    .returning({ riotIdKey: squadMembers.riotIdKey })

  return gone.length > 0 ? 'left' : 'not_member'
}

export async function listUserSquads(db: Db, userId: string): Promise<MySquads> {
  const [ownedRows, links] = await Promise.all([
    db.select().from(squads).where(eq(squads.ownerId, userId)).orderBy(desc(squads.createdAt)),
    db
      .select({
        puuid: userRiotLinks.puuid,
        platform: userRiotLinks.platform,
        gameName: userRiotLinks.gameName,
        tagLine: userRiotLinks.tagLine,
      })
      .from(userRiotLinks)
      .where(eq(userRiotLinks.userId, userId)),
  ])

  const ownedIdSet = new Set(ownedRows.map((r) => r.id))
  let memberSquadRows: SquadRow[] = []

  if (links.length > 0) {
    const puuids = links.map((l) => l.puuid)
    const keyConds = links.map((l) =>
      and(eq(squadMembers.platform, l.platform), eq(squadMembers.riotIdKey, squadRiotIdKey(l.gameName, l.tagLine))),
    )
    const memberships = await db
      .selectDistinct({ squadId: squadMembers.squadId })
      .from(squadMembers)
      .where(or(inArray(squadMembers.puuid, puuids), ...keyConds))
    const otherIds = memberships.map((m) => m.squadId).filter((id) => !ownedIdSet.has(id))
    if (otherIds.length > 0) {
      memberSquadRows = await db
        .select()
        .from(squads)
        .where(inArray(squads.id, otherIds))
        .orderBy(desc(squads.createdAt))
    }
  }

  const [hydratedOwned, hydratedMemberOf] = await Promise.all([
    hydrateSquads(db, ownedRows),
    hydrateSquads(db, memberSquadRows),
  ])
  const [owned, memberOf] = await Promise.all([
    Promise.all(hydratedOwned.map((h) => toSummary(db, h.squad))),
    Promise.all(hydratedMemberOf.map((h) => toSummary(db, h.squad))),
  ])

  return { cap: SQUADS_CAP, owned, memberOf }
}

/** Squads that a given Riot account belongs to (for the profile sidebar panel). */
export async function listProfileSquads(db: Db, platform: Platform, riotId: RiotId): Promise<ProfileSquad[]> {
  const key = squadRiotIdKey(riotId.gameName, riotId.tagLine)
  const [acct] = await db
    .select({ puuid: riotAccounts.puuid })
    .from(riotAccounts)
    .where(and(eq(riotAccounts.platform, platform), eq(riotAccounts.riotIdKey, key)))

  const cond = acct?.puuid
    ? or(eq(squadMembers.puuid, acct.puuid), and(eq(squadMembers.platform, platform), eq(squadMembers.riotIdKey, key)))
    : and(eq(squadMembers.platform, platform), eq(squadMembers.riotIdKey, key))

  const rows = await db
    .selectDistinct({ s: squads })
    .from(squadMembers)
    .innerJoin(squads, eq(squads.id, squadMembers.squadId))
    .where(cond)
    .orderBy(desc(squads.createdAt))

  const hydrated = await hydrateSquads(
    db,
    rows.map((r) => r.s),
  )
  return Promise.all(
    hydrated.map(async ({ squad }) => {
      const mRows = await getSquadMatches(db, squad.platform, squad.members)
      const stats = squadStats(squad.members, mRows, presetFilters(squad))
      return {
        id: squad.id,
        slug: squad.slug,
        name: squad.name,
        tag: squad.tag,
        platform: squad.platform,
        effectiveIconId: squad.effectiveIconId,
        icon: squad.icon,
        effectiveIcon: squad.effectiveIcon,
        theme: squad.theme,
        splashChampion: squad.splashChampion,
        splashSkin: squad.splashSkin,
        signatureChampions: squad.signatureChampions,
        defaultQueue: squad.defaultQueue,
        defaultSeason: squad.defaultSeason,
        memberCount: squad.members.length,
        games: stats.totals.games,
        wins: stats.totals.wins,
        losses: stats.totals.losses,
        winRate: stats.totals.winRate,
      }
    }),
  )
}

/** Top 6 "with" players from the user's primary linked account's Encounters, excluding members of `squadId`. */
export async function getSquadSuggestions(
  db: Db,
  userId: string,
  opts: { squadId?: string | undefined; platform?: Platform | undefined } = {},
): Promise<SquadSuggestion[]> {
  const links = await db
    .select({
      puuid: userRiotLinks.puuid,
      platform: userRiotLinks.platform,
      isPrimary: userRiotLinks.isPrimary,
    })
    .from(userRiotLinks)
    .where(eq(userRiotLinks.userId, userId))

  if (links.length === 0) return []
  const link =
    (opts.platform ? links.find((l) => l.isPrimary && l.platform === opts.platform) : links.find((l) => l.isPrimary)) ??
    (opts.platform ? links.find((l) => l.platform === opts.platform) : links[0])
  if (!link) return []

  const excludeKeys = new Set<string>()
  const excludePuuids = new Set<string>([link.puuid])
  if (opts.squadId) {
    const existing = await db
      .select({ riotIdKey: squadMembers.riotIdKey, puuid: squadMembers.puuid })
      .from(squadMembers)
      .where(eq(squadMembers.squadId, opts.squadId))
    for (const m of existing) {
      excludeKeys.add(m.riotIdKey)
      if (m.puuid) excludePuuids.add(m.puuid)
    }
  }

  const ownerGames = await db
    .select({
      matchId: matches.id,
      startedAt: matches.startedAt,
      queue: matches.queue,
      remake: matches.remake,
      ownerTeam: matchParticipants.team,
      ownerWin: matchParticipants.win,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matchParticipants.puuid, link.puuid), eq(matches.platform, link.platform)))

  if (ownerGames.length === 0) return []
  const matchIds = ownerGames.map((g) => g.matchId)
  const gameById = new Map(ownerGames.map((g) => [g.matchId, g]))

  const allParts = await db
    .select({
      matchId: matchParticipants.matchId,
      puuid: matchParticipants.puuid,
      gameName: matchParticipants.gameName,
      tagLine: matchParticipants.tagLine,
      profileIconId: matchParticipants.profileIconId,
      championId: matchParticipants.championId,
      championName: matchParticipants.championName,
      team: matchParticipants.team,
    })
    .from(matchParticipants)
    .where(inArray(matchParticipants.matchId, matchIds))

  const encounterRows: EncounterRow[] = []
  for (const p of allParts) {
    const g = gameById.get(p.matchId)
    if (!g) continue
    encounterRows.push({
      matchId: g.matchId,
      startedAt: g.startedAt,
      queue: g.queue,
      remake: g.remake,
      ownerTeam: g.ownerTeam,
      ownerWin: g.ownerWin,
      p,
    })
  }

  const enc = encounters(link.puuid, encounterRows)
  return enc.players
    .filter((p) => {
      if (p.withGames < 2) return false
      if (p.puuid && excludePuuids.has(p.puuid)) return false
      const key = squadRiotIdKey(p.riotId.gameName, p.riotId.tagLine)
      return !excludeKeys.has(key)
    })
    .sort((a, b) => b.withGames - a.withGames || b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, 6)
    .map((p) => ({
      gameName: p.riotId.gameName,
      tagLine: p.riotId.tagLine,
      riotIdKey: squadRiotIdKey(p.riotId.gameName, p.riotId.tagLine),
      puuid: p.puuid,
      platform: link.platform,
      profileIconId: p.profileIconId,
      gamesTogether: p.withGames,
      wins: p.with.wins,
      losses: p.with.losses,
    }))
}

// ─── Admin ───

export async function listAdminUserSquads(db: Db, userId: string): Promise<AdminUserSquad[]> {
  const my = await listUserSquads(db, userId)
  const toRow = (s: SquadSummary, relation: 'owner' | 'member'): AdminUserSquad => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    platform: s.platform,
    iconId: s.iconId,
    effectiveIconId: s.effectiveIconId,
    memberCount: s.memberCount,
    gamesTogether: s.games,
    relation,
  })
  return [...my.owned.map((s) => toRow(s, 'owner')), ...my.memberOf.map((s) => toRow(s, 'member'))]
}

export async function listAdminSquads(db: Db, query?: string): Promise<AdminSquads> {
  const q = query?.trim()
  const where = q
    ? sql`(lower(${squads.name}) like ${likeArg(q)}
        or exists (select 1 from ${users} u where u.id = ${squads.ownerId} and lower(u.display_name) like ${likeArg(q)})
        or exists (select 1 from ${squadMembers} m where m.squad_id = ${squads.id} and m.riot_id_key like ${likeArg(q)}))`
    : undefined

  const rows = await db.select().from(squads).where(where).orderBy(desc(squads.createdAt))
  const hydrated = await hydrateSquads(db, rows)
  const adminRows: AdminSquadRow[] = await Promise.all(
    hydrated.map(async ({ squad }) => {
      const mRows = await getSquadMatches(db, squad.platform, squad.members)
      const stats = squadStats(squad.members, mRows, DEFAULT_FILTERS)
      return {
        id: squad.id,
        slug: squad.slug,
        name: squad.name,
        platform: squad.platform,
        effectiveIconId: squad.effectiveIconId,
        ownerId: squad.ownerId,
        ownerName: squad.ownerName,
        memberCount: squad.members.length,
        gamesTogether: stats.totals.games,
        createdAt: squad.createdAt,
        updatedAt: squad.updatedAt,
      }
    }),
  )
  return { total: adminRows.length, rows: adminRows }
}

export async function getAdminSquadDetail(db: Db, squadId: string): Promise<AdminSquadDetail | null> {
  const hydrated = await getSquadById(db, squadId)
  if (!hydrated) return null
  const { squad } = hydrated
  const [providers, mRows, auditRows] = await Promise.all([
    db.select({ provider: oauthAccounts.provider }).from(oauthAccounts).where(eq(oauthAccounts.userId, squad.ownerId)),
    getSquadMatches(db, squad.platform, squad.members),
    db
      .select({ a: adminAudit, adminName: users.displayName })
      .from(adminAudit)
      .leftJoin(users, eq(users.id, adminAudit.adminId))
      .where(eq(adminAudit.targetId, squadId))
      .orderBy(desc(adminAudit.id))
      .limit(50),
  ])
  const stats = squadStats(squad.members, mRows, DEFAULT_FILTERS)
  const ownerProviders = [...new Set(providers.map((p) => p.provider))] as AuthProvider[]
  return {
    squad,
    ownerProviders,
    gamesTogether: stats.totals.games,
    audit: auditRows.map(({ a, adminName }) => ({ ...a, adminName, createdAt: iso(a.createdAt) })),
  }
}

export async function adminPatchSquad(
  db: Db,
  squadId: string,
  patch: AdminSquadPatch,
  now = new Date(),
): Promise<
  | { squad: Squad; oldName: string; oldOwnerId: string; oldOwnerName: string; newOwnerName: string }
  | 'not_found'
  | 'taken'
  | 'bad_slug'
  | 'owner_not_found'
> {
  const current = await getSquadById(db, squadId)
  if (!current) return 'not_found'

  let nextSlug = current.squad.slug
  if (patch.name !== undefined) {
    nextSlug = slugify(patch.name)
    if (!nextSlug) return 'bad_slug'
  }

  let newOwnerName = current.squad.ownerName
  if (patch.ownerId !== undefined && patch.ownerId !== current.squad.ownerId) {
    const [u] = await db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, patch.ownerId))
    if (!u) return 'owner_not_found'
    newOwnerName = u.displayName
  }

  let status: 'ok' | 'taken'
  try {
    status = await db.transaction(async (tx) => {
      if (nextSlug !== current.squad.slug) {
        const [taken] = await tx.select({ id: squads.id }).from(squads).where(eq(squads.slug, nextSlug))
        if (taken && taken.id !== squadId) return 'taken' as const
      }
      await tx
        .update(squads)
        .set({
          ...(patch.name !== undefined && { name: patch.name, slug: nextSlug }),
          ...(patch.ownerId !== undefined && { ownerId: patch.ownerId }),
          updatedAt: now,
        })
        .where(eq(squads.id, squadId))
      return 'ok' as const
    })
  } catch (err) {
    if (isUniqueViolation(err)) return 'taken'
    throw err
  }

  if (status !== 'ok') return status
  const updated = await getSquadById(db, squadId)
  if (!updated) return 'not_found'
  return {
    squad: updated.squad,
    oldName: current.squad.name,
    oldOwnerId: current.squad.ownerId,
    oldOwnerName: current.squad.ownerName,
    newOwnerName,
  }
}

export async function adminAddSquadMember(
  db: Db,
  squadId: string,
  input: AdminSquadAddMember,
  now = new Date(),
): Promise<{ squad: Squad; memberLabel: string } | 'not_found' | 'full' | 'exists'> {
  const current = await getSquadById(db, squadId)
  if (!current) return 'not_found'
  const key = squadRiotIdKey(input.gameName, input.tagLine)
  if (current.squad.members.some((m) => m.riotIdKey === key)) return 'exists'
  if (current.squad.members.length >= SQUAD_MEMBERS_MAX) return 'full'

  const puuidMap = await lookupPuuids(db, current.squad.platform, [key])
  await db.transaction(async (tx) => {
    await tx.insert(squadMembers).values({
      squadId,
      platform: current.squad.platform,
      riotIdKey: key,
      gameName: input.gameName,
      tagLine: input.tagLine,
      puuid: puuidMap.get(key) ?? null,
      role: input.role ?? null,
      addedAt: now,
    })
    await tx.update(squads).set({ updatedAt: now }).where(eq(squads.id, squadId))
  })

  const updated = await getSquadById(db, squadId)
  if (!updated) return 'not_found'
  return { squad: updated.squad, memberLabel: `${input.gameName}#${input.tagLine}` }
}

export async function adminRemoveSquadMember(
  db: Db,
  squadId: string,
  riotIdKey: string,
  now = new Date(),
): Promise<{ squad: Squad; memberLabel: string } | 'not_found' | 'member_not_found' | 'too_few'> {
  const current = await getSquadById(db, squadId)
  if (!current) return 'not_found'
  const key = riotIdKey.toLowerCase()
  const target = current.squad.members.find((m) => m.riotIdKey === key || m.slug === key)
  if (!target) return 'member_not_found'
  if (current.squad.members.length <= SQUAD_MEMBERS_MIN) return 'too_few'

  await db.transaction(async (tx) => {
    await tx
      .delete(squadMembers)
      .where(and(eq(squadMembers.squadId, squadId), eq(squadMembers.riotIdKey, target.riotIdKey)))
    await tx.update(squads).set({ updatedAt: now }).where(eq(squads.id, squadId))
  })

  const updated = await getSquadById(db, squadId)
  if (!updated) return 'not_found'
  return { squad: updated.squad, memberLabel: `${target.gameName}#${target.tagLine}` }
}

export async function adminDeleteSquad(db: Db, squadId: string): Promise<{ name: string; slug: string } | 'not_found'> {
  const [row] = await db
    .select({ id: squads.id, name: squads.name, slug: squads.slug })
    .from(squads)
    .where(eq(squads.id, squadId))
  if (!row) return 'not_found'
  await db.delete(squads).where(eq(squads.id, squadId))
  return { name: row.name, slug: row.slug }
}
