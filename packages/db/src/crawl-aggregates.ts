// Riot crawler aggregates (docs/DATA_SOURCES.md): crawled match rows → `riot` tier / matchup / build candidates.
import {
  CRAWLER_MIN_GAMES,
  type MatchupCandidate,
  type Platform,
  platformSchema,
  type RankSnapshot,
  type Role,
  type TierBracket,
  type TierCandidate,
  type TierFetch,
  type TierRegion,
  tierRegionSchema,
} from '@towerdive/shared'
import { and, eq, type SQL, sql } from 'drizzle-orm'
import type { Db } from './index.ts'
import { matchupStats, tierStats } from './schema.ts'

type Tier = RankSnapshot['tier']

/** Brackets a crawled game counts in, from the sampled player's ladder tier: every game in ALL, then Emerald+ and up. */
const BRACKETS: Partial<Record<Tier, TierBracket[]>> = {
  EMERALD: ['ALL', 'EMERALD_PLUS'],
  DIAMOND: ['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS'],
  MASTER: ['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS'],
  GRANDMASTER: ['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS'],
  CHALLENGER: ['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS'],
}
export const bracketsOf = (tier: Tier): TierBracket[] => BRACKETS[tier] ?? ['ALL']

/** Tier-list regions that have their own row; every other platform counts in GLOBAL only. */
const REGION_OF: Partial<Record<Platform, TierRegion>> = { EUW1: 'EUW', KR: 'KR', NA1: 'NA', EUN1: 'EUNE' }
export const regionsOf = (platform: Platform): TierRegion[] => {
  const own = REGION_OF[platform]
  return own ? ['GLOBAL', own] : ['GLOBAL']
}

const list = (items: unknown[][]) =>
  sql.join(
    items.map(
      (r) =>
        sql`(${sql.join(
          r.map((v) => sql`${v}::text`),
          sql`, `,
        )})`,
    ),
    sql`, `,
  )
// The mappings above as join tables, so SQL and TS can't disagree.
const bracketTable = list(Object.keys(BRACKETS).flatMap((t) => bracketsOf(t as Tier).map((b) => [t, b])))
const regionTable = list(platformSchema.options.flatMap((p) => regionsOf(p).map((r) => [p, r])))

/** The games every aggregate counts: crawled, tiered, no remakes, on one of `patches`. */
const crawledGames = (patches: string[]) =>
  sql`m.crawled and m.tier_bracket is not null and not m.remake and m.patch in (${sql.join(
    patches.map((p) => sql`${p}`),
    sql`, `,
  )})`

type TierSql = {
  champion_id: string
  role: Role
  bracket: TierBracket
  region: TierRegion
  patch: string
  games: number
  wins: number
}
type MatchupSql = TierSql & { opponent_id: string; gold: number | null; xp: number | null; cs: number | null }

/**
 * `riot` tier and matchup candidates for `patches`, per champion + role + bracket + region (see `bracketsOf` / `regionsOf`).
 * A matchup is champion vs the other team's player in the same role; lane diffs @15 are the mean of champion minus that
 * opponent over games where both have it. `keyOf` maps a Data Dragon id to its numeric key (unknown ids are skipped).
 */
export async function crawledTierFetch(db: Db, patches: string[], keyOf: Map<string, number>): Promise<TierFetch> {
  if (!patches.length) return { tiers: [], matchups: [] }
  const scope = sql`join (values ${bracketTable}) b(tier, bracket) on b.tier = m.tier_bracket
    join (values ${regionTable}) r(platform, region) on r.platform = m.platform`
  const [tiers, matchups] = await Promise.all([
    db.execute<TierSql>(sql`select p.champion_id, p.role, b.bracket, r.region, m.patch,
        count(*)::int as games, (count(*) filter (where p.win))::int as wins
      from matches m join match_participants p on p.match_id = m.id ${scope}
      where ${crawledGames(patches)} and p.role is not null
      group by 1, 2, 3, 4, 5`),
    db.execute<MatchupSql>(sql`select p.champion_id, o.champion_id as opponent_id, p.role, b.bracket, r.region, m.patch,
        count(*)::int as games, (count(*) filter (where p.win))::int as wins,
        avg(p.gold_at_15 - o.gold_at_15)::float8 as gold, avg(p.xp_at_15 - o.xp_at_15)::float8 as xp,
        avg(p.cs_at_15 - o.cs_at_15)::float8 as cs
      from matches m
        join match_participants p on p.match_id = m.id
        join match_participants o on o.match_id = m.id and o.team <> p.team and o.role = p.role ${scope}
      where ${crawledGames(patches)} and p.role is not null
      group by 1, 2, 3, 4, 5, 6`),
  ])
  const base = (r: TierSql) => ({
    source: 'riot' as const,
    role: r.role,
    bracket: r.bracket,
    region: r.region,
    patch: r.patch,
    games: r.games,
    wins: r.wins,
  })
  return {
    tiers: [...tiers].flatMap((r): TierCandidate[] => {
      const championKey = keyOf.get(r.champion_id)
      // Pick / ban rate: the crawler has none (op.gg's stay on the merged row).
      return championKey ? [{ ...base(r), championKey, pickRate: null, banRate: null }] : []
    }),
    matchups: [...matchups].flatMap((r): MatchupCandidate[] => {
      const [championKey, opponentKey] = [keyOf.get(r.champion_id), keyOf.get(r.opponent_id)]
      return championKey && opponentKey
        ? [{ ...base(r), championKey, opponentKey, goldAt15: r.gold, xpAt15: r.xp, csAt15: r.cs }]
        : []
    }),
  }
}

/** Starting items = bought before this game second; core = the first CORE_SIZE legendaries in order; slots = the first MAX_SLOTS. */
const STARTER_BEFORE_SEC = 90
const CORE_SIZE = 3
const MAX_SLOTS = 5

/** Data Dragon item ids by kind (the builds merge classifies a game's purchases in SQL with these). */
type ItemKindIds = {
  legendary: Iterable<number>
  boots: Iterable<number>
  trinket?: Iterable<number>
}

/** One counted option of a build block: `n` games of a role on a patch chose `key`, `wins` of them won (`x` = summed purchase seconds, slots only). */
export type BuildAgg<K = null> = { role: Role; patch: string; n: number; wins: number; key: K; x: number | null }
export type RuneStatKey = { id: number; shard: 'offense' | 'flex' | 'defense' | null }
/** A champion's crawled games counted per build block, everything `riotBuildCandidates` needs (no per-game rows). */
export type CrawledBuildAggregates = {
  /** Every game with a role, per role + patch (patch choice, role share, games / wins). */
  base: BuildAgg[]
  spells: BuildAgg<number[]>[] // grouped by the sorted pair; the key is its most common real D/F order
  runes: BuildAgg<{ primaryStyle: number; subStyle: number; perks: number[]; shards: number[] }>[]
  runeStats: BuildAgg<RuneStatKey>[]
  skills: BuildAgg<('Q' | 'W' | 'E' | 'R')[]>[]
  /** Games with purchases. */
  itemGames: BuildAgg[]
  starters: BuildAgg<number[]>[]
  cores: BuildAgg<number[]>[]
  situational: BuildAgg<number>[]
  slots: BuildAgg<{ slot: number; item: number }>[]
  boots: BuildAgg<number>[]
  items: BuildAgg<number>[]
}

const ids = (xs: Iterable<number> = []) =>
  sql`array[${sql.join(
    [...xs].map((i) => sql`${i}::int`),
    sql`, `,
  )}]::int[]`

/**
 * A champion's (Data Dragon id) crawled games with a role on `patches`, counted per build block in SQL for the builds merge.
 * Bounded by patch so it uses `matches_crawled_patch`. One scan of the champion's games; each
 * block is `group by role, patch, <key>` with the games and wins. Purchases are classified with `kinds`: starters (distinct, bought
 * before STARTER_BEFORE_SEC, no trinkets), done = legendaries at their first purchase in order (core = first CORE_SIZE, slots =
 * first MAX_SLOTS, situational = the rest), boots = the first boots bought, items = done + boots.
 */
export async function crawledBuildAggregates(
  db: Db,
  championId: string,
  patches: string[],
  kinds: ItemKindIds,
): Promise<CrawledBuildAggregates> {
  const out: CrawledBuildAggregates = {
    base: [],
    spells: [],
    runes: [],
    runeStats: [],
    skills: [],
    itemGames: [],
    starters: [],
    cores: [],
    situational: [],
    slots: [],
    boots: [],
    items: [],
  }
  if (!patches.length) return out
  const [legendary, boots, trinket] = [ids(kinds.legendary), ids(kinds.boots), ids(kinds.trinket)]
  const cnt = sql`count(*)::int as n, (count(*) filter (where win))::int as wins`
  type Row = {
    kind: keyof CrawledBuildAggregates
    role: Role
    patch: string
    n: number
    wins: number
    key: unknown
    x: number | null
  }
  // One scan of the champion's games (`g`); every block below is a group by over it.
  const rows = await db.execute<Row>(sql`with g as materialized (
      select row_number() over () as gid, p.role, m.patch, p.win, p.spells, p.primary_style, p.sub_style, p.perks, p.shards,
        p.skill_order, p.item_purchases
      from matches m join match_participants p on p.match_id = m.id
      where ${crawledGames(patches)} and p.role is not null and p.champion_id = ${championId}),
    sp as (select role, patch, win, spells, (select array_agg(x order by x) from unnest(spells) x) as sorted
      from g where cardinality(spells) = 2),
    pg as (select role, patch, win, primary_style, sub_style, perks, shards,
        (select array_agg(x order by x) from unnest(perks) x) as sorted_perks
      from g where primary_style is not null and sub_style is not null and cardinality(perks) = 6 and cardinality(shards) = 3),
    ig as (select gid, role, patch, win, item_purchases from g where jsonb_array_length(item_purchases) > 0),
    buys as (select gid, role, patch, win, (e.v->>'itemId')::int as id, (e.v->>'atSec')::float8 as sec, e.i
      from ig, jsonb_array_elements(ig.item_purchases) with ordinality e(v, i)),
    done as (select gid, role, patch, win, id, sec, row_number() over (partition by gid order by i) as k
      from (select b.*, min(i) over (partition by gid, id) as first_i from buys b where id = any(${legendary})) x
      where i = first_i),
    pair as (select distinct on (gid) gid, role, patch, win, id from buys where id = any(${boots}) order by gid, i)
    select 'base' as kind, role, patch, ${cnt}, null::jsonb as key, null::float8 as x from g group by role, patch
    union all
    -- the value is the most common real D/F order of the pair
    select 'spells', role, patch, ${cnt}, to_jsonb(mode() within group (order by spells)), null from sp group by role, patch, sorted
    union all
    select 'runes', role, patch, ${cnt}, jsonb_build_object('primaryStyle', primary_style, 'subStyle', sub_style,
        'perks', min(perks), 'shards', shards), null
      from pg group by role, patch, primary_style, sub_style, sorted_perks, shards
    union all
    select 'runeStats', role, patch, ${cnt}, jsonb_build_object('id', id, 'shard', shard), null from (
        select role, patch, win, u as id, null::text as shard from pg, unnest(perks) u
        union all
        select role, patch, win, s.id, (array['offense', 'flex', 'defense'])[s.i] from pg, unnest(shards) with ordinality s(id, i)
      ) q group by role, patch, id, shard
    union all
    select 'skills', role, patch, ${cnt}, to_jsonb(skill_order), null
      from g where cardinality(skill_order) > 0 group by role, patch, skill_order
    union all
    select 'itemGames', role, patch, ${cnt}, null::jsonb, null::float8 from ig group by role, patch
    union all
    select 'starters', role, patch, ${cnt}, to_jsonb(s), null from (
        select gid, role, patch, win, array_agg(distinct id order by id) as s from buys
        where sec < ${STARTER_BEFORE_SEC} and not id = any(${trinket}) group by gid, role, patch, win
      ) q group by role, patch, s
    union all
    select 'cores', role, patch, ${cnt}, to_jsonb(c), null from (
        select gid, role, patch, win, array_agg(id order by k) as c from done where k <= ${CORE_SIZE} group by gid, role, patch, win
      ) q group by role, patch, c
    union all
    select 'situational', role, patch, ${cnt}, to_jsonb(id), null from done where k > ${CORE_SIZE} group by role, patch, id
    union all
    select 'slots', role, patch, ${cnt}, jsonb_build_object('slot', k, 'item', id), sum(sec)::float8
      from done where k <= ${MAX_SLOTS} group by role, patch, k, id
    union all
    select 'boots', role, patch, ${cnt}, to_jsonb(id), null from pair group by role, patch, id
    union all
    select 'items', role, patch, ${cnt}, to_jsonb(id), null from (
        select gid, role, patch, win, id from done union select gid, role, patch, win, id from pair
      ) q group by role, patch, id`)
  for (const r of rows) {
    const { kind, ...agg } = r
    ;(out[kind] as unknown[]).push(agg)
  }
  return out
}

export type CrawlerCoverage = Record<TierRegion, { builds: [number, number]; matchups: [number, number] }>

/**
 * Admin Crawler panel: per tier-list region (Emerald+, `patch`), how many champion + role rows (builds + tier list) and champion
 * vs opponent + role pairings the crawler is primary for (≥ CRAWLER_MIN_GAMES crawled games), out of the rows the merged tier
 * list / matchups have. Every crawled game is Emerald+, so no bracket join. Heavy (scans the patch's crawled games): cache it.
 */
export async function crawlerCoverage(db: Db, patch: string): Promise<CrawlerCoverage> {
  const games = (extra: SQL, groupBy: SQL) =>
    sql`select region, (count(*) filter (where g >= ${CRAWLER_MIN_GAMES}))::int as n from (
      select r.region, count(*) as g from matches m
        join match_participants p on p.match_id = m.id ${extra}
        join (values ${regionTable}) r(platform, region) on r.platform = m.platform
      where ${crawledGames([patch])} and p.role is not null
      group by r.region, ${groupBy}) x group by region`
  const [builds, matchups, tierTotals, matchupTotals] = await Promise.all([
    db.execute<{ region: TierRegion; n: number }>(games(sql``, sql`p.champion_id, p.role`)),
    db.execute<{ region: TierRegion; n: number }>(
      games(
        sql`join match_participants o on o.match_id = m.id and o.team <> p.team and o.role = p.role`,
        sql`p.champion_id, o.champion_id, p.role`,
      ),
    ),
    db
      .select({ region: tierStats.region, n: sql<number>`count(*)::int` })
      .from(tierStats)
      .where(and(eq(tierStats.bracket, 'EMERALD_PLUS'), eq(tierStats.patch, patch)))
      .groupBy(tierStats.region),
    db
      .select({ region: matchupStats.region, n: sql<number>`count(*)::int` })
      .from(matchupStats)
      .where(and(eq(matchupStats.bracket, 'EMERALD_PLUS'), eq(matchupStats.patch, patch)))
      .groupBy(matchupStats.region),
  ])
  const by = (rows: Iterable<{ region: TierRegion; n: number }>) => new Map([...rows].map((r) => [r.region, r.n]))
  const [b, m, bt, mt] = [by(builds), by(matchups), by(tierTotals), by(matchupTotals)]
  return Object.fromEntries(
    tierRegionSchema.options.map((r) => [
      r,
      // A merged row exists for every crawled one (a scraper's rows or the crawler's own), so the primary count never exceeds the total.
      {
        builds: [b.get(r) ?? 0, Math.max(bt.get(r) ?? 0, b.get(r) ?? 0)],
        matchups: [m.get(r) ?? 0, Math.max(mt.get(r) ?? 0, m.get(r) ?? 0)],
      },
    ]),
  ) as CrawlerCoverage
}
