import { z } from 'zod'
import { authProviderSchema } from './account.ts'
import { platformSchema, queueFilterSchema, queueSchema, roleSchema } from './profile.ts'
import { slugify } from './slug.ts'

// Squads contracts (SPEC §3.1). Lockstep with packages/db/src/schema.ts (`squads`, `squad_members`).

export const SQUADS_CAP = 5
export const SQUAD_MEMBERS_MIN = 2
export const SQUAD_MEMBERS_MAX = 10
export const SQUAD_NAME_MIN = 3
export const SQUAD_NAME_MAX = 32
export const SQUAD_TAGLINE_MAX = 100
export const SQUAD_BEST_MIN_GAMES = 3
export const SQUAD_ENEMY_MIN_GAMES = 3

/** Fixed role display and tie-break order. */
export const ROLE_ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const

const count = z.number().int().min(0)
const nonAllQueueFilterSchema = queueFilterSchema.exclude(['ALL'])
export type SquadQueueGroup = z.infer<typeof nonAllQueueFilterSchema>

/** URL-safe slug for a squad member ("Name#TAG" → "name-tag"). */
export const squadMemberSlug = (gameName: string, tagLine: string): string => `${slugify(gameName)}-${slugify(tagLine)}`

/** Canonical lowercase lookup key for a Riot ID ("name#tag"). */
export const squadRiotIdKey = (gameName: string, tagLine: string): string => `${gameName}#${tagLine}`.toLowerCase()

// ─── Inputs ───

export const squadMemberInputSchema = z.object({
  gameName: z.string().trim().min(3).max(16),
  tagLine: z.string().trim().min(3).max(5),
  role: roleSchema.nullable().optional().default(null),
})
export type SquadMemberInput = z.infer<typeof squadMemberInputSchema>

const uniqueMembers = (ms: SquadMemberInput[]) =>
  new Set(ms.map((m) => squadRiotIdKey(m.gameName, m.tagLine))).size === ms.length

export const squadInputSchema = z.object({
  name: z.string().trim().min(SQUAD_NAME_MIN).max(SQUAD_NAME_MAX),
  tagline: z.string().trim().max(SQUAD_TAGLINE_MAX).optional().default(''),
  iconId: z.number().int().min(0).nullable().optional().default(null),
  platform: platformSchema,
  members: z
    .array(squadMemberInputSchema)
    .min(SQUAD_MEMBERS_MIN)
    .max(SQUAD_MEMBERS_MAX)
    .refine(uniqueMembers, 'duplicate member'),
})
export type SquadInput = z.infer<typeof squadInputSchema>

export const squadPatchSchema = z
  .object({
    name: z.string().trim().min(SQUAD_NAME_MIN).max(SQUAD_NAME_MAX).optional(),
    tagline: z.string().trim().max(SQUAD_TAGLINE_MAX).optional(),
    iconId: z.number().int().min(0).nullable().optional(),
    members: z
      .array(squadMemberInputSchema)
      .min(SQUAD_MEMBERS_MIN)
      .max(SQUAD_MEMBERS_MAX)
      .refine(uniqueMembers, 'duplicate member')
      .optional(),
  })
  .refine(
    (p) => p.name !== undefined || p.tagline !== undefined || p.iconId !== undefined || p.members !== undefined,
    'nothing to change',
  )
export type SquadPatch = z.infer<typeof squadPatchSchema>

// ─── Core entities ───

export const squadMemberSchema = z.object({
  riotIdKey: z.string(),
  slug: z.string(),
  gameName: z.string(),
  tagLine: z.string(),
  puuid: z.string().nullable(),
  /** Owner-set position tag; null = auto. */
  role: roleSchema.nullable(),
  profileIconId: z.number().int().min(0).nullable(),
  addedAt: z.iso.datetime(),
})
export type SquadMember = z.infer<typeof squadMemberSchema>

export const squadSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  /** Explicitly chosen icon id; null = auto. */
  iconId: z.number().int().min(0).nullable(),
  /** Resolved icon id (explicit iconId, else owner's primary linked icon, else first member's icon). */
  effectiveIconId: z.number().int().min(0).nullable(),
  platform: platformSchema,
  ownerId: z.string(),
  ownerName: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  members: z.array(squadMemberSchema),
})
export type Squad = z.infer<typeof squadSchema>

/** Compact squad card for My squads and Navbar dropdown. */
export const squadSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  iconId: z.number().int().min(0).nullable(),
  effectiveIconId: z.number().int().min(0).nullable(),
  platform: platformSchema,
  ownerId: z.string(),
  ownerName: z.string(),
  memberCount: count,
  memberIcons: z.array(z.number().int().min(0).nullable()),
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type SquadSummary = z.infer<typeof squadSummarySchema>

/** Compact row for the Squads panel on a player's profile. */
export const profileSquadSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  platform: platformSchema,
  effectiveIconId: z.number().int().min(0).nullable(),
  memberCount: count,
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100).nullable(),
})
export type ProfileSquad = z.infer<typeof profileSquadSchema>

/** `GET /me/squads`. */
export const mySquadsSchema = z.object({
  cap: z.number().int().positive(),
  owned: z.array(squadSummarySchema),
  memberOf: z.array(squadSummarySchema),
})
export type MySquads = z.infer<typeof mySquadsSchema>

/** `GET /me/squad-suggestions` item: top "with" players from primary account's Encounters. */
export const squadSuggestionSchema = z.object({
  gameName: z.string(),
  tagLine: z.string(),
  riotIdKey: z.string(),
  puuid: z.string().nullable(),
  platform: platformSchema,
  profileIconId: z.number().int().min(0).nullable(),
  gamesTogether: z.number().int().min(1),
  wins: count,
  losses: count,
})
export type SquadSuggestion = z.infer<typeof squadSuggestionSchema>

// ─── Squad page stats & filters ───

export const squadSeasonFilterSchema = z.enum(['all', 'this', 'last'])
export type SquadSeasonFilter = z.infer<typeof squadSeasonFilterSchema>

export const squadFiltersSchema = z.object({
  /** Member slugs (or riotIdKeys) that must be on the team. */
  with: z.array(z.string()).default([]),
  /** When true, ONLY the `with` members from the squad played on that team. */
  exact: z.boolean().default(false),
  /** Size preset: at least `min` squad members on the same team (2..10). */
  min: z.number().int().min(SQUAD_MEMBERS_MIN).max(SQUAD_MEMBERS_MAX).optional(),
  /** Queue group filter; 'ALL' = every queue. */
  q: queueFilterSchema.default('ALL'),
  /** 'all' = this + last season, 'this' = newest season, 'last' = previous season. */
  season: squadSeasonFilterSchema.default('all'),
})
export type SquadFilters = z.infer<typeof squadFiltersSchema>

export const squadTotalsSchema = z.object({
  /** Decided games (remakes excluded). */
  games: count,
  wins: count,
  losses: count,
  remakes: count,
  /** 0–100; null when games === 0. */
  winRate: z.number().min(0).max(100).nullable(),
})
export type SquadTotals = z.infer<typeof squadTotalsSchema>

const squadMemberRefSchema = z.object({
  riotIdKey: z.string(),
  slug: z.string(),
  gameName: z.string(),
  tagLine: z.string(),
  profileIconId: z.number().int().min(0).nullable(),
})
export type SquadMemberRef = z.infer<typeof squadMemberRefSchema>

export const squadMemberStatsSchema = squadMemberRefSchema.extend({
  puuid: z.string().nullable(),
  setRole: roleSchema.nullable(),
  autoRole: roleSchema.nullable(),
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100).nullable(),
  kills: z.number().min(0),
  deaths: z.number().min(0),
  assists: z.number().min(0),
  kda: z.number().min(0),
  /** 0–100 average team damage share across squad games; null when no decided games or team damage is 0. */
  damageShare: z.number().min(0).max(100).nullable(),
  topChamps: z
    .array(z.object({ championId: z.string(), championName: z.string(), games: z.number().int().min(1), wins: count }))
    .max(3),
})
export type SquadMemberStats = z.infer<typeof squadMemberStatsSchema>

export const squadPairSchema = z.object({
  members: z.tuple([squadMemberRefSchema, squadMemberRefSchema]),
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100),
  /** True only for the top pair when decided games >= 3 and there are multiple pairs (not a duo). */
  best: z.boolean(),
})
export type SquadPair = z.infer<typeof squadPairSchema>

export const squadLineupSchema = z.object({
  members: z.array(squadMemberRefSchema).min(2),
  isEveryone: z.boolean(),
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100),
  /** True only for the highest-WR qualifying lineup with decided games >= 3 and multiple lineups. */
  best: z.boolean(),
})
export type SquadLineup = z.infer<typeof squadLineupSchema>

export const squadModeSchema = z.object({
  queue: nonAllQueueFilterSchema,
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100),
})
export type SquadMode = z.infer<typeof squadModeSchema>

export const squadComboSchema = z.object({
  champions: z.tuple([
    z.object({ championId: z.string(), championName: z.string() }),
    z.object({ championId: z.string(), championName: z.string() }),
  ]),
  games: count,
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100),
})
export type SquadCombo = z.infer<typeof squadComboSchema>

export const squadEnemySchema = z.object({
  championId: z.string(),
  championName: z.string(),
  games: z.number().int().min(SQUAD_ENEMY_MIN_GAMES),
  wins: count,
  losses: count,
  winRate: z.number().min(0).max(100),
})
export type SquadEnemy = z.infer<typeof squadEnemySchema>

export const squadRecentMemberSchema = squadMemberRefSchema.extend({
  role: roleSchema.nullable(),
  championId: z.string(),
  championName: z.string(),
  kills: count,
  deaths: count,
  assists: count,
})
export type SquadRecentMember = z.infer<typeof squadRecentMemberSchema>

export const squadRecentGameSchema = z.object({
  matchId: z.string(),
  queue: queueSchema,
  queueGroup: nonAllQueueFilterSchema,
  startedAt: z.iso.datetime(),
  durationSec: z.number().int().positive(),
  win: z.boolean(),
  remake: z.boolean(),
  /** Squad members who played on the squad's team, in Role Order. */
  members: z.array(squadRecentMemberSchema).min(2),
  /** First member's Riot ID for opening match detail via `/profiles/:platform/:riotId/matches/:matchId`. */
  firstMemberRiotId: z.object({ gameName: z.string(), tagLine: z.string() }),
})
export type SquadRecentGame = z.infer<typeof squadRecentGameSchema>

export const squadViewerRoleSchema = z.enum(['owner', 'member', 'visitor'])
export type SquadViewerRole = z.infer<typeof squadViewerRoleSchema>

export const squadPageSchema = z.object({
  squad: squadSchema,
  viewerRole: squadViewerRoleSchema,
  lastRefreshedAt: z.iso.datetime().nullable(),
  refreshing: z.boolean(),
  asOf: z.iso.datetime(),
  availableQueues: z.array(nonAllQueueFilterSchema),
  availableSeasons: z.array(z.number().int()),
  totals: squadTotalsSchema,
  members: z.array(squadMemberStatsSchema),
  pairs: z.array(squadPairSchema),
  lineups: z.array(squadLineupSchema),
  modes: z.array(squadModeSchema),
  combos: z.array(squadComboSchema),
  enemies: z.array(squadEnemySchema),
  recent: z.array(squadRecentGameSchema),
})
export type SquadPage = z.infer<typeof squadPageSchema>

// ─── Admin ───

export const adminUserSquadSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  platform: platformSchema,
  iconId: z.number().int().min(0).nullable(),
  effectiveIconId: z.number().int().min(0).nullable(),
  memberCount: count,
  gamesTogether: count,
  relation: z.enum(['owner', 'member']),
})
export type AdminUserSquad = z.infer<typeof adminUserSquadSchema>

export const adminSquadRowSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  platform: platformSchema,
  effectiveIconId: z.number().int().min(0).nullable(),
  ownerId: z.string(),
  ownerName: z.string(),
  memberCount: count,
  gamesTogether: count,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type AdminSquadRow = z.infer<typeof adminSquadRowSchema>

export const adminSquadsSchema = z.object({
  total: count,
  rows: z.array(adminSquadRowSchema),
})
export type AdminSquads = z.infer<typeof adminSquadsSchema>

export const adminSquadPatchSchema = z
  .object({
    name: z.string().trim().min(SQUAD_NAME_MIN).max(SQUAD_NAME_MAX).optional(),
    ownerId: z.string().min(1).optional(),
  })
  .refine((p) => p.name !== undefined || p.ownerId !== undefined, 'nothing to change')
export type AdminSquadPatch = z.infer<typeof adminSquadPatchSchema>

export const adminSquadAddMemberSchema = squadMemberInputSchema
export type AdminSquadAddMember = z.infer<typeof adminSquadAddMemberSchema>

export const adminSquadDetailBaseSchema = z.object({
  squad: squadSchema,
  ownerProviders: z.array(authProviderSchema),
  gamesTogether: count,
})
