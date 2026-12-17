import {
  type ChampionStat,
  type ItemSlotStat,
  type ItemStat,
  type MergedBuild,
  mergedBuildSchema,
  type PatchStat,
  type Role,
  type RuneStat,
} from '@towerdive/shared'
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
  // Parse fills the blocks rows saved before they existed (itemSlots, items, runeStats, history).
  for (const { data } of rows) {
    if (byRole.has(data.role)) continue
    const parsed = mergedBuildSchema.safeParse(data)
    if (parsed.success) byRole.set(data.role, parsed.data)
    // A row that no longer parses must not 500 the champion page; the next refresh rewrites it.
    else console.warn(`merged_builds ${data.championKey} ${data.role} ${data.patch} skipped: ${parsed.error.message}`)
  }
  return [...byRole.values()]
}

/** Games/wins per role and stored patch (up to KEEP_PATCHES each) for one champion, newest patch first. */
export async function championPatchStats(db: Db, championKey: number): Promise<PatchStat[]> {
  return db
    .select({
      role: mergedBuilds.role,
      patch: mergedBuilds.patch,
      // patchGames excludes older-patch sources; 0 = row saved before it existed, fall back to the totals.
      games: sql<number>`coalesce(nullif((${mergedBuilds.data}->>'patchGames')::int, 0), (${mergedBuilds.data}->>'games')::int)`,
      wins: sql<number>`case when (${mergedBuilds.data}->>'patchGames')::int > 0 then (${mergedBuilds.data}->>'patchWins')::int else (${mergedBuilds.data}->>'wins')::int end`,
    })
    .from(mergedBuilds)
    .where(eq(mergedBuilds.championKey, championKey))
    .orderBy(mergedBuilds.role, patchOrder)
}

// The all-champion stats sum every champion + role's newest stored build (the live patch once refreshed).
// shortcut: games are summed source samples (sources overlap), so only win rate / relative share are meaningful (see NORM_GAMES);
// recomputed per request (~340 rows of jsonb); cache or materialise if /stats gets traffic.
const newest = sql`select distinct on (champion_key, role) data from merged_builds
  order by champion_key, role, string_to_array(patch, '.')::int[] desc`

// Every champion + role counts as NORM_GAMES games spread over its options by their merged pick share (`score`, 0-1), so a
// 300-game crawler build weighs the same as a 30,000-game scraper one at the same share; win rate is unchanged. `games` can't
// be the weight: it is only the sources that carried the block, not the row's total. Only the all-champion sums use it.
const NORM_GAMES = 1000
const share = sql`((e->>'score')::float * ${NORM_GAMES})`
const winsOf = sql`(${share} * (e->>'wins')::float / nullif((e->>'games')::float, 0))`

/** Item win rates over all champions: overall and per buy slot. Rows saved before these blocks existed add nothing. */
export async function itemStats(db: Db): Promise<{ items: ItemStat[]; slots: ItemSlotStat[]; patch: string | null }> {
  const [items, slots, patch] = await Promise.all([
    db.execute<ItemStat>(sql`with latest as (${newest})
      select (e->>'value')::int as item, sum(${share})::int as games, sum(${winsOf})::int as wins
      from latest, jsonb_array_elements(data->'items') e group by 1 order by games desc`),
    db.execute<ItemSlotStat>(sql`with latest as (${newest})
      select (e->'value'->>'slot')::int as slot, (e->'value'->>'item')::int as item,
        sum(${share})::int as games, sum(${winsOf})::int as wins,
        (sum((e->'value'->>'minute')::float * ${share}) filter (where e->'value'->>'minute' is not null)
          / nullif(sum(${share}) filter (where e->'value'->>'minute' is not null), 0)) as minute
      from latest, jsonb_array_elements(data->'itemSlots') e group by 1, 2 order by slot, games desc`),
    db.execute<{ patch: string }>(
      sql`select patch from merged_builds order by string_to_array(patch, '.')::int[] desc limit 1`,
    ),
  ])
  return { items: [...items], slots: [...slots], patch: patch[0]?.patch ?? null }
}

/** Rune and shard win rates over all champions; `shard` is null for keystones and minor runes. */
export async function runeStats(db: Db): Promise<RuneStat[]> {
  const rows = await db.execute<RuneStat>(sql`with latest as (${newest})
    select (e->'value'->>'id')::int as id, e->'value'->>'shard' as shard,
      sum(${share})::int as games, sum(${winsOf})::int as wins
    from latest, jsonb_array_elements(data->'runeStats') e group by 1, 2 order by games desc`)
  return [...rows]
}

/** Top 10 champion + roles by games with this item (`slot` set: bought as that completed item), newest build each. */
export async function itemChampions(db: Db, item: number, slot?: number): Promise<ChampionStat[]> {
  const rows = await (slot === undefined
    ? db.execute<ChampionStat>(sql`with latest as (${newest}) select (data->>'championKey')::int as "championKey", data->>'role' as role,
        (e->>'games')::int as games, (e->>'wins')::int as wins
        from latest, jsonb_array_elements(data->'items') e where (e->>'value')::int = ${item} order by games desc limit 10`)
    : db.execute<ChampionStat>(sql`with latest as (${newest}) select (data->>'championKey')::int as "championKey", data->>'role' as role,
        (e->>'games')::int as games, (e->>'wins')::int as wins
        from latest, jsonb_array_elements(data->'itemSlots') e
        where (e->'value'->>'item')::int = ${item} and (e->'value'->>'slot')::int = ${slot} order by games desc limit 10`))
  return [...rows]
}

/** Top 10 champion + roles by games with this rune (`shard` unset: not a shard row, i.e. keystone/minor; set: that shard row), newest build each. */
export async function runeChampions(db: Db, id: number, shard?: string): Promise<ChampionStat[]> {
  const rows =
    await db.execute<ChampionStat>(sql`with latest as (${newest}) select (data->>'championKey')::int as "championKey", data->>'role' as role,
    sum((e->>'games')::int)::int as games, sum((e->>'wins')::int)::int as wins
    from latest, jsonb_array_elements(data->'runeStats') e
    where (e->'value'->>'id')::int = ${id}
      and coalesce(e->'value'->>'shard', '') = coalesce(${shard ?? null}::text, '')
    group by 1, 2 order by games desc limit 10`)
  return [...rows]
}
