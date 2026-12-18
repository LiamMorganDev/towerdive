import { z } from 'zod'
import { CHAMPION_CLASSES } from './champion-class.ts'

export const platformSchema = z.enum([
  'EUW1',
  'EUN1',
  'NA1',
  'KR',
  'BR1',
  'LA1',
  'LA2',
  'OC1',
  'TR1',
  'RU',
  'JP1',
  'ME1',
  'SG2',
  'TW2',
  'VN2',
])
export type Platform = z.infer<typeof platformSchema>

/** Lower-case region slug used in URLs (web, api, op.gg) → Riot platform. */
export const platformBySlug = {
  euw: 'EUW1',
  eune: 'EUN1',
  na: 'NA1',
  kr: 'KR',
  br: 'BR1',
  lan: 'LA1',
  las: 'LA2',
  oce: 'OC1',
  tr: 'TR1',
  ru: 'RU',
  jp: 'JP1',
  me: 'ME1',
  sg: 'SG2',
  tw: 'TW2',
  vn: 'VN2',
} as const satisfies Record<string, Platform>
export type PlatformSlug = keyof typeof platformBySlug
export const platformSlugSchema = z.enum(Object.keys(platformBySlug) as [PlatformSlug, ...PlatformSlug[]])

export const roleSchema = z.enum(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
export type Role = z.infer<typeof roleSchema>

export const tierSchema = z.enum([
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
])

export const riotIdSchema = z.object({
  gameName: z.string().min(3).max(16),
  tagLine: z.string().min(3).max(5),
})
export type RiotId = z.infer<typeof riotIdSchema>

/**
 * Riot league queues towerdive shows a rank for. Ranked 5s (queue 710) has no rank slot in any source yet (op.gg
 * `league_stats` lists SOLORANKED / FLEXRANKED / ARENA only, probed 2026-12-14), so it isn't here.
 */
export const RANK_QUEUES = ['RANKED_SOLO_5x5', 'RANKED_FLEX_SR'] as const
export const rankQueueSchema = z.enum(RANK_QUEUES)
export type RankQueue = z.infer<typeof rankQueueSchema>

export const rankSchema = z.object({
  queue: rankQueueSchema,
  tier: tierSchema,
  /** null for Master and above. */
  division: z.enum(['I', 'II', 'III', 'IV']).nullable(),
  lp: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
})
export type Rank = z.infer<typeof rankSchema>

/** A rank without the record: a past season's final rank (u.gg gives no W/L for it). */
export const pastRankSchema = rankSchema.pick({ tier: true, division: true, lp: true })
export type PastRank = z.infer<typeof pastRankSchema>

/** A stored rank snapshot (rank_history row) of one queue. */
export const rankSnapshotSchema = rankSchema.omit({ queue: true }).extend({ at: z.iso.datetime() })
export type RankSnapshot = z.infer<typeof rankSnapshotSchema>

/**
 * Season card (SPEC §3.1 Insights): the player's own season in one ranked queue from towerdive's rank snapshots, which
 * start the first time we see the player. Current rank, games and win rate come from `profile.rank` / `flexRank`.
 * Facts only (SPEC §5).
 */
export const seasonCardSchema = z.object({
  /** Snapshots this season (written only when the rank or record changes). Under 2 = no movement yet. */
  snapshots: z.number().int().min(0),
  /** First snapshot this season: when tracking started. */
  start: rankSnapshotSchema.nullable(),
  /** Highest snapshot this season (earliest on ties). */
  peak: rankSnapshotSchema.nullable(),
  /** Net LP on Riot's ladder from `start` to now (divisions 100 LP apart; Master+ LP continues). null under 2 snapshots or unranked now. */
  lpChange: z.number().int().nullable(),
  /** Last season's final rank in this queue (u.gg), null when unranked or unknown. */
  lastSeason: pastRankSchema.nullable(),
})
export type SeasonCard = z.infer<typeof seasonCardSchema>

/** One ranked game under an LP history point (Ranked tab): the owner's own row of a stored match. */
export const lpGameSchema = z.object({
  matchId: z.string(),
  championId: z.string().min(1),
  championName: z.string(),
  role: roleSchema.nullable(),
  result: z.enum(['WIN', 'LOSS']),
  kills: z.number().int().min(0),
  deaths: z.number().int().min(0),
  assists: z.number().int().min(0),
  cs: z.number().int().min(0),
  damage: z.number().int().min(0),
  /** Six item slots then the trinket; 0 = empty. */
  items: z.array(z.number().int().min(0)).length(7),
  durationSec: z.number().int().positive(),
  playedAt: z.iso.datetime(),
})
export type LpGame = z.infer<typeof lpGameSchema>

/**
 * One point on the Ranked tab's LP line (SPEC §3.1): a rank snapshot (or a verified per-game desktop LP report), with
 * the ranked games since the previous point. start = first snapshot this season; game = exactly one game, exact
 * delta; multi = several games, net delta only; nogame = LP moved with no stored game (decay, correction).
 */
export const lpPointSchema = z.object({
  at: z.iso.datetime(),
  tier: tierSchema,
  /** null for Master and above. */
  division: z.enum(['I', 'II', 'III', 'IV']).nullable(),
  lp: z.number().int().min(0),
  kind: z.enum(['start', 'game', 'multi', 'nogame']),
  /** Ladder points from the previous point; null on start. */
  delta: z.number().int().nullable(),
  games: z.array(lpGameSchema),
})
export type LpPoint = z.infer<typeof lpPointSchema>

export const lpHistorySchema = z.object({ solo: z.array(lpPointSchema), flex: z.array(lpPointSchema) })
export type LpHistory = z.infer<typeof lpHistorySchema>

/** 5v5 PvP queues kept in match history (Summoner's Rift + ARAM + rotating 5v5 PvP modes); Arena, Co-op vs AI, Custom, Tutorial and TFT are skipped at ingest. */
export const queueById = {
  400: 'NORMAL_DRAFT',
  420: 'RANKED_SOLO',
  430: 'NORMAL_BLIND',
  440: 'RANKED_FLEX',
  450: 'ARAM',
  480: 'SWIFTPLAY',
  490: 'QUICKPLAY',
  700: 'CLASH',
  /** Ranked 5s (premade team queue): id from CommunityDragon queues.json + a real Blitz aggregate (KR_8274373808), 2026-12-14. */
  710: 'RANKED_5S',
  720: 'ARAM_CLASH',
  900: 'ARURF',
  1020: 'ONE_FOR_ALL',
  1400: 'ULT_SPELLBOOK',
  1900: 'URF',
  2300: 'BRAWL',
  2400: 'ARAM_MAYHEM',
} as const
export const queueSchema = z.enum(Object.values(queueById) as [Queue, ...Queue[]])
export type Queue = (typeof queueById)[keyof typeof queueById]

/** Summoner's Rift queues: single source of truth for SR-only analytics (Insights, Levers, summary) and role assignment. */
export const SUMMONERS_RIFT_QUEUES = [
  'NORMAL_DRAFT',
  'RANKED_SOLO',
  'NORMAL_BLIND',
  'RANKED_FLEX',
  'RANKED_5S',
  'SWIFTPLAY',
  'QUICKPLAY',
  'CLASH',
] as const satisfies readonly Queue[]
const SR_QUEUE_SET: ReadonlySet<Queue> = new Set(SUMMONERS_RIFT_QUEUES)
export const isSummonersRiftQueue = (queue: Queue): boolean => SR_QUEUE_SET.has(queue)

/** Match history queue filter values: collapses the 4 unranked SR queues into NORMAL; every other game type gets its own entry. */
export const queueFilterSchema = z.enum([
  'ALL',
  'RANKED_SOLO',
  'RANKED_FLEX',
  'RANKED_5S',
  'NORMAL',
  'ARAM',
  'CLASH',
  'ARAM_CLASH',
  'ARURF',
  'URF',
  'ONE_FOR_ALL',
  'ULT_SPELLBOOK',
  'BRAWL',
  'ARAM_MAYHEM',
])
export type QueueFilter = z.infer<typeof queueFilterSchema>

const QUEUE_FILTER_BY_QUEUE: Record<Queue, Exclude<QueueFilter, 'ALL'>> = {
  NORMAL_DRAFT: 'NORMAL',
  NORMAL_BLIND: 'NORMAL',
  QUICKPLAY: 'NORMAL',
  SWIFTPLAY: 'NORMAL',
  RANKED_SOLO: 'RANKED_SOLO',
  RANKED_FLEX: 'RANKED_FLEX',
  RANKED_5S: 'RANKED_5S',
  CLASH: 'CLASH',
  ARAM: 'ARAM',
  ARAM_CLASH: 'ARAM_CLASH',
  ARURF: 'ARURF',
  URF: 'URF',
  ONE_FOR_ALL: 'ONE_FOR_ALL',
  ULT_SPELLBOOK: 'ULT_SPELLBOOK',
  BRAWL: 'BRAWL',
  ARAM_MAYHEM: 'ARAM_MAYHEM',
}
export const queueFilterOf = (queue: Queue): Exclude<QueueFilter, 'ALL'> => QUEUE_FILTER_BY_QUEUE[queue]

/** Summoner's Rift queue filter values for the Insights tab. */
export const SR_QUEUE_FILTERS = ['ALL', 'RANKED_SOLO', 'RANKED_FLEX', 'NORMAL', 'CLASH'] as const
export const srQueueFilterSchema = z.enum(SR_QUEUE_FILTERS)
export type SrQueueFilter = z.infer<typeof srQueueFilterSchema>
export type SrQueueSliceKey = Exclude<SrQueueFilter, 'ALL'>

/** Data Dragon champion id, e.g. "Ahri", "MonkeyKing". */
const championIdSchema = z.string().min(1)

const awardSchema = z.enum(['MVP', 'VALOR']).optional()

/** Preserve overall placement. Award only the highest placed player on each team. */
export function teamAward(
  player: Pick<MatchParticipant, 'team' | 'placement'>,
  players: Pick<MatchParticipant, 'team' | 'placement'>[],
  winningTeam: Team,
  remake: boolean,
): MatchParticipant['award'] {
  if (remake || players.some((p) => p.team === player.team && p.placement < player.placement)) return undefined
  return player.team === winningTeam ? 'MVP' : 'VALOR'
}

export const matchSummarySchema = z.object({
  id: z.string(),
  queue: queueSchema,
  championId: championIdSchema,
  championName: z.string(),
  /** null on role-less queues (ARAM, URF, rotating modes). */
  role: roleSchema.nullable(),
  result: z.enum(['WIN', 'LOSS', 'REMAKE']),
  kills: z.number().int().min(0),
  deaths: z.number().int().min(0),
  assists: z.number().int().min(0),
  cs: z.number().int().min(0),
  /** Damage to champions and vision score (the end-game debrief's "vs your games" strip). */
  damage: z.number().int().min(0),
  visionScore: z.number().int().min(0),
  durationSec: z.number().int().positive(),
  playedAt: z.iso.datetime(),
  /** null on role-less queues or when no same-role enemy exists. */
  laneOpponentId: championIdSchema.nullable(),
  laneOpponentName: z.string(),
  /** null when no source could tell (u.gg only has dragon counts) or on non-SR modes. */
  teamFirstDragon: z.boolean().nullable(),
  /** Six item slots then the trinket; 0 = empty. Data Dragon item ids. */
  items: z.array(z.number().int().min(0)).length(7),
  /** Summoner spell ids (Data Dragon `summoner.json` key); null when no source gave them (games stored before 2026-12-16). */
  spells: z.tuple([z.number().int(), z.number().int()]).nullable(),
  /** Keystone perk id and secondary tree style id (`runesReforged.json`); null like `spells`. */
  keystone: z.number().int().nullable(),
  subStyle: z.number().int().nullable(),
  /** Performance rank among all 10 players, computed server-side from the match. */
  placement: z.number().int().min(1).max(10),
  award: awardSchema,
  /** 1-based position of this game in the player's session that day. */
  sessionGame: z.number().int().positive(),
})
export type MatchSummary = z.infer<typeof matchSummarySchema>

export const teamSchema = z.enum(['BLUE', 'RED'])
export type Team = z.infer<typeof teamSchema>

export const matchParticipantSchema = z.object({
  gameName: z.string(),
  tagLine: z.string(),
  championId: championIdSchema,
  championName: z.string(),
  team: teamSchema,
  /** null on role-less queues (ARAM, URF, rotating modes). */
  role: roleSchema.nullable(),
  kills: z.number().int().min(0),
  deaths: z.number().int().min(0),
  assists: z.number().int().min(0),
  cs: z.number().int().min(0),
  damage: z.number().int().min(0),
  gold: z.number().int().min(0),
  visionScore: z.number().int().min(0),
  /** Six item slots then the trinket; 0 = empty. Data Dragon item ids. */
  items: z.array(z.number().int().min(0)).length(7),
  /** Summoner spell ids (Data Dragon `summoner.json` key); null when no source gave them (games stored before 2026-12-16). */
  spells: z.tuple([z.number().int(), z.number().int()]).nullable(),
  /** Keystone perk id and secondary tree style id (`runesReforged.json`); null like `spells`. */
  keystone: z.number().int().nullable(),
  subStyle: z.number().int().nullable(),
  placement: z.number().int().min(1).max(10),
  award: awardSchema,
  isPlayer: z.boolean(),
})
export type MatchParticipant = z.infer<typeof matchParticipantSchema>

/** Full post-game detail for one match, fetched when a history row is opened. */
export const matchDetailSchema = z.object({
  id: z.string(),
  winningTeam: teamSchema,
  durationSec: z.number().int().positive(),
  participants: z.array(matchParticipantSchema).length(10),
})
export type MatchDetail = z.infer<typeof matchDetailSchema>

/** The three ranked Summoner's Rift queues (Champions tab, season pool). */
export const RANKED_QUEUES = ['RANKED_SOLO', 'RANKED_FLEX', 'RANKED_5S'] as const satisfies readonly Queue[]
export const rankedQueueSchema = z.enum(RANKED_QUEUES)
export type RankedQueue = z.infer<typeof rankedQueueSchema>

const total = z.number().int().min(0)
/** Full-season totals for one champion + role + queue. The UI derives averages; never store averages (they don't sum). */
export const championSeasonStatsSchema = z.object({
  kills: total,
  deaths: total,
  assists: total,
  /** Lane minions + jungle monsters. */
  cs: total,
  /** Damage to champions. */
  damage: total,
  gold: total,
  doubleKills: total,
  tripleKills: total,
  quadraKills: total,
  pentaKills: total,
  /** Summed game length; null when the source doesn't give it (u.gg), so CS/min is unknown. */
  seconds: total.nullable(),
})
export type ChampionSeasonStats = z.infer<typeof championSeasonStatsSchema>

/** One champion + role + ranked queue this season. Rows stored before 2026-12-14 lack queue/stats: read as Solo/Duo, no stats. */
export const championPoolEntrySchema = z.object({
  championId: championIdSchema,
  championName: z.string(),
  role: roleSchema,
  queue: rankedQueueSchema.default('RANKED_SOLO'),
  games: z.number().int().positive(),
  wins: z.number().int().min(0),
  /** null when the source gave games and wins only (op.gg): the UI shows "—". */
  stats: championSeasonStatsSchema.nullable().default(null),
})
export type ChampionPoolEntry = z.infer<typeof championPoolEntrySchema>

/** A pattern that moves the player's win rate, with the games that prove it. */
export const winLeverSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** Short, player-facing reading of the lever. */
  note: z.string(),
  games: z.number().int().min(0),
  wins: z.number().int().min(0),
  /** "rate" shows a win %, "record" shows W–L (matchups). */
  display: z.enum(['rate', 'record']),
  matchIds: z.array(z.string()),
})
export type WinLever = z.infer<typeof winLeverSchema>

/** Games and wins over some subset of the player's games. */
export const recordSchema = z.object({
  games: z.number().int().min(0),
  wins: z.number().int().min(0),
})
export type GameRecord = z.infer<typeof recordSchema>

/** The player's record against one lane opponent champion. */
export const matchupSchema = recordSchema.extend({
  championId: championIdSchema,
  championName: z.string(),
  matchIds: z.array(z.string()),
})
export type Matchup = z.infer<typeof matchupSchema>

/** Averages over a set of games. KDA = (kills+assists)/max(deaths,1) over the set's totals; csPerMin = total cs / total minutes. */
const statLineSchema = z.object({
  games: z.number().int().min(0),
  /** Mean deaths per game. */
  deaths: z.number().min(0),
  kda: z.number().min(0),
  csPerMin: z.number().min(0),
  /** Mean game length in minutes. */
  minutes: z.number().min(0),
  /** Games where the first dragon is known (u.gg-only games don't say) and how many your team took. */
  firstDragon: z.object({ known: z.number().int().min(0), taken: z.number().int().min(0) }),
})
export type StatLine = z.infer<typeof statLineSchema>

/** Six Summoner's Rift playstyle axes (SPEC §3.1). */
export const playstyleAxisIdSchema = z.enum(['combat', 'damage', 'farming', 'survival', 'vision', 'economy'])
export type PlaystyleAxisId = z.infer<typeof playstyleAxisIdSchema>

export const playstyleAxisSchema = z.object({
  id: playstyleAxisIdSchema,
  label: z.string(),
  /** 0–100 score calibrated so 50 = typical baseline for the player's main role. */
  score: z.number().int().min(0).max(100),
  /** Primary average readout (e.g. "58% KP · 6.4 K/g"). */
  raw: z.string(),
  /** Average in wins (e.g. "63% KP"), or "—" when there are no wins. */
  winRaw: z.string(),
  /** Average in losses (e.g. "51% KP"), or "—" when there are no losses. */
  lossRaw: z.string(),
  /** One-line plain explanation of what drives this axis. */
  note: z.string(),
})
export type PlaystyleAxis = z.infer<typeof playstyleAxisSchema>

export const playstyleSchema = z.object({
  /** Main role used to calibrate the 50-ring baseline; null when there are no SR games. */
  role: roleSchema.nullable(),
  /** Up to 2 factual standout traits (e.g. "High Damage", "Low Deaths"); empty under 10 games or with no standout. */
  traits: z.array(z.string()).max(2),
  /** Six axes in fixed radar order: combat, damage, farming, survival, vision, economy. Empty when games === 0. */
  axes: z.array(playstyleAxisSchema),
})
export type Playstyle = z.infer<typeof playstyleSchema>

export const championClassSchema = z.enum(CHAMPION_CLASSES)

export const insightsSummarySchema = z.object({
  totalDurationSec: z.number().int().min(0),
  avgKills: z.number().min(0),
  avgDeaths: z.number().min(0),
  avgAssists: z.number().min(0),
  kda: z.number().min(0),
  /** 0–100 average kill participation. */
  kp: z.number().min(0).max(100),
  /** 0–100 average team damage share, null when team damage totals aren't available. */
  dmgShare: z.number().min(0).max(100).nullable(),
  dpm: z.number().min(0),
  csPerMin: z.number().min(0),
  gpm: z.number().min(0),
  vspm: z.number().min(0),
})
export type InsightsSummary = z.infer<typeof insightsSummarySchema>

export const insightsRecentSchema = z.object({
  games: z.number().int().min(1),
  wins: z.number().int().min(0),
  kda: z.number().min(0),
  kp: z.number().min(0).max(100),
  avgDurationSec: z.number().int().min(0),
})
export type InsightsRecent = z.infer<typeof insightsRecentSchema>

export const topChampionSchema = recordSchema.extend({
  championId: championIdSchema,
  championName: z.string(),
  role: roleSchema.nullable(),
  kda: z.number().min(0),
  matchIds: z.array(z.string()),
})
export type TopChampion = z.infer<typeof topChampionSchema>

export const classShareSchema = z.object({
  name: championClassSchema,
  games: z.number().int().min(1),
  pct: z.number().int().min(0).max(100),
})
export type ClassShare = z.infer<typeof classShareSchema>

export const insightsPoolSchema = z.object({
  championsPlayed: z.number().int().min(0),
  mainFocusPct: z.number().int().min(0).max(100),
  top3FocusPct: z.number().int().min(0).max(100),
  top5FocusPct: z.number().int().min(0).max(100),
  topChampions: z.array(topChampionSchema),
  classes: z.array(classShareSchema),
})
export type InsightsPool = z.infer<typeof insightsPoolSchema>

/**
 * Insights sections beyond win levers (SPEC §3.1), from the player's own post-game rows (remakes excluded).
 * Structured facts, not prose; the header summary line (summaryLine in @towerdive/db) is built from them.
 */
export const insightsSchema = z.object({
  /** Games the insights read. */
  games: z.number().int().min(0),
  summary: insightsSummarySchema,
  /** Most recent up-to-20 SR games for Recent vs Overall deltas; null when games === 0. */
  recent20: insightsRecentSchema.nullable(),
  pool: insightsPoolSchema,
  sides: z.object({ blue: recordSchema, red: recordSchema }),
  /** Lane opponents faced 3+ times; best = highest win rate first, worst = lowest first. Never overlapping. */
  matchups: z.object({ best: z.array(matchupSchema), worst: z.array(matchupSchema) }),
  form: z.object({
    /** Newest first, up to 10. */
    recent: z.array(z.enum(['WIN', 'LOSS'])),
    /** The run the player is on now; null without games. */
    streak: z.object({ result: z.enum(['WIN', 'LOSS']), length: z.number().int().positive() }).nullable(),
    longestWin: z.number().int().min(0),
    longestLoss: z.number().int().min(0),
    /** Win rate by position in a session: game 1, 2, 3, then 4 = 4th game or later. */
    bySessionGame: z.array(recordSchema.extend({ game: z.number().int().min(1).max(4) })),
  }),
  winConditions: z.object({ wins: statLineSchema, losses: statLineSchema }),
  playstyle: playstyleSchema,
  /** Roles in Role Order (TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY), only roles played; champions within a role by games desc, then wins desc, then name. */
  roles: z.array(
    recordSchema.extend({
      role: roleSchema,
      matchIds: z.array(z.string()),
      champions: z.array(
        recordSchema.extend({ championId: championIdSchema, championName: z.string(), matchIds: z.array(z.string()) }),
      ),
    }),
  ),
  /** Patches newest first (compare numerically: 16.10 > 16.9). KDA over the patch's totals as above. */
  patches: z.array(recordSchema.extend({ patch: z.string(), kda: z.number().min(0), matchIds: z.array(z.string()) })),
})
export type Insights = z.infer<typeof insightsSchema>

export const insightsQueueSliceSchema = z.object({
  insights: insightsSchema,
  levers: z.array(winLeverSchema),
})
export type InsightsQueueSlice = z.infer<typeof insightsQueueSliceSchema>

/** One clause of the summary line; `text` is the clause as it reads in the line. */
export const summaryPartSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('role'),
    /**
     * only ≥ 90% of games in the top role (or one role), main 60–89%, mostly 40–59%; under 40%: fluid when 3+ roles
     * have 25%+ (or 4+ have 15%+), else flex (top two roles). thin = under 10 games.
     */
    style: z.enum(['only', 'main', 'mostly', 'flex', 'fluid', 'thin']),
    roles: z.array(roleSchema).min(1).max(2),
    /** Games in the top role, out of `of` stored games. */
    games: z.number().int().positive(),
    of: z.number().int().positive(),
    text: z.string(),
  }),
  z.object({
    kind: z.literal('streak'),
    result: z.enum(['WIN', 'LOSS']),
    length: z.number().int().min(3),
    text: z.string(),
  }),
  z.object({
    kind: z.literal('champion'),
    /**
     * otp = one champion in 50%+ of stored games; duo = top two in 60%+ (second 25%+); new = 5+ games and 25%+ of the
     * newest patch with none before it; best = highest win rate with 10+ games and 15%+ of the source's games.
     */
    style: z.enum(['otp', 'duo', 'new', 'best']),
    championId: championIdSchema,
    championName: z.string(),
    games: z.number().int().min(1),
    wins: z.number().int().min(0),
    /** duo only: the second champion. */
    partner: z.object({ championId: championIdSchema, championName: z.string() }).optional(),
    /** season = championPool (whole-season ranked), recent = the stored games. */
    source: z.enum(['season', 'recent']),
    text: z.string(),
  }),
  /** No champion clause fits and 12+ different champions in stored games. */
  z.object({ kind: z.literal('pool'), champions: z.number().int().min(12), text: z.string() }),
])
export type SummaryPart = z.infer<typeof summaryPartSchema>

/** Header summary line (SPEC §3.1): facts from the player's own post-game games, never a rating. null = no games. */
export const summarySchema = z.object({ parts: z.array(summaryPartSchema).min(1).max(3), text: z.string() }).nullable()
export type Summary = z.infer<typeof summarySchema>

/** Wins and losses on one side of an encounter, from the profile owner's view; remakes excluded. */
const sideRecordSchema = z.object({ wins: z.number().int().min(0), losses: z.number().int().min(0) })

/** One player the profile owner met in stored games (SPEC §3.1 Encounters). Post-game rows only. */
export const encounterSchema = z.object({
  /** null when only u.gg had the games (no puuid); then the lowercased Riot ID is the identity. */
  puuid: z.string().nullable(),
  /** From the player's most recent stored game. Not riotIdSchema: scraped rows aren't length-checked. */
  riotId: z.object({ gameName: z.string(), tagLine: z.string() }),
  /** Data Dragon profile icon from their newest game that has one; null when no source gave one. */
  profileIconId: z.number().int().min(0).nullable(),
  /** Solo/Duo rank from their own stored towerdive profile; null without one (match rows carry no ranks). */
  rank: pastRankSchema.nullable(),
  /** Games together, remakes included. */
  games: z.number().int().min(1),
  /** Games on the owner's team / the enemy team, remakes included. */
  withGames: z.number().int().min(0),
  againstGames: z.number().int().min(0),
  remakes: z.number().int().min(0),
  /** Owner's record: with = same team; against = owner's wins and losses vs this player. */
  with: sideRecordSchema,
  against: sideRecordSchema,
  lastSeen: z.iso.datetime(),
  /** Champions they played in these games, most games first. */
  champions: z.array(
    z.object({ championId: championIdSchema, championName: z.string(), games: z.number().int().min(1) }),
  ),
})
export type Encounter = z.infer<typeof encounterSchema>

/**
 * Encounters tab: players met in 2+ of the owner's stored games (all queues, current + last season). `players` is the
 * union of three lists (All: games ≥ 2, With: withGames ≥ 2, Against: againstGames ≥ 2), each sorted by games desc
 * then lastSeen desc and capped at 50; sent in All order.
 */
export const encountersSchema = z.object({
  /** Stored games read. */
  games: z.number().int().min(0),
  /** Size of the uncapped All list (tab count). */
  total: z.number().int().min(0),
  players: z.array(encounterSchema),
})
export type Encounters = z.infer<typeof encountersSchema>

/**
 * Overview "Duo partners" (SPEC §3.1): a player on the owner's team in 5+ of the owner's newest 20 ranked games
 * (remakes excluded from the window). Figures cover every stored game together, from the owner's view.
 */
export const duoPartnerSchema = z.object({
  /** null when only u.gg had the games (no puuid); then the lowercased Riot ID is the identity. */
  puuid: z.string().nullable(),
  riotId: z.object({ gameName: z.string(), tagLine: z.string() }),
  profileIconId: z.number().int().min(0).nullable(),
  /** Solo/Duo rank from their own stored towerdive profile; null without one. */
  rank: pastRankSchema.nullable(),
  /** Games on the owner's team, remakes included. */
  games: z.number().int().min(1),
  remakes: z.number().int().min(0),
  /** Owner's record with them; remakes excluded. */
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  /** Champions they played in these games, most games first. */
  champions: z.array(
    z.object({ championId: championIdSchema, championName: z.string(), games: z.number().int().min(1) }),
  ),
})
export type DuoPartner = z.infer<typeof duoPartnerSchema>

/** A Riot account reference: enough to link to and show a profile. */
export const accountRefSchema = z.object({
  riotId: riotIdSchema,
  platform: platformSchema,
  profileIconId: z.number().int().min(0),
})
export type AccountRef = z.infer<typeof accountRefSchema>

/** Every stored game's record for one queue + champion (match history header; the list itself is the newest 100). */
export const historyRecordSchema = z.object({
  queue: queueSchema,
  championId: championIdSchema,
  /** Incl. remakes. */
  games: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
})
export type HistoryRecord = z.infer<typeof historyRecordSchema>

export const profileSchema = z.object({
  puuid: z.string(),
  riotId: riotIdSchema,
  platform: platformSchema,
  level: z.number().int().min(1),
  /** Data Dragon profile icon id. */
  profileIconId: z.number().int().min(0),
  /** Ranked Solo/Duo; null = unranked. */
  rank: rankSchema.nullable(),
  /** Ranked Flex; null = unranked (older servers don't send it). */
  flexRank: rankSchema.nullable().default(null),
  championPool: z.array(championPoolEntrySchema),
  levers: z.array(winLeverSchema),
  insights: insightsSchema,
  /** Per-SR-queue Insights + Levers slices, populated when 2+ SR queue groups are present. */
  insightsByQueue: z
    .partialRecord(z.enum(['RANKED_SOLO', 'RANKED_FLEX', 'NORMAL', 'CLASH']), insightsQueueSliceSchema)
    .optional(),
  summary: summarySchema,
  /** Solo/Duo season card. */
  season: seasonCardSchema,
  /** Flex season card (same shape, Flex snapshots and last season's Flex rank). */
  flexSeason: seasonCardSchema.default({ snapshots: 0, start: null, peak: null, lpChange: null, lastSeason: null }),
  /** Ranked tab LP lines this season, oldest first; older servers don't send it. */
  lpHistory: lpHistorySchema.default({ solo: [], flex: [] }),
  encounters: encountersSchema,
  /** Duo partners, games together desc then win rate desc; older servers don't send it. */
  duos: z.array(duoPartnerSchema).default([]),
  matches: z.array(matchSummarySchema),
  /** All stored games grouped by queue + champion; older servers don't send it (the header then counts `matches`). */
  historyRecord: z.array(historyRecordSchema).default([]),
  /** When towerdive last refreshed this player from Riot. */
  refreshedAt: z.iso.datetime(),
  /** Server time the response was built; relative times are measured from it. */
  asOf: z.iso.datetime(),
  /** True for generated demo data; the UI labels it. */
  synthetic: z.boolean(),
})
export type Profile = z.infer<typeof profileSchema>
