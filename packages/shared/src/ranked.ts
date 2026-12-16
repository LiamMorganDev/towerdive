import { z } from 'zod'
import { platformSchema, tierSchema } from './profile.ts'

/** Reports older than this (game end → receipt) are refused, and a report verifies only for a game this fresh. */
export const LP_REPORT_MAX_AGE_MS = 24 * 60 * 60_000

/**
 * `POST /lp-reports` (unauthenticated): the desktop's own exact LP change for one ranked game, from the League
 * client's end-of-game. Own data only (SPEC §5). Stored unverified; used only after the server reconciles it with
 * Riot data (docs/ARCHITECTURE.md § LP reports). The player is identified by Riot ID: LCU puuids differ from the
 * stored (source) puuids.
 */
export const lpReportSchema = z.object({
  platform: platformSchema,
  gameName: z.string().min(1).max(32),
  tagLine: z.string().min(1).max(8),
  /** LCU game id; the match id is `<PLATFORM>_<gameId>`. */
  gameId: z.number().int().positive(),
  queue: z.enum(['RANKED_SOLO_5x5', 'RANKED_FLEX_SR']),
  lpDelta: z.number().int().min(-100).max(100),
  /** Rank after the game. */
  tier: tierSchema,
  division: z.enum(['I', 'II', 'III', 'IV']).nullable(),
  lp: z.number().int().min(0).max(5000),
  /** Game end, unix ms. */
  endedAt: z.number().int().positive(),
})
export type LpReport = z.infer<typeof lpReportSchema>
