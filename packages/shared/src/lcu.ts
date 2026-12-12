import { z } from 'zod'
import { platformSchema } from './profile.ts'

/** The League account signed in to the local client, as the desktop app reads it from the LCU. */
export const lcuAccountSchema = z.object({
  gameName: z.string(),
  tagLine: z.string(),
  puuid: z.string(),
  /** Null until the client reports its region, or for one towerdive doesn't serve (PBE). */
  platform: platformSchema.nullable(),
  summonerId: z.number(),
  summonerLevel: z.number(),
  profileIconId: z.number(),
})
export type LcuAccount = z.infer<typeof lcuAccountSchema>

export const lcuChampSelectSchema = z.object({
  /** 0 = nothing hovered or locked yet. */
  championId: z.number(),
  assignedPosition: z.string().nullable(),
  locked: z.boolean(),
  spell1Id: z.number(),
  spell2Id: z.number(),
  /** Skin picked (`championKey * 1000 + skin num`); 0 = none yet. */
  selectedSkinId: z.number(),
})
export type LcuChampSelect = z.infer<typeof lcuChampSelectSchema>

/**
 * League-client link status: the Tauri contract (`lcu_status` command, `lcu://status` event).
 * `phase` is the LCU gameflow phase string (None, Lobby, ChampSelect, InProgress, …).
 */
export const lcuStatusSchema = z.object({
  state: z.enum(['notRunning', 'connecting', 'connected', 'error']),
  account: lcuAccountSchema.nullish(),
  phase: z.string().nullish(),
  champSelect: lcuChampSelectSchema.nullish(),
})
export type LcuStatus = z.infer<typeof lcuStatusSchema>
export type LcuState = LcuStatus['state']

/** Ranked standing from `/lol-ranked/v1/current-ranked-stats` (one queue). */
export const lcuRankedEntrySchema = z.object({
  tier: z.string(),
  /** I–IV; null for Master and above. */
  division: z.string().nullable(),
  lp: z.number(),
  wins: z.number(),
  losses: z.number(),
})
export type LcuRankedEntry = z.infer<typeof lcuRankedEntrySchema>

/**
 * The local player's own end-of-game numbers (`lcu://end-of-game`, Rust `EndOfGame`): from
 * `/lol-end-of-game/v1/eog-stats-block`, nobody else's identity (SPEC §5). Sent again with `lpDelta` once the LP lands.
 */
export const lcuEndOfGameSchema = z.object({
  gameId: z.number(),
  queueId: z.number().nullable(),
  /** CLASSIC (Summoner's Rift), ARAM, CHERRY (Arena), … */
  gameMode: z.string(),
  /** MATCHED_GAME, CUSTOM_GAME, PRACTICE_GAME, TUTORIAL_GAME. */
  gameType: z.string(),
  durationSec: z.number(),
  /** Remake vote. */
  earlySurrender: z.boolean(),
  win: z.boolean(),
  championId: z.number(),
  /** Skin num from champ select; 0 = base skin. */
  skinNum: z.number(),
  position: z.string().nullable(),
  kills: z.number(),
  deaths: z.number(),
  assists: z.number(),
  cs: z.number(),
  damage: z.number(),
  gold: z.number(),
  visionScore: z.number(),
  teamKills: z.number(),
  /** Six slots then the trinket; 0 = empty. */
  items: z.array(z.number()),
  /** Arena placement 1–8; null elsewhere. */
  placement: z.number().nullable(),
  /** Unix ms. */
  endedAt: z.number(),
  rank: lcuRankedEntrySchema.nullable(),
  /** null = unknown (outside ranked, or the client hasn't counted the game yet): the card hides it. */
  lpDelta: z.number().nullable(),
})
export type LcuEndOfGame = z.infer<typeof lcuEndOfGameSchema>
