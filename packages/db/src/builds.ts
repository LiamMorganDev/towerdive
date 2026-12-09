import type { MergedBuild, Role } from '@towerdive/shared'
import { and, desc, eq, notInArray, sql } from 'drizzle-orm'
import type { Db } from './index.ts'
import { mergedBuilds } from './schema.ts'

/** Patches kept per champion + role: the current one and the one before (SPEC §2 retention). */
export const KEEP_PATCHES = 2

// "16.9" < "16.24": order by the numeric parts, not the string.
const patchOrder = desc(sql`string_to_array(${mergedBuilds.patch}, '.')::int[]`)

/** Save a merged build, then drop that champion + role's builds older than the newest KEEP_PATCHES patches. */
export async function upsertMergedBuild(db: Db, build: MergedBuild): Promise<void> {
  const row = {
    championKey: build.championKey,
    role: build.role,
    patch: build.patch,
    data: build,
    updatedAt: new Date(build.updatedAt),
  }
  await db
    .insert(mergedBuilds)
    .values(row)
    .onConflictDoUpdate({ target: [mergedBuilds.championKey, mergedBuilds.role, mergedBuilds.patch], set: row })
  const same = and(eq(mergedBuilds.championKey, build.championKey), eq(mergedBuilds.role, build.role))
  const keep = db
    .select({ patch: mergedBuilds.patch })
    .from(mergedBuilds)
    .where(same)
    .orderBy(patchOrder)
    .limit(KEEP_PATCHES)
  await db.delete(mergedBuilds).where(and(same, notInArray(mergedBuilds.patch, keep)))
}

/** Newest-patch merged build per role for a champion (roles with no data are absent). */
export async function latestMergedBuilds(db: Db, championKey: number): Promise<MergedBuild[]> {
  const rows = await db
    .select({ data: mergedBuilds.data })
    .from(mergedBuilds)
    .where(eq(mergedBuilds.championKey, championKey))
    .orderBy(patchOrder)
  const byRole = new Map<Role, MergedBuild>()
  for (const { data } of rows) if (!byRole.has(data.role)) byRole.set(data.role, data)
  return [...byRole.values()]
}
