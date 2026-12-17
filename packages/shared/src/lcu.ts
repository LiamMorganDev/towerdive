import { z } from 'zod'
import { platformSchema, riotIdSchema } from './profile.ts'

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

/** The local player's own pick or ban action (what `lcu_hover` targets). */
export const lcuMyActionSchema = z.object({
  id: z.number(),
  /** Hovered or locked champion; 0 = none. */
  championId: z.number(),
  isInProgress: z.boolean(),
  completed: z.boolean(),
})
export type LcuMyAction = z.infer<typeof lcuMyActionSchema>

/**
 * The detailed champ select session (`lcu_champ_select` command, `lcu://champ-select` event; Rust `ChampSelect` in
 * `src/lcu/events.rs`, keep in step). No other player's identity: cells, champions and positions only.
 */
export const lcuChampSelectDetailSchema = z.object({
  localPlayerCellId: z.number(),
  /** Raw LCU `top` `jungle` `middle` `bottom` `utility`; null = blind / ARAM / custom. */
  assignedPosition: z.string().nullable(),
  pickIntentChampionId: z.number().nullable(),
  championId: z.number().nullable(),
  locked: z.boolean(),
  /** `PLANNING` `BAN_PICK` `FINALIZATION` `GAME_STARTING`. */
  timerPhase: z.string().nullable(),
  spell1Id: z.number().nullable(),
  spell2Id: z.number().nullable(),
  selectedSkinId: z.number().nullable(),
  queueId: z.number().nullable(),
  isCustomGame: z.boolean(),
  /** Your team, you included. */
  allies: z.array(
    z.object({
      cellId: z.number(),
      championId: z.number().nullable(),
      pickIntentChampionId: z.number().nullable(),
      assignedPosition: z.string().nullable(),
      /** Their pick is locked in (else `championId` is a hover on their turn). */
      locked: z.boolean(),
    }),
  ),
  enemies: z.array(z.object({ cellId: z.number(), championId: z.number().nullable() })),
  /** Champions banned so far, both teams; no 0. */
  bans: z.array(z.number()),
  /** The subset of `bans` your team made; the rest are theirs. Defaults to [] for syncs from older desktop builds. */
  allyBans: z.array(z.number()).default([]),
  pickAction: lcuMyActionSchema.nullable(),
  banAction: lcuMyActionSchema.nullable(),
})
export type LcuChampSelectDetail = z.infer<typeof lcuChampSelectDetailSchema>

/**
 * Your own champ select as your desktop app syncs it for your web view (`GET /me/champ-select`, SPEC §3.1). Owner-only:
 * never shown to anyone else (masked ally names, SPEC §5). `since` = when champ select started.
 */
export const champSelectSyncSchema = z.object({ since: z.iso.datetime(), detail: lcuChampSelectDetailSchema })
export type ChampSelectSync = z.infer<typeof champSelectSyncSchema>
/** `GET /me/champ-select`: the sync plus which of your linked accounts it is (your record on the page). */
export const myChampSelectSchema = champSelectSyncSchema.extend({ platform: platformSchema, riotId: riotIdSchema })
export type MyChampSelect = z.infer<typeof myChampSelectSchema>
/** `PUT /me/champ-select` body: one of the caller's linked accounts; `detail` null = champ select ended. */
export const champSelectInputSchema = z.object({
  puuid: z.string().min(1).max(100),
  since: z.iso.datetime(),
  detail: lcuChampSelectDetailSchema.nullable(),
})
export type ChampSelectInput = z.infer<typeof champSelectInputSchema>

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

/**
 * `/lol-champions/v1/owned-champions-minimal`, only the fields the hover editor reads (the rest pass through). Owned =
 * `ownership.owned` or a rental; free rotation doesn't count.
 */
export const lcuOwnedChampionsSchema = z.array(
  z.looseObject({
    id: z.number(),
    ownership: z.looseObject({
      owned: z.boolean(),
      rental: z.looseObject({ rented: z.boolean() }).nullish(),
    }),
  }),
)
export type LcuOwnedChampions = z.infer<typeof lcuOwnedChampionsSchema>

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
  /** Biggest multikill: 1 = single … 5 = penta, 0 = no kills. Defaults for records saved before it existed. */
  largestMultiKill: z.number().default(0),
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
