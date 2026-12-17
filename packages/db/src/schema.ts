// Drizzle schema. Keep in lockstep with the Zod schemas in @towerdive/shared (docs/ARCHITECTURE.md).
import type {
  AuditAction,
  AuditDetails,
  AuditTargetType,
  AuthProvider,
  ChampionPoolEntry,
  ItemPurchase,
  MergedBuild,
  PastRank,
  Platform,
  ProfileSourceId,
  Queue,
  QueueFilter,
  Rank,
  RankQueue,
  RankSnapshot,
  Role,
  SessionClient,
  SiteSettings,
  SkillOrder,
  SquadIconType,
  SquadSeasonDefault,
  SquadThemeId,
  Team,
  TierBracket,
  TierLetter,
  TierRegion,
  TierRow,
  UserSettings,
} from '@towerdive/shared'
import { sql } from 'drizzle-orm'
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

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
    /** `rankSchema` (Solo/Duo), null = unranked. */
    rank: jsonb('rank').$type<Rank | null>(),
    /** `rankSchema` (Flex), null = unranked. */
    flexRank: jsonb('flex_rank').$type<Rank | null>(),
    /** `pastRankSchema`: last season's final Solo/Duo rank, null = unranked or unknown. */
    lastSeasonRank: jsonb('last_season_rank').$type<PastRank | null>(),
    /** `pastRankSchema`: last season's final Flex rank, null = unranked or unknown. */
    lastSeasonFlexRank: jsonb('last_season_flex_rank').$type<PastRank | null>(),
    /** `championPoolEntrySchema[]`, current season ranked. */
    championPool: jsonb('champion_pool').$type<ChampionPoolEntry[]>().notNull(),
    /** Sources that answered on the last refresh. */
    sources: jsonb('sources').$type<ProfileSourceId[]>().notNull(),
    refreshedAt: timestamp('refreshed_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('riot_accounts_platform_riot_id_key').on(t.platform, t.riotIdKey),
    // Serves the search-as-you-type prefix match (`like 'abc%'`), which a plain btree can't under a non-C collation.
    index('riot_accounts_riot_id_key_prefix').on(t.platform, t.riotIdKey.op('text_pattern_ops')),
    // Serves the fuzzy match (`q <% riot_id_key`, pg_trgm word similarity) for typos and doubled letters.
    index('riot_accounts_riot_id_key_trgm').using('gin', t.riotIdKey.op('gin_trgm_ops')),
  ],
)

/** A finished 5v5 PvP match (derived; raw payloads are never stored). */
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
    /** `matchCrawlSchema`: ladder tier the crawler sampled the game from (brackets derive from it); null when not crawled. */
    tierBracket: text('tier_bracket').$type<RankSnapshot['tier']>(),
    /** Ingested by the Riot crawler (pruned outside the kept patches unless a profile references it). */
    crawled: boolean('crawled').notNull().default(false),
    /** `matchCrawlSchema`: when the crawler stored the row; null when not crawled. */
    crawledAt: timestamp('crawled_at', { withTimezone: true }),
  },
  (t) => [
    index('matches_season').on(t.season),
    index('matches_crawled_patch').on(t.patch).where(sql`${t.crawled}`),
    // Admin crawler panel: matches crawled today (per platform) and per day.
    index('matches_crawled_at').on(t.platform, t.crawledAt).where(sql`${t.crawled}`),
    // Serves the same-game lookup (platform + start time ±60 s) when an `opgg:` and a Riot-id copy are reconciled.
    index('matches_platform_started').on(t.platform, t.startedAt),
  ],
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
    /** null on role-less queues (ARAM, URF, rotating modes). */
    role: text('role').$type<Role>(),
    win: boolean('win').notNull(),
    kills: integer('kills').notNull(),
    deaths: integer('deaths').notNull(),
    assists: integer('assists').notNull(),
    cs: integer('cs').notNull(),
    damage: integer('damage').notNull(),
    gold: integer('gold').notNull(),
    visionScore: integer('vision_score').notNull(),
    items: integer('items').array().notNull(),
    /** Summoner spell ids [d, f]; null when no source gave them (op.gg and Riot do) or rows stored before 2026-12-16. */
    spells: integer('spells').array().$type<[number, number]>(),
    /** Keystone perk id and secondary tree style id; null like `spells`. */
    keystone: integer('keystone'),
    subStyle: integer('sub_style'),
    /** towerdive's own 1–10 post-game placement. */
    placement: integer('placement').notNull(),
    // Riot crawler / match-v5 timeline columns (`participantTimelineSchema`); null on scraper rows.
    /** Primary tree style id (secondary = `subStyle`, keystone = `perks[0]`). */
    primaryStyle: integer('primary_style'),
    /** 4 primary perks (keystone first) then 2 secondary. */
    perks: integer('perks').array(),
    /** Offense, flex, defense stat shard ids. */
    shards: integer('shards').array(),
    /** Ability levelled at each level-up, from level 1. */
    skillOrder: text('skill_order').array().$type<SkillOrder['levels']>(),
    /** Items bought in order with the game second (undo/sell applied). */
    itemPurchases: jsonb('item_purchases').$type<ItemPurchase[]>(),
    goldAt15: integer('gold_at_15'),
    csAt15: integer('cs_at_15'),
    xpAt15: integer('xp_at_15'),
    laneOpponentPuuid: text('lane_opponent_puuid'),
    laneOpponentChampionId: text('lane_opponent_champion_id'),
    /** Source that wrote the row; null on rows stored before 2026-12-16. */
    source: text('source').$type<ProfileSourceId>(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.slot] }), index('match_participants_puuid').on(t.puuid)],
)

/** Players in the Riot crawler's ladder sample (`crawlPlayerSchema`). Refreshed by the daily ladder sync per platform. */
export const crawlPlayers = pgTable(
  'crawl_players',
  {
    platform: text('platform').$type<Platform>().notNull(),
    puuid: text('puuid').notNull(),
    tier: text('tier').$type<RankSnapshot['tier']>().notNull(),
    /** null for Master and above. */
    division: text('division').$type<RankSnapshot['division']>(),
    /** Last ladder sync that listed them; older = fell off the ladder (or below Emerald). */
    ladderSeenAt: timestamp('ladder_seen_at', { withTimezone: true }).notNull(),
    /** null = never crawled; sampling picks the oldest first per tier. */
    lastCrawledAt: timestamp('last_crawled_at', { withTimezone: true }),
    /** Start of the newest ingested match; the next ids call asks only for newer games. */
    matchCursor: timestamp('match_cursor', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.platform, t.puuid] }),
    // Round-robin sampling: per platform + tier, never-crawled / oldest first.
    index('crawl_players_sample').on(t.platform, t.tier, t.lastCrawledAt.asc().nullsFirst()),
  ],
)

/** Admin switch per crawled platform (`crawlPlatformSchema`); no row = running. Read by sampling and the ladder sync. */
export const crawlPlatforms = pgTable('crawl_platforms', {
  platform: text('platform').$type<Platform>().primaryKey(),
  paused: boolean('paused').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})

/**
 * Rank snapshots per queue (Solo/Duo, Flex) for the season card. A row is written only when the rank or record changes, so peak and
 * movement start the first time towerdive sees the player. No FK: a Riot ID move deletes the account row, not this.
 * Retention: current + previous season, like matches.
 */
export const rankHistory = pgTable(
  'rank_history',
  {
    puuid: text('puuid').notNull(),
    /** `rankQueueSchema`; rows from before 2026-12-14 are Solo/Duo. */
    queue: text('queue').$type<RankQueue>().notNull().default('RANKED_SOLO_5x5'),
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
  (t) => [primaryKey({ columns: [t.puuid, t.queue, t.takenAt] }), index('rank_history_season').on(t.season)],
)

/**
 * Per-game LP the desktop reported from the League client's end-of-game (`POST /lp-reports`, unauthenticated). Used
 * only once `verified`: saveProfile reconciles a report against Riot data (match stored, the player played it, ranked
 * queue, < 24 h old, and the span's deltas sum to the next rank_history snapshot's diff); spans that don't reconcile
 * are deleted. Keyed by Riot ID: LCU puuids differ from the stored ones. First report per game wins.
 */
export const lpReports = pgTable(
  'lp_reports',
  {
    platform: text('platform').$type<Platform>().notNull(),
    /** lower("gameName#tagLine"), like `riot_accounts.riot_id_key`. */
    riotIdKey: text('riot_id_key').notNull(),
    /** `<PLATFORM>_<gameId>`. No FK: a report can arrive before its match is stored. */
    matchId: text('match_id').notNull(),
    queue: text('queue').$type<RankQueue>().notNull(),
    lpDelta: integer('lp_delta').notNull(),
    /** Rank after the game. */
    tier: text('tier').$type<RankSnapshot['tier']>().notNull(),
    division: text('division').$type<RankSnapshot['division']>(),
    lp: integer('lp').notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    reportedAt: timestamp('reported_at', { withTimezone: true }).notNull(),
    verified: boolean('verified').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.riotIdKey, t.matchId] }), index('lp_reports_player').on(t.platform, t.riotIdKey)],
)

/** One merged tier-list row per champion × role × bracket × region × patch (`tierRowSchema`). Current + previous patch kept. */
export const tierStats = pgTable(
  'tier_stats',
  {
    championKey: integer('champion_key').notNull(),
    /** Data Dragon id ("Aatrox"), so own match rows (stored by id) join without a lookup. */
    championId: text('champion_id').notNull(),
    role: text('role').$type<Role>().notNull(),
    bracket: text('bracket').$type<TierBracket>().notNull(),
    region: text('region').$type<TierRegion>().notNull(),
    patch: text('patch').notNull(),
    games: integer('games').notNull(),
    wins: integer('wins').notNull(),
    pickRate: real('pick_rate'),
    banRate: real('ban_rate'),
    tier: text('tier').$type<TierLetter>().notNull(),
    score: doublePrecision('score').notNull(),
    rank: integer('rank').notNull(),
    rankDelta: integer('rank_delta'),
    counters: jsonb('counters').$type<TierRow['counters']>().notNull(),
    sources: jsonb('sources').$type<TierRow['sources']>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ name: 'tier_stats_pk', columns: [t.championKey, t.role, t.bracket, t.region, t.patch] }),
    index('tier_stats_scope').on(t.bracket, t.region, t.patch, t.role),
  ],
)

/** One merged lane matchup per champion × opponent × role × bracket × region × patch (`matchupRowSchema`). */
export const matchupStats = pgTable(
  'matchup_stats',
  {
    championKey: integer('champion_key').notNull(),
    championId: text('champion_id').notNull(),
    opponentKey: integer('opponent_key').notNull(),
    opponentId: text('opponent_id').notNull(),
    role: text('role').$type<Role>().notNull(),
    bracket: text('bracket').$type<TierBracket>().notNull(),
    region: text('region').$type<TierRegion>().notNull(),
    patch: text('patch').notNull(),
    games: integer('games').notNull(),
    wins: integer('wins').notNull(),
    /** Mean lane lead at 15 min from the champion's side; null when no source had it (op.gg). */
    goldAt15: real('gold_at_15'),
    xpAt15: real('xp_at_15'),
    csAt15: real('cs_at_15'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({
      name: 'matchup_stats_pk',
      columns: [t.championKey, t.opponentKey, t.role, t.bracket, t.region, t.patch],
    }),
    index('matchup_stats_scope').on(t.championKey, t.bracket, t.region, t.patch),
  ],
)

// ─── Accounts (SPEC §4) ───

/** A towerdive account (Discord/Google OAuth; never a Riot sign-in). */
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  /** Provider display name at the last sign-in. */
  displayName: text('display_name').notNull(),
  /** Provider avatar at the last sign-in, null = none. */
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})

/** One provider identity. Identities with the same verified email share a user (decided 2026-12-11). */
export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    provider: text('provider').$type<AuthProvider>().notNull(),
    providerUserId: text('provider_user_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Lower-cased; null when the provider gave none. */
    email: text('email'),
    emailVerified: boolean('email_verified').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.providerUserId] }),
    index('oauth_accounts_user').on(t.userId),
    index('oauth_accounts_email').on(t.email),
  ],
)

/** A signed-in device. The JWT carries this id; deleting the row signs that device out. 90-day sliding expiry. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    client: text('client').$type<SessionClient>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_user').on(t.userId)],
)

/** Synced settings, one row per user (`userSettingsSchema`, every key optional). */
export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  data: jsonb('data').$type<UserSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})

/** A League account linked through the desktop app. A puuid has one owner (latest link wins); one primary per user. */
export const userRiotLinks = pgTable(
  'user_riot_links',
  {
    puuid: text('puuid').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<Platform>().notNull(),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    /** From the League client; the stored profile's icon wins when there is one. */
    profileIconId: integer('profile_icon_id'),
    isPrimary: boolean('is_primary').notNull(),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    /** This profile shows its customisation. */
    showLook: boolean('show_look').notNull().default(true),
    /** Listed in the user's other profiles' alts menu. */
    listAsAlt: boolean('list_as_alt').notNull().default(true),
    /** Writes desktop presence (`td:presence:<puuid>`) for people who favourited it. */
    shareStatus: boolean('share_status').notNull().default(true),
  },
  (t) => [index('user_riot_links_user').on(t.userId)],
)

/**
 * One linked account's profile customisation (`profileCustomisationSchema`); no row = never saved. Keyed by user + puuid,
 * not the link, so an unlink + relink keeps it and a link moving to another user starts blank. Deleted with the user.
 */
export const profileCustomisations = pgTable(
  'profile_customisations',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    puuid: text('puuid').notNull(),
    /** Data Dragon champion id; null (with splash_skin) = most-played default splash. */
    splashChampion: text('splash_champion'),
    splashSkin: integer('splash_skin'),
    /** Splash vertical position, 0-100 (CSS object-position y %); null = the header default. */
    splashFocusY: integer('splash_focus_y'),
    /** Theme id; null = no repaint. */
    theme: text('theme'),
    favChampions: text('fav_champions').array().notNull().default([]),
    bio: text('bio').notNull().default(''),
    /** Theme motif strength over the header, 0-100 %. */
    textureStrength: integer('texture_strength').notNull().default(60),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.puuid] })],
)

/**
 * puuids a user has ever linked, so the "Linked …" toast shows only the first time (unlink + silent relink stays quiet).
 * Deleted with the user.
 */
export const userRiotLinkHistory = pgTable(
  'user_riot_link_history',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    puuid: text('puuid').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.puuid] })],
)

/**
 * A saved player (= followed). Keyed by platform + lower-case Riot ID so an unstored profile still saves. Cap 20.
 * `position` = the user's manual order (0 = top; new favourites go to the bottom).
 */
export const favourites = pgTable(
  'favourites',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<Platform>().notNull(),
    /** lower("gameName#tagLine"), like `riot_accounts.riot_id_key`. */
    riotIdKey: text('riot_id_key').notNull(),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    /** Filled when the profile was stored at save time. */
    puuid: text('puuid'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.platform, t.riotIdKey] })],
)

// ─── Squads (SPEC §3.1) ───

/** An owner-made, public, linkable group of 2–10 Riot accounts on one platform. Cap 5 owned per user. */
export const squads = pgTable(
  'squads',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    tagline: text('tagline').notNull().default(''),
    /** Uppercase clan tag (empty or 2–5 ASCII alphanumeric). */
    tag: text('tag').notNull().default(''),
    /** Explicit Data Dragon profile icon id; null = auto or non-profile icon. Synced with iconType='profile'. */
    iconId: integer('icon_id'),
    /** Explicit League icon kind ('profile' | 'champion' | 'item' | 'rune' | 'spell'); paired with iconValue. */
    iconType: text('icon_type').$type<SquadIconType>(),
    /** Explicit League icon value (id or perk path); paired with iconType. */
    iconValue: text('icon_value'),
    /** Theme id from THEMES; null = no visit-layer repaint. */
    theme: text('theme').$type<SquadThemeId>(),
    /** Data Dragon champion id for hero splash; paired with splashSkin. */
    splashChampion: text('splash_champion'),
    /** Skin number for hero splash; paired with splashChampion. */
    splashSkin: integer('splash_skin'),
    /** Splash vertical position, 0-100 (CSS object-position y %); null = the header default. */
    splashFocusY: integer('splash_focus_y'),
    /** Theme motif strength over the hero, 0-100 %. */
    textureStrength: integer('texture_strength').notNull().default(60),
    /** Up to 3 unique Data Dragon champion ids shown in the hero. */
    signatureChampions: text('signature_champions').array().notNull().default([]),
    /** Default queue filter applied when visiting without an explicit `q` param. */
    defaultQueue: text('default_queue').$type<QueueFilter>(),
    /** Default season filter applied when visiting without an explicit `season` param. */
    defaultSeason: text('default_season').$type<SquadSeasonDefault>(),
    /** Default lineup size (`min` filter, 3-10) applied when visiting without `min` / `with`; null = 2+. */
    defaultMin: integer('default_min'),
    platform: text('platform').$type<Platform>().notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('squads_owner_id').on(t.ownerId)],
)

/** One Riot account in a squad. Keyed by lower-case Riot ID so unstored profiles can be added; puuid filled when known. */
export const squadMembers = pgTable(
  'squad_members',
  {
    squadId: text('squad_id')
      .notNull()
      .references(() => squads.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<Platform>().notNull(),
    /** lower("gameName#tagLine"), like `riot_accounts.riot_id_key`. */
    riotIdKey: text('riot_id_key').notNull(),
    gameName: text('game_name').notNull(),
    tagLine: text('tag_line').notNull(),
    puuid: text('puuid'),
    /** Owner-set position tag; null = auto (most common role in squad games). */
    role: text('role').$type<Role>(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.squadId, t.riotIdKey] }), index('squad_members_puuid').on(t.puuid)],
)

// ─── Admin panel ───

/** Site-wide settings (`siteSettingsSchema`): one row, id 1. No row = `SITE_SETTINGS_DEFAULTS`. */
export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey(),
  data: jsonb('data').$type<SiteSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  /** Admin user id. No FK: the setting outlives the admin. */
  updatedBy: text('updated_by'),
})

/** Every admin action (`auditRowSchema`). No FKs: rows outlive their admin and target. Pruned after 1 year. */
export const adminAudit = pgTable(
  'admin_audit',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    adminId: text('admin_id').notNull(),
    action: text('action').$type<AuditAction>().notNull(),
    targetType: text('target_type').$type<AuditTargetType>().notNull(),
    targetId: text('target_id').notNull(),
    /** Name at the time, so a deleted user still reads. */
    targetLabel: text('target_label').notNull(),
    details: jsonb('details').$type<AuditDetails>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('admin_audit_created_at').on(t.createdAt), index('admin_audit_target_id').on(t.targetId)],
)
