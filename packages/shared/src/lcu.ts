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
