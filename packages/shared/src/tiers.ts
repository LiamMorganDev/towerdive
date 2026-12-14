import { z } from 'zod'
import { buildSourceIdSchema, championKeySchema, patchSchema } from './builds.ts'
import { roleSchema } from './profile.ts'

/** Rank brackets the tier list offers (docs/BUILD_SOURCES.md "Tier list + matchups" has each source's id). */
export const tierBracketSchema = z.enum(['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS'])
export type TierBracket = z.infer<typeof tierBracketSchema>
export const DEFAULT_BRACKET: TierBracket = 'ALL'

/** Regions the tier list offers. GLOBAL = every region the source tracks. */
export const tierRegionSchema = z.enum(['GLOBAL', 'KR', 'EUW', 'NA', 'EUNE'])
export type TierRegion = z.infer<typeof tierRegionSchema>
export const DEFAULT_REGION: TierRegion = 'EUW'

/** towerdive's own champion tier (docs/BUILD_SOURCES.md "Tier formula"): a champion grade, never a player rating. */
export const tierLetterSchema = z.enum(['S+', 'S', 'A', 'B', 'C', 'D'])
export type TierLetter = z.infer<typeof tierLetterSchema>

/** Data Dragon champion id, e.g. "Aatrox", "MonkeyKing". */
const championIdSchema = z.string().min(1)
const count = z.number().int().min(0)
const rate = z.number().min(0).max(1)

const scope = {
  role: roleSchema,
  bracket: tierBracketSchema,
  region: tierRegionSchema,
  patch: patchSchema,
}

/** One source's matchup sample: `championKey` won `wins` of `games` against `opponentKey` in its lane. */
export const matchupCandidateSchema = z
  .object({
    source: buildSourceIdSchema,
    championKey: championKeySchema,
    opponentKey: championKeySchema,
    ...scope,
    games: count,
    wins: count,
    /** Mean lane lead at 15 min from `championKey`'s side (negative = behind). u.gg only. */
    goldAt15: z.number().nullable(),
    xpAt15: z.number().nullable(),
    csAt15: z.number().nullable(),
  })
  .refine((m) => m.wins <= m.games, { message: 'wins > games (source column order flipped?)' })
export type MatchupCandidate = z.infer<typeof matchupCandidateSchema>

/** What one source says about one champion × role in one bracket × region × patch. */
export const tierCandidateSchema = z
  .object({
    source: buildSourceIdSchema,
    championKey: championKeySchema,
    ...scope,
    games: count,
    wins: count,
    /** Share of games the champion was picked in this role; null when the source doesn't say (u.gg). */
    pickRate: rate.nullable(),
    banRate: rate.nullable(),
  })
  .refine((m) => m.wins <= m.games, { message: 'wins > games (source column order flipped?)' })
export type TierCandidate = z.infer<typeof tierCandidateSchema>

/** One source's whole answer for one fetch: tier rows plus whatever matchup rows it carries. */
export type TierFetch = { tiers: TierCandidate[]; matchups: MatchupCandidate[] }

/**
 * One adapter per site (SPEC §2). op.gg answers one region × bracket per call (every champion), u.gg one
 * champion per call (every region × bracket); each adapter loops its own units through a throttled fetch.
 */
export interface TierSource {
  id: z.infer<typeof buildSourceIdSchema>
  /** Every tier + matchup row the source has for one patch ("16.24"); null when it doesn't serve that patch yet. */
  fetchPatch(patch: string, championKeys: number[]): Promise<TierFetch | null>
}

const opponentSchema = z.object({
  championKey: championKeySchema,
  championId: championIdSchema,
  games: count,
  wins: count,
})

/** A merged tier-list row (`tier_stats`). */
export const tierRowSchema = z
  .object({
    championKey: championKeySchema,
    championId: championIdSchema,
    ...scope,
    games: count,
    wins: count,
    /** op.gg's pick / ban rate; null when only u.gg has the row. */
    pickRate: rate.nullable(),
    banRate: rate.nullable(),
    tier: tierLetterSchema,
    /** Formula score the tier comes from (docs/BUILD_SOURCES.md "Tier formula"). */
    score: z.number(),
    /** 1-based place in its role, ordered by tier then win rate. */
    rank: z.number().int().min(1),
    /** Places moved since the previous patch (positive = up); null when the champion wasn't ranked then. */
    rankDelta: z.number().int().nullable(),
    /** Up to 3 worst lane matchups, worst first. */
    counters: z.array(opponentSchema).max(3),
    sources: z.array(z.object({ source: buildSourceIdSchema, games: count })),
    updatedAt: z.iso.datetime(),
  })
  .refine((r) => r.wins <= r.games)
export type TierRow = z.infer<typeof tierRowSchema>

/** A merged lane matchup (`matchup_stats`), from `championKey`'s side. */
export const matchupRowSchema = z.object({
  championKey: championKeySchema,
  championId: championIdSchema,
  opponentKey: championKeySchema,
  opponentId: championIdSchema,
  ...scope,
  games: count,
  wins: count,
  goldAt15: z.number().nullable(),
  xpAt15: z.number().nullable(),
  csAt15: z.number().nullable(),
  updatedAt: z.iso.datetime(),
})
export type MatchupRow = z.infer<typeof matchupRowSchema>

/* ── API ── */

/** "All" tab or one role. */
export const tierRoleFilterSchema = z.union([z.literal('ALL'), roleSchema])
export type TierRoleFilter = z.infer<typeof tierRoleFilterSchema>

const scopeQuery = z.object({
  bracket: tierBracketSchema.default(DEFAULT_BRACKET),
  region: tierRegionSchema.default(DEFAULT_REGION),
  /** Omitted = newest stored patch. */
  patch: patchSchema.optional(),
  /** "euw/Name-TAG": whose own record to add. */
  me: z.string().max(60).optional(),
})
/** `GET /tiers` query. */
export const tierQuerySchema = scopeQuery.extend({ role: tierRoleFilterSchema.default('ALL') })
export type TierQuery = z.infer<typeof tierQuerySchema>
/** `GET /matchups/:championKey` query. */
export const matchupQuerySchema = scopeQuery.extend({ role: roleSchema })
/** `GET /matchups/:a/:b` query; no role = the role they meet in most. */
export const vsQuerySchema = scopeQuery.extend({ role: roleSchema.optional() })

/** The player's own ranked (Solo/Duo + Flex) record this season on one champion × role. */
export const youChampionSchema = z.object({ championId: championIdSchema, role: roleSchema, games: count, wins: count })
export type YouChampion = z.infer<typeof youChampionSchema>

/** The player's own ranked record as one champion against a lane opponent. */
export const youMatchupSchema = z.object({ opponentId: championIdSchema, games: count, wins: count })
export type YouMatchup = z.infer<typeof youMatchupSchema>

export const youGameSchema = z.object({
  id: z.string(),
  result: z.enum(['WIN', 'LOSS']),
  kills: count,
  deaths: count,
  assists: count,
  playedAt: z.iso.datetime(),
})
export type YouGame = z.infer<typeof youGameSchema>

export const tiersResponseSchema = z.object({
  rows: z.array(tierRowSchema),
  meta: z.object({
    role: tierRoleFilterSchema,
    bracket: tierBracketSchema,
    region: tierRegionSchema,
    /** The patch shown; null when nothing is stored at all yet. */
    patch: patchSchema.nullable(),
    /** Stored patches, newest first. */
    patches: z.array(patchSchema),
    /** Matches behind the whole bracket × region × patch (every role). */
    games: count,
    sources: z.array(z.object({ source: buildSourceIdSchema, games: count })),
    fetchedAt: z.iso.datetime().nullable(),
    /** True when this bracket × region × patch has no rows yet (first pull pending). */
    notFetched: z.boolean(),
    /** When the daily pull should next run; null before the first ever run. */
    nextRunAt: z.iso.datetime().nullable(),
  }),
  /** Null when no `me` was sent or that profile isn't stored. */
  you: z.array(youChampionSchema).nullable(),
})
export type TiersResponse = z.infer<typeof tiersResponseSchema>

export const matchupsResponseSchema = z.object({
  patch: patchSchema.nullable(),
  rows: z.array(matchupRowSchema),
  you: z.array(youMatchupSchema).nullable(),
})
export type MatchupsResponse = z.infer<typeof matchupsResponseSchema>

export const vsResponseSchema = z.object({
  patch: patchSchema.nullable(),
  role: roleSchema.nullable(),
  /** Roles where both champions have a stored matchup, in Role Order. */
  roles: z.array(roleSchema),
  matchup: matchupRowSchema.nullable(),
  you: z.object({ games: count, wins: count, matches: z.array(youGameSchema) }).nullable(),
  asOf: z.iso.datetime(),
})
export type VsResponse = z.infer<typeof vsResponseSchema>

/** `GET /profiles/:platform/:riotId/vs-champions` query: the role you're playing (lane record). */
export const vsChampionsQuerySchema = z.object({ role: roleSchema })
/**
 * Your ranked record (Solo/Duo + Flex, this season, remakes out, stored games only) against each enemy champion:
 * `games/wins` with it anywhere on the enemy team, `lane*` with it as your lane opponent in the queried role.
 */
export const vsChampionRowSchema = z.object({
  opponentId: championIdSchema,
  games: count,
  wins: count,
  laneGames: count,
  laneWins: count,
})
export type VsChampionRow = z.infer<typeof vsChampionRowSchema>
/** Empty rows when the profile isn't stored (the route never queues a refresh). */
export const vsChampionsResponseSchema = z.object({ rows: z.array(vsChampionRowSchema) })
export type VsChampionsResponse = z.infer<typeof vsChampionsResponseSchema>
