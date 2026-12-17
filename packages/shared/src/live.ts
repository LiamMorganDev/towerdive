import { z } from 'zod'
import {
  type Platform,
  platformSchema,
  type RiotId,
  rankSchema,
  riotIdSchema,
  roleSchema,
  teamSchema,
} from './profile.ts'

// Live game (SPEC §3.1): spectator-v5 via the worker. Policy gate (SPEC §5): only what the game itself shows
// (Riot IDs, champions, spells, runes, bans, game time) plus official rank, mastery and stored post-game records.

export const LIVE_QUEUE = 'live'

/** A spectator check: `full` also fetches ranks, mastery and records for all ten players (the live page). */
export const liveJobSchema = z.object({ platform: platformSchema, riotId: riotIdSchema, full: z.boolean() })
export type LiveJob = z.infer<typeof liveJobSchema>

/** One job id per player and depth; BullMQ ids can't contain ":". */
export const liveJobId = (platform: Platform, riotId: RiotId, full: boolean) =>
  `live_${full ? 'game' : 'status'}_${platform}_${encodeURIComponent(`${riotId.gameName}#${riotId.tagLine}`.toLowerCase())}`

/** How long a check answers repeat requests (profile views, page polls) before Riot is asked again. */
export const LIVE_CACHE_MS = 60_000
/** Loading in (the player's desktop says in game, Riot doesn't list it yet): a "not in a game" answer lasts only this long. */
export const LIVE_LOADING_CACHE_MS = 10_000
/** A "not in a game" answer: the live page re-checks this often. */
export const LIVE_IDLE_CACHE_MS = 30_000

export const liveParticipantSchema = z.object({
  team: teamSchema,
  /** Inferred from Smite, ranked history and champion shares. Null for ties or outside Summoner's Rift. */
  role: roleSchema.nullable(),
  championKey: z.number().int(),
  /** Data Dragon id, e.g. "Ahri". */
  championId: z.string(),
  championName: z.string(),
  spells: z.tuple([z.number().int(), z.number().int()]),
  keystone: z.number().int().nullable(),
  subStyle: z.number().int().nullable(),
  /** The game hides this player: no name, no lookups (SPEC §5). */
  hidden: z.boolean(),
  /** Loose: spectator Riot IDs aren't re-validated. */
  riotId: z.object({ gameName: z.string(), tagLine: z.string() }).nullable(),
  /** Solo/Duo, null = unranked (or hidden). */
  rank: rankSchema.nullable(),
  /** Ranked Solo/Duo, Flex + 5s games on this champion this season from stored games; null = no towerdive profile. */
  record: z.object({ games: z.number().int(), wins: z.number().int() }).nullable(),
  /** Only fetched when there is no record to show. */
  mastery: z.object({ level: z.number().int(), points: z.number().int() }).nullable(),
  /** The player whose game this is. */
  subject: z.boolean(),
})
export type LiveParticipant = z.infer<typeof liveParticipantSchema>

export const liveGameSchema = z.object({
  gameId: z.number(),
  platform: platformSchema,
  queueId: z.number().int().nullable(),
  mapId: z.number().int(),
  /** null while players are still loading in. */
  startedAt: z.iso.datetime().nullable(),
  bans: z.array(z.object({ team: teamSchema, championKey: z.number().int() })),
  participants: z.array(liveParticipantSchema),
})
export type LiveGame = z.infer<typeof liveGameSchema>

export const liveStatusSchema = z.discriminatedUnion('inGame', [
  z.object({ inGame: z.literal(false), checkedAt: z.iso.datetime() }),
  z.object({
    inGame: z.literal(true),
    checkedAt: z.iso.datetime(),
    queueId: z.number().int().nullable(),
    startedAt: z.iso.datetime().nullable(),
    championKey: z.number().int(),
    championName: z.string(),
    /** Only on a `full` check. */
    game: liveGameSchema.nullable(),
  }),
])
export type LiveStatus = z.infer<typeof liveStatusSchema>

/**
 * The player's own desktop app says they're in champ select or loading in (presence, Status on). Public, phase and
 * start time only: no champions or bans (SPEC §5). Lets the live page wait through champ select, then the game loading.
 */
export const liveClientPhaseSchema = z.object({ state: z.enum(['champSelect', 'inGame']), since: z.iso.datetime() })
export type LiveClientPhase = z.infer<typeof liveClientPhaseSchema>

/** GET /live/:platform/:riotId[?full=1]. queued = checking; not_found = no such Riot ID; failed = Riot down or no key. */
export const liveResponseSchema = z.object({
  state: z.enum(['queued', 'ready', 'not_found', 'failed']),
  live: liveStatusSchema.nullable(),
  /** Absent / null = no desktop presence to go on. */
  client: liveClientPhaseSchema.nullish(),
})
export type LiveResponse = z.infer<typeof liveResponseSchema>

/** Queue names shown on the live page; others read "Custom game" / the map name. */
export const liveQueueLabel: Record<number, string> = {
  400: 'Normal Draft',
  420: 'Ranked Solo/Duo',
  430: 'Normal Blind',
  440: 'Ranked Flex',
  450: 'ARAM',
  480: 'Swiftplay',
  490: 'Quickplay',
  700: 'Clash',
  900: 'ARURF',
  1700: 'Arena',
}
export const liveMapLabel: Record<number, string> = { 11: "Summoner's Rift", 12: 'Howling Abyss', 30: 'Arena' }
