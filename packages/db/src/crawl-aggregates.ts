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

/** One crawled participant row of a champion, the columns a build is derived from (any may be null, see DATA_SOURCES.md). */
export type CrawledBuildRow = {
  role: Role
  patch: string
  win: boolean
  spells: number[] | null
  primaryStyle: number | null
  subStyle: number | null
  perks: number[] | null
  shards: number[] | null
  skillOrder: string[] | null
  itemPurchases: { itemId: number; atSec: number }[] | null
}

/**
 * Every crawled game of one champion (Data Dragon id) that has a role, on `patches`, for the builds merge.
 * Bounded by patch so it uses `matches_crawled_patch`.
 * shortcut: rows are read whole and counted in TS (item purchases need item data); move to SQL when a champion passes ~100k rows.
 */
export async function crawledBuildRows(db: Db, championId: string, patches: string[]): Promise<CrawledBuildRow[]> {
  if (!patches.length) return []
  const rows = await db.execute<{
    role: Role
    patch: string
    win: boolean
    spells: number[] | null
    primary_style: number | null
    sub_style: number | null
    perks: number[] | null
    shards: number[] | null
    skill_order: string[] | null
    item_purchases: CrawledBuildRow['itemPurchases']
  }>(sql`select p.role, m.patch, p.win, p.spells, p.primary_style, p.sub_style, p.perks, p.shards, p.skill_order,
      p.item_purchases
    from matches m join match_participants p on p.match_id = m.id
    where ${crawledGames(patches)} and p.role is not null and p.champion_id = ${championId}`)
  return [...rows].map((r) => ({
    role: r.role,
    patch: r.patch,
    win: r.win,
    spells: r.spells,
    primaryStyle: r.primary_style,
    subStyle: r.sub_style,
    perks: r.perks,
    shards: r.shards,
    skillOrder: r.skill_order,
    itemPurchases: r.item_purchases,
  }))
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
