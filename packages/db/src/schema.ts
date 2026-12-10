// Drizzle schema. Keep in lockstep with the Zod schemas in @towerdive/shared (docs/ARCHITECTURE.md).
import type {
  ChampionPoolEntry,
  MergedBuild,
  PastRank,
  Platform,
  ProfileSourceId,
  Queue,
  Rank,
  RankSnapshot,
  Role,
  Team,
} from '@towerdive/shared'
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

/** One merged build per champion / role / patch (`mergedBuildSchema`); `data` is the full validated object. */
export const mergedBuilds = pgTable(
  'merged_builds',
  {
    championKey: integer('champion_key').notNull(),
    role: text('role').$type<MergedBuild['role']>().notNull(),
    patch: text('patch').notNull(),
    data: jsonb('data').$type<MergedBuild>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.championKey, t.role, t.patch] })],
)

/** A looked-up Riot account: the profile header, rank card and season pool (`profileSchema` minus matches). */
export const riotAccounts = pgTable(
  'riot_accounts',
  {
    puuid: text('puuid').primaryKey(),
    platform: text('platform').$type<Platform>().notNull(),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    /** lower("gameName#tagLine"): how URLs find the account. */
    riotIdKey: text('riot_id_key').notNull(),
    level: integer('level').notNull(),
    profileIconId: integer('profile_icon_id').notNull(),
    /** `rankSchema`, null = unranked. */
    rank: jsonb('rank').$type<Rank | null>(),
    /** `pastRankSchema`: last season's final Solo/Duo rank, null = unranked or unknown. */
    lastSeasonRank: jsonb('last_season_rank').$type<PastRank | null>(),
    /** `championPoolEntrySchema[]`, current season ranked. */
    championPool: jsonb('champion_pool').$type<ChampionPoolEntry[]>().notNull(),
    /** Sources that answered on the last refresh. */
    sources: jsonb('sources').$type<ProfileSourceId[]>().notNull(),
    refreshedAt: timestamp('refreshed_at', { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex('riot_accounts_platform_riot_id_key').on(t.platform, t.riotIdKey)],
)

/** A finished Summoner's Rift match (derived; raw payloads are never stored). */
export const matches = pgTable(
  'matches',
  {
    /** Riot match id ("KR_8421752997"), or "opgg:<hash>" when only op.gg had the game. */
    id: text('id').primaryKey(),
    platform: text('platform').$type<Platform>().notNull(),
    queue: text('queue').$type<Queue>().notNull(),
    patch: text('patch').notNull(),
    /** Patch major = Riot season (16 = 2026). Retention keeps the newest two. */
    season: integer('season').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    durationSec: integer('duration_sec').notNull(),
    remake: boolean('remake').notNull(),
    winningTeam: text('winning_team').$type<Team>().notNull(),
    /** Team that took the first dragon, "NONE", or null when no source could tell. */
    firstDragon: text('first_dragon').$type<Team | 'NONE'>(),
  },
  (t) => [index('matches_season').on(t.season)],
)

/** One player in one match (`matchParticipantSchema` + puuid/win). */
export const matchParticipants = pgTable(
  'match_participants',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    /** 0–4 blue, 5–9 red. */
    slot: integer('slot').notNull(),
    /** null when only u.gg had the game (it doesn't expose puuids); the profile owner always has one. */
    puuid: text('puuid'),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    /** Data Dragon profile icon at the time of the game; null when the source didn't say (u.gg, rows stored before it was kept). */
    profileIconId: integer('profile_icon_id'),
    championId: text('champion_id').notNull(),
    championName: text('champion_name').notNull(),
    team: text('team').$type<Team>().notNull(),
    role: text('role').$type<Role>().notNull(),
    win: boolean('win').notNull(),
    kills: integer('kills').notNull(),
    deaths: integer('deaths').notNull(),
    assists: integer('assists').notNull(),
    cs: integer('cs').notNull(),
    damage: integer('damage').notNull(),
    gold: integer('gold').notNull(),
    visionScore: integer('vision_score').notNull(),
    items: integer('items').array().notNull(),
    /** towerdive's own 1–10 post-game placement (1 = MVP). */
    placement: integer('placement').notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.slot] }), index('match_participants_puuid').on(t.puuid)],
)

/**
 * Solo/Duo rank snapshots for the season card. A row is written only when the rank or record changes, so peak and
 * movement start the first time towerdive sees the player. No FK: a Riot ID move deletes the account row, not this.
 * Retention: current + previous season, like matches.
 */
export const rankHistory = pgTable(
  'rank_history',
  {
    puuid: text('puuid').notNull(),
    /** Patch major of the newest stored match at the time (same scale as `matches.season`). */
    season: integer('season').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull(),
    tier: text('tier').$type<RankSnapshot['tier']>().notNull(),
    /** null for Master and above. */
    division: text('division').$type<RankSnapshot['division']>(),
    lp: integer('lp').notNull(),
    wins: integer('wins').notNull(),
    losses: integer('losses').notNull(),
  },
  (t) => [primaryKey({ columns: [t.puuid, t.takenAt] }), index('rank_history_season').on(t.season)],
)
