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
export const SQUAD_TAG_MIN = 2
export const SQUAD_TAG_MAX = 5
export const SQUAD_SIGNATURE_MAX = 3
export const SQUAD_BEST_MIN_GAMES = 3
export const SQUAD_ENEMY_MIN_GAMES = 3

/** Valid theme ids (lockstep with `packages/ui/src/themes/registry.ts`). */
export const SQUAD_THEME_IDS = [
  'towerdive',
  'bandle',
  'bilgewater',
  'demacia',
  'freljord',
  'ionia',
  'ixtal',
  'noxus',
  'piltover',
  'runeterra',
  'shadow-isles',
  'shurima',
  'targon',
  'void',
  'zaun',
  'blessed-isles',
  'camavor',
] as const
export const squadThemeSchema = z.enum(SQUAD_THEME_IDS)
export type SquadThemeId = z.infer<typeof squadThemeSchema>

export const squadIconTypeSchema = z.enum(['profile', 'champion', 'item', 'rune', 'spell'])
export type SquadIconType = z.infer<typeof squadIconTypeSchema>

export const squadIconSchema = z
  .object({
    type: squadIconTypeSchema,
    value: z.string().min(1).max(160),
  })
  .superRefine((icon, ctx) => {
    const v = icon.value
    if (icon.type === 'profile' || icon.type === 'item') {
      if (!/^\d{1,10}$/.test(v)) {
        ctx.addIssue({ code: 'custom', message: `${icon.type} icon value must be a non-negative integer string` })
      }
    } else if (icon.type === 'champion' || icon.type === 'spell') {
      if (!/^[A-Za-z0-9_]{1,60}$/.test(v)) {
        ctx.addIssue({ code: 'custom', message: `${icon.type} icon value must be a safe alphanumeric id` })
      }
    } else if (icon.type === 'rune') {
      if (v.includes('..') || v.startsWith('/') || !/^[A-Za-z0-9/_.-]+$/.test(v)) {
        ctx.addIssue({ code: 'custom', message: 'rune icon value must be a safe DDragon perk path or id' })
      }
    }
  })
export type SquadIcon = z.infer<typeof squadIconSchema>

export const squadTagSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .refine(
    (s) => s === '' || (s.length >= SQUAD_TAG_MIN && s.length <= SQUAD_TAG_MAX && /^[!-~]+$/.test(s)),
    'tag must be empty or 2–5 letters, numbers or symbols (no spaces)',
  )

export const squadSeasonDefaultSchema = z.enum(['all', 'this', 'last'])
export type SquadSeasonDefault = z.infer<typeof squadSeasonDefaultSchema>

/** Data Dragon champion id ("MonkeyKing"), matching `account.ts`. */
const squadChampionIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9]+$/)
  .max(40)

const signatureChampionsSchema = z
  .array(squadChampionIdSchema)
  .max(SQUAD_SIGNATURE_MAX)
  .refine((a) => new Set(a).size === a.length, 'duplicate champion')

/** Header splash vertical position (CSS object-position y %). */
const splashFocusYSchema = z.number().int().min(0).max(100)
const textureStrengthSchema = z.number().int().min(0).max(100)
/** Default lineup size preset ("3+" … "All"); null = 2+. */
const defaultMinSchema = z
  .number()
  .int()
  .min(SQUAD_MEMBERS_MIN + 1)
  .max(SQUAD_MEMBERS_MAX)

const validSplashPair = (champ: string | null | undefined, skin: number | null | undefined) => {
  if (champ === undefined && skin === undefined) return true
  if (champ === undefined || skin === undefined) return false
  return (champ === null) === (skin === null)
}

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

export const squadInputSchema = z
  .object({
    name: z.string().trim().min(SQUAD_NAME_MIN).max(SQUAD_NAME_MAX),
    tagline: z.string().trim().max(SQUAD_TAGLINE_MAX).optional().default(''),
    tag: squadTagSchema.optional().default(''),
    iconId: z.number().int().min(0).nullable().optional().default(null),
    icon: squadIconSchema.nullable().optional().default(null),
    theme: squadThemeSchema.nullable().optional().default(null),
    splashChampion: squadChampionIdSchema.nullable().optional().default(null),
    splashSkin: z.number().int().min(0).max(999).nullable().optional().default(null),
    splashFocusY: splashFocusYSchema.nullable().optional().default(null),
    signatureChampions: signatureChampionsSchema.optional().default([]),
    defaultQueue: queueFilterSchema.nullable().optional().default(null),
    defaultSeason: squadSeasonDefaultSchema.nullable().optional().default(null),
    defaultMin: defaultMinSchema.nullable().optional().default(null),
    platform: platformSchema,
    members: z
      .array(squadMemberInputSchema)
      .min(SQUAD_MEMBERS_MIN)
      .max(SQUAD_MEMBERS_MAX)
      .refine(uniqueMembers, 'duplicate member'),
  })
  .refine((v) => validSplashPair(v.splashChampion, v.splashSkin), 'splashChampion and splashSkin must be paired')
export type SquadInput = z.input<typeof squadInputSchema>

export const squadPatchSchema = z
  .object({
    name: z.string().trim().min(SQUAD_NAME_MIN).max(SQUAD_NAME_MAX).optional(),
    tagline: z.string().trim().max(SQUAD_TAGLINE_MAX).optional(),
    tag: squadTagSchema.optional(),
    iconId: z.number().int().min(0).nullable().optional(),
    icon: squadIconSchema.nullable().optional(),
    theme: squadThemeSchema.nullable().optional(),
    splashChampion: squadChampionIdSchema.nullable().optional(),
    splashSkin: z.number().int().min(0).max(999).nullable().optional(),
    splashFocusY: splashFocusYSchema.nullable().optional(),
    textureStrength: textureStrengthSchema.optional(),
    signatureChampions: signatureChampionsSchema.optional(),
    defaultQueue: queueFilterSchema.nullable().optional(),
    defaultSeason: squadSeasonDefaultSchema.nullable().optional(),
    defaultMin: defaultMinSchema.nullable().optional(),
    members: z
      .array(squadMemberInputSchema)
      .min(SQUAD_MEMBERS_MIN)
      .max(SQUAD_MEMBERS_MAX)
      .refine(uniqueMembers, 'duplicate member')
      .optional(),
  })
  .refine(
    (p) =>
      p.name !== undefined ||
      p.tagline !== undefined ||
      p.tag !== undefined ||
      p.iconId !== undefined ||
      p.icon !== undefined ||
      p.theme !== undefined ||
      p.splashChampion !== undefined ||
      p.splashSkin !== undefined ||
      p.splashFocusY !== undefined ||
      p.textureStrength !== undefined ||
      p.signatureChampions !== undefined ||
      p.defaultQueue !== undefined ||
      p.defaultSeason !== undefined ||
      p.defaultMin !== undefined ||
      p.members !== undefined,
    'nothing to change',
  )
  .refine((p) => validSplashPair(p.splashChampion, p.splashSkin), 'splashChampion and splashSkin must be paired')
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
  tag: z.string(),
  /** Explicitly chosen profile icon id; null = auto or non-profile icon. */
  iconId: z.number().int().min(0).nullable(),
  /** Resolved profile icon id when effectiveIcon is profile-based; null otherwise. */
  effectiveIconId: z.number().int().min(0).nullable(),
  /** Explicitly chosen icon; null = auto. */
  icon: squadIconSchema.nullable(),
  /** Resolved icon (explicit icon, else legacy iconId, else owner's primary linked icon, else first member's icon). */
  effectiveIcon: squadIconSchema.nullable(),
  theme: squadThemeSchema.nullable(),
  splashChampion: squadChampionIdSchema.nullable(),
  splashSkin: z.number().int().min(0).max(999).nullable(),
  /** Splash vertical position, 0 top to 100 bottom; null = the header default. */
  splashFocusY: splashFocusYSchema.nullable(),
  /** Theme motif strength over the hero, 0-100 % (default 60). */
  textureStrength: textureStrengthSchema,
  signatureChampions: signatureChampionsSchema,
  defaultQueue: queueFilterSchema.nullable(),
  defaultSeason: squadSeasonDefaultSchema.nullable(),
  /** Default lineup size (`min` filter) when the URL has no `min` / `with`; null = 2+. */
  defaultMin: defaultMinSchema.nullable(),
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
  tag: z.string(),
  iconId: z.number().int().min(0).nullable(),
  effectiveIconId: z.number().int().min(0).nullable(),
  icon: squadIconSchema.nullable(),
  effectiveIcon: squadIconSchema.nullable(),
  theme: squadThemeSchema.nullable(),
  splashChampion: squadChampionIdSchema.nullable(),
  splashSkin: z.number().int().min(0).max(999).nullable(),
  signatureChampions: signatureChampionsSchema,
  defaultQueue: queueFilterSchema.nullable(),
  defaultSeason: squadSeasonDefaultSchema.nullable(),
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
  tag: z.string(),
  platform: platformSchema,
  effectiveIconId: z.number().int().min(0).nullable(),
  icon: squadIconSchema.nullable(),
  effectiveIcon: squadIconSchema.nullable(),
  theme: squadThemeSchema.nullable(),
  splashChampion: squadChampionIdSchema.nullable(),
  splashSkin: z.number().int().min(0).max(999).nullable(),
  signatureChampions: signatureChampionsSchema,
  defaultQueue: queueFilterSchema.nullable(),
  defaultSeason: squadSeasonDefaultSchema.nullable(),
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
