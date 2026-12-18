import { z } from 'zod'
import { accountRankSchema, profileCustomisationSchema } from './account.ts'
import { championKeySchema, patchSchema } from './builds.ts'
import { participantTimelineSchema } from './crawl.ts'
import {
  championSeasonStatsSchema,
  type Platform,
  pastRankSchema,
  platformSchema,
  profileSchema,
  type RiotId,
  rankedQueueSchema,
  rankSchema,
  riotIdSchema,
  roleSchema,
  teamSchema,
} from './profile.ts'
import { type ProfileSourceId, profileSourceIdSchema } from './source-id.ts'

/** Summoner spells + runes as a source saw them; undefined = the source doesn't expose them. */
const kitShape = {
  spells: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(),
  keystone: z.number().int().min(0).optional(),
  subStyle: z.number().int().min(0).optional(),
}

export { type ProfileSourceId, profileSourceIdSchema }

const count = z.number().int().min(0)

/** One player in one match as a source saw it. Champion by numeric key; the worker maps it to Data Dragon. */
export const participantCandidateSchema = z.object({
  /** u.gg doesn't expose puuids. */
  puuid: z.string().min(1).nullable(),
  gameName: z.string(),
  tagLine: z.string(),
  /** Data Dragon profile icon; null when the source doesn't expose it (u.gg). */
  profileIconId: z.number().int().min(0).nullable(),
  championKey: championKeySchema,
  team: teamSchema,
  /** null/undefined on role-less queues (ARAM, URF, rotating modes) or when a source didn't assign one. */
  role: roleSchema.nullable().optional(),
  win: z.boolean(),
  kills: count,
  deaths: count,
  assists: count,
  /** Lane minions + jungle monsters. */
  cs: count,
  damage: count,
  gold: count,
  visionScore: count,
  /** Six item slots then the trinket; 0 = empty. */
  items: z.array(count).length(7),
  ...kitShape,
  /** Riot copies only: perks, shards, timeline stats and lane opponent, stored as the row's crawler columns (`source` 'riot'). */
  detail: participantTimelineSchema.optional(),
})
export type ParticipantCandidate = z.infer<typeof participantCandidateSchema>

/** A finished 5v5 PvP match with all 10 players. */
export const matchCandidateSchema = z.object({
  /** Riot match-v5 id ("KR_8421752997") when the source knows it; op.gg only has its own opaque id. */
  riotMatchId: z
    .string()
    .regex(/^[A-Z0-9]+_\d+$/)
    .nullable(),
  sourceMatchId: z.string().min(1),
  queueId: z.number().int(),
  patch: patchSchema,
  startedAt: z.iso.datetime(),
  durationSec: z.number().int().positive(),
  remake: z.boolean(),
  /** Team that took the first dragon (null = nobody); undefined = the source can't tell. */
  firstDragon: teamSchema.nullable().optional(),
  participants: z.array(participantCandidateSchema).length(10),
})
export type MatchCandidate = z.infer<typeof matchCandidateSchema>

/** Season ranked champion stats per queue. `role` is null when the source doesn't split by role (op.gg). */
export const championStatCandidateSchema = z.object({
  championKey: championKeySchema,
  role: roleSchema.nullable(),
  queue: rankedQueueSchema,
  games: z.number().int().positive(),
  wins: count,
  /** Full-season totals; null when the source gives games and wins only. */
  stats: championSeasonStatsSchema.nullable(),
})
export type ChampionStatCandidate = z.infer<typeof championStatCandidateSchema>

/** A Riot match id a source lists without the 10-player detail; `startedAt` when it says when the game began. */
export const matchRefSchema = z.object({
  riotMatchId: z.string().regex(/^[A-Z0-9]+_\d+$/),
  startedAt: z.iso.datetime().optional(),
})
export type MatchRef = z.infer<typeof matchRefSchema>

/** What one source says about one player. `undefined` = the source has no opinion; `null` = it says "none". */
export const profileCandidateSchema = z.object({
  source: profileSourceIdSchema,
  puuid: z.string().min(1).nullable(),
  riotId: riotIdSchema,
  level: z.number().int().min(1).nullable(),
  profileIconId: z.number().int().min(0).nullable(),
  /** Ranked Solo/Duo; null = unranked. */
  rank: rankSchema.nullable().optional(),
  /** Ranked Flex; null = unranked. */
  flexRank: rankSchema.nullable().optional(),
  /** Last season's final Solo/Duo rank; null = unranked then. Only u.gg's season ids map to years. */
  lastSeasonRank: pastRankSchema.nullable().optional(),
  /** Last season's final Flex rank (u.gg). */
  lastSeasonFlexRank: pastRankSchema.nullable().optional(),
  championPool: z.array(championStatCandidateSchema).optional(),
  /** Newest first. May skip matches listed in `knownMatchIds`. */
  matches: z.array(matchCandidateSchema),
  /** Ids without detail (Blitz, xdx). Never stored on their own; the merge only uses a timed one to give a detailed game its Riot id. */
  matchRefs: z.array(matchRefSchema).optional(),
})
export type ProfileCandidate = z.infer<typeof profileCandidateSchema>

export type FetchProfileOptions = {
  /** Riot match ids already stored with full detail; a source may skip fetching them again. */
  knownMatchIds: ReadonlySet<string>
  /** Ask the site to re-pull from Riot first (the Update button), instead of reading what it has. */
  renew: boolean
  /** How many of the newest games to list: `RECENT_GAMES` on a routine refresh, `HISTORY_GAMES` to backfill. */
  depth: number
}

/** Games a routine refresh lists per source (one page on every site). */
export const RECENT_GAMES = 20
/** Games a deep refresh pages back to: first refresh, Update button, admin full refresh. Matches the profile's read window. */
export const HISTORY_GAMES = 100

/** One adapter per site (SPEC §2). Resolves null when the site doesn't know the player. */
export interface ProfileSource {
  id: Exclude<ProfileSourceId, 'riot'>
  fetchProfile(platform: Platform, riotId: RiotId, opts: FetchProfileOptions): Promise<ProfileCandidate | null>
}

/** BullMQ queue for profile refreshes (api enqueues, worker consumes). */
export const PROFILES_QUEUE = 'profiles'

export const profileRefreshJobSchema = z.object({
  platform: platformSchema,
  riotId: riotIdSchema,
  /** true from the Update button: also asks op.gg / u.gg to re-pull from Riot. */
  renew: z.boolean(),
  /**
   * recent = newest page per source (refresh on view, live game, squads); deep = page back `HISTORY_GAMES`
   * (first view, Update button); full = deep + every game's detail fetched again, stored or not (admin).
   */
  history: z.enum(['recent', 'deep', 'full']).default('recent'),
  /** true from a found live game: no backfill and no timelines (a later refresh fills them), queued ahead of other refreshes. */
  light: z.boolean().optional(),
})
export type ProfileRefreshJob = z.infer<typeof profileRefreshJobSchema>
export type RefreshHistory = ProfileRefreshJob['history']

/** One job id per player, so repeat requests while one is pending don't pile up. BullMQ ids can't contain ":". */
export const profileJobId = (platform: Platform, riotId: RiotId) =>
  `profile_${platform}_${encodeURIComponent(`${riotId.gameName}#${riotId.tagLine}`.toLowerCase())}`

/** idle = nothing running; queued = waiting or running; not_found = no source knows the Riot ID; failed = sources down. */
export const refreshStateSchema = z.enum(['idle', 'queued', 'not_found', 'failed'])
export type RefreshState = z.infer<typeof refreshStateSchema>

/** Another of the owner's League accounts, listed in the profile's "N other accounts" menu. */
export const profileAltSchema = z.object({
  platform: platformSchema,
  riotId: riotIdSchema,
  profileIconId: z.number().int().min(0).nullable(),
  rank: accountRankSchema.nullable(),
})
export type ProfileAlt = z.infer<typeof profileAltSchema>
/**
 * The towerdive user's customisation on a linked account whose Look is on. Never carries the user id, email, display
 * name or avatar; `alts` holds only links with "List as alt" on.
 */
export const profileOwnerSchema = profileCustomisationSchema.extend({ alts: z.array(profileAltSchema) })
export type ProfileOwner = z.infer<typeof profileOwnerSchema>

/** GET /profiles/:platform/:riotId. `owner` null = not linked to a towerdive user, or its Look is off. */
export const profileResponseSchema = z.object({
  profile: profileSchema.nullable(),
  refresh: refreshStateSchema,
  owner: profileOwnerSchema.nullable().optional(),
})
export type ProfileResponse = z.infer<typeof profileResponseSchema>
