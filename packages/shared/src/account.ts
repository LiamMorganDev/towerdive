import { z } from 'zod'
import { platformSchema, platformSlugSchema, queueSchema, rankSchema, riotIdSchema } from './profile.ts'

// towerdive accounts (SPEC §4, docs/ARCHITECTURE.md core tables). Lockstep with packages/db/src/schema.ts.

export const authProviderSchema = z.enum(['discord', 'google'])
export type AuthProvider = z.infer<typeof authProviderSchema>
export const sessionClientSchema = z.enum(['web', 'desktop'])
export type SessionClient = z.infer<typeof sessionClientSchema>

/** Favourites per user (decided 2026-12-11). */
export const FAVOURITES_CAP = 20

/** Solo/Duo rank as the account surfaces show it (no queue, no record). */
export const accountRankSchema = rankSchema.pick({ tier: true, division: true, lp: true })
export type AccountRank = z.infer<typeof accountRankSchema>

/** The current run of results from stored games (remakes skipped), any length. */
export const streakSchema = z.object({ result: z.enum(['WIN', 'LOSS']), count: z.number().int().min(1) })
export type Streak = z.infer<typeof streakSchema>

// ─── Profile customisation (SPEC §3.1) ───

/** Bio length cap (plain text, no links; the api also runs a word filter). */
export const BIO_MAX = 100
/** Favourite champions shown on the profile header. */
export const FAV_CHAMPIONS_MAX = 3
/** Data Dragon champion id ("MonkeyKing"). */
const championIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9]+$/)
  .max(40)

/** One linked account's customisation, shown on its profile while its Look is on. */
export const profileCustomisationSchema = z.object({
  /** Header splash; null = most-played champion's default splash. `focusY` = its vertical position (0 top, 100 bottom); absent = the default. */
  splash: z
    .object({
      championId: championIdSchema,
      skinNum: z.number().int().min(0).max(999),
      focusY: z.number().int().min(0).max(100).optional(),
    })
    .nullable(),
  /** Profile theme id (packages/ui themes/registry.ts; the ui ignores unknown ids); null = no repaint for visitors. */
  theme: z.string().max(40).nullable(),
  favChampions: z
    .array(championIdSchema)
    .max(FAV_CHAMPIONS_MAX)
    .refine((a) => new Set(a).size === a.length, 'duplicate champion'),
  bio: z.string().trim().max(BIO_MAX),
  /** Theme motif strength over the header, 0-100 % (100 = full motif, 0 = none). */
  textureStrength: z.number().int().min(0).max(100),
})
export type ProfileCustomisation = z.infer<typeof profileCustomisationSchema>
/** `PUT /me/links/:puuid/customisation` body: any subset of the fields (each replaces). */
export const profileCustomisationPatchSchema = profileCustomisationSchema.partial()
export type ProfileCustomisationPatch = z.infer<typeof profileCustomisationPatchSchema>
/** Default motif strength for every profile and squad (SPEC §3.1). */
export const DEFAULT_TEXTURE_STRENGTH = 60
export const EMPTY_CUSTOMISATION: ProfileCustomisation = {
  splash: null,
  theme: null,
  favChampions: [],
  bio: '',
  textureStrength: DEFAULT_TEXTURE_STRENGTH,
}
/** A link's saved look; `savedAt` null until the first save (the owner's "Edit look" dot). */
export const myCustomisationSchema = profileCustomisationSchema.extend({ savedAt: z.iso.datetime().nullable() })
export type MyCustomisation = z.infer<typeof myCustomisationSchema>
/** A Riot account linked to the user through the desktop app's League client. */
export const linkedAccountSchema = z.object({
  puuid: z.string(),
  riotId: riotIdSchema,
  platform: platformSchema,
  /** null when neither the client nor a stored profile gave one. */
  profileIconId: z.number().int().min(0).nullable(),
  rank: accountRankSchema.nullable(),
  /** The primary link is "me". */
  primary: z.boolean(),
  linkedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** This profile shows its customisation (default on). Off = the page looks stock to visitors. */
  showLook: z.boolean(),
  /** This account's own look (the profile's Customise drawer); never shared with the user's other links. */
  customisation: myCustomisationSchema,
  /** Listed in the user's other profiles' "N other accounts" menu (default on). */
  listAsAlt: z.boolean(),
  /** Current run from stored games (remakes skipped); null = no stored games. */
  streak: streakSchema.nullable(),
  /** Newest stored non-remake game, any queue; null = none stored. */
  lastGame: z
    .object({
      matchId: z.string(),
      queue: queueSchema,
      championName: z.string(),
      championId: z.string(),
      result: z.enum(['WIN', 'LOSS']),
      endedAt: z.iso.datetime(),
    })
    .nullable(),
  /** Shares the desktop app's presence with people who favourited this account (default on). */
  shareStatus: z.boolean(),
})
export type LinkedAccount = z.infer<typeof linkedAccountSchema>

/** `PATCH /me/links/:puuid/visibility` body: the per-account Look / List as alt / Status switches. */
export const linkVisibilitySchema = z
  .object({ showLook: z.boolean(), listAsAlt: z.boolean(), shareStatus: z.boolean() })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'nothing to change')
export type LinkVisibility = z.infer<typeof linkVisibilitySchema>

/** One sign-in identity on the account (Settings → Sign-in methods). */
export const signInMethodSchema = z.object({
  provider: authProviderSchema,
  /** The identity's email as the provider gave it; null when none. */
  handle: z.string().nullable(),
  connectedAt: z.iso.datetime(),
})
export type SignInMethod = z.infer<typeof signInMethodSchema>

/** `PUT /me/links/:puuid/customisation` 400 codes for the bio field. */
export const bioErrorSchema = z.enum(['bio_link', 'bio_blocked'])
export type BioError = z.infer<typeof bioErrorSchema>

/** One side of the merge dialog. */
export const mergeSideSchema = z.object({
  displayName: z.string(),
  providers: z.array(authProviderSchema),
  createdAt: z.iso.datetime(),
  links: z.number().int().min(0),
  favourites: z.number().int().min(0),
})
export type MergeSide = z.infer<typeof mergeSideSchema>
/** `GET /me/merge/:token`: the login that belongs to another account, and both accounts. */
export const mergePreviewSchema = z.object({
  provider: authProviderSchema,
  current: mergeSideSchema,
  other: mergeSideSchema,
})
export type MergePreview = z.infer<typeof mergePreviewSchema>
/** `POST /me/link-code` reply: a 60 s one-time code the desktop app passes to `/auth/:provider/start?mode=link`. */
export const linkCodeSchema = z.object({ code: z.string() })

/** A saved player. Icon/rank/streak come from the stored profile; a favourite of an unstored profile has none. */
export const favouriteSchema = z.object({
  riotId: riotIdSchema,
  platform: platformSchema,
  profileIconId: z.number().int().min(0).nullable(),
  rank: accountRankSchema.nullable(),
  streak: streakSchema.nullable(),
  addedAt: z.iso.datetime(),
  /** The player's Riot account is linked to a towerdive account (the menu's towerdive badge). */
  towerdive: z.boolean(),
})
export type Favourite = z.infer<typeof favouriteSchema>

/** A favourite's map key: `platform:gamename#tagline`, lower case (presence map, React keys). */
export const favouriteKey = (f: { platform: string; riotId: { gameName: string; tagLine: string } }) =>
  `${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`.toLowerCase()

/** `PUT /me/favourites/order` body: every favourite, in the new order (exactly the current set). */
export const favouriteOrderSchema = z
  .array(z.object({ platform: platformSchema, riotId: riotIdSchema }))
  .max(FAVOURITES_CAP)
export type FavouriteOrder = z.infer<typeof favouriteOrderSchema>

// ─── Presence (SPEC §3.1): the towerdive desktop app's League client phase, shared with favouriters ───

/**
 * `online` = desktop app open, League client closed; the rest follow the LCU gameflow phase (`presenceOfPhase`).
 * Ordered by activity (the menu sorts online favourites by this).
 */
export const presenceStateSchema = z.enum(['inGame', 'champSelect', 'queue', 'lobby', 'idle', 'postGame', 'online'])
export type PresenceState = z.infer<typeof presenceStateSchema>
/** Stored in Redis (`td:presence:<puuid>`, 90 s TTL); `since` = when the state last changed. */
export const presenceSchema = z.object({ state: presenceStateSchema, since: z.iso.datetime() })
export type Presence = z.infer<typeof presenceSchema>
/** `PUT /me/presence` body (desktop heartbeat): one of the caller's linked accounts. */
export const presenceInputSchema = presenceSchema.extend({ puuid: z.string().min(1).max(100) })
export type PresenceInput = z.infer<typeof presenceInputSchema>
/** `GET /me/favourites/presence`: favourite key (`favouriteKey`) → presence, null = offline. */
export const favouritePresenceSchema = z.record(z.string(), presenceSchema.nullable())
export type FavouritePresence = z.infer<typeof favouritePresenceSchema>

/** What the menu says per state. */
export const PRESENCE_LABEL: Record<PresenceState, string> = {
  online: 'Online',
  idle: 'Idle',
  lobby: 'In lobby',
  queue: 'In queue',
  champSelect: 'Champ select',
  inGame: 'In game',
  postGame: 'Post-game',
}

/**
 * Which linked account the presence is for: the League client's account when it's open (once linked), else the last
 * client account if linked, else the primary. null = nothing to send (not linked, or its Status is off).
 */
export function presencePuuid(
  clientPuuid: string | null,
  lastPuuid: string | null,
  linked: { puuid: string; primary: boolean; shareStatus: boolean }[],
): string | null {
  const pick = clientPuuid
    ? linked.find((l) => l.puuid === clientPuuid)
    : (linked.find((l) => l.puuid === lastPuuid) ?? linked.find((l) => l.primary))
  return pick?.shareStatus ? pick.puuid : null
}

/** League client closed (null) → online; LCU gameflow phase → state. Unknown / None → idle. */
export function presenceOfPhase(phase: string | null | undefined, clientOpen: boolean): PresenceState {
  if (!clientOpen) return 'online'
  switch (phase) {
    case 'Lobby':
      return 'lobby'
    case 'Matchmaking':
    case 'ReadyCheck':
      return 'queue'
    case 'ChampSelect':
      return 'champSelect'
    case 'GameStart':
    case 'InProgress':
    case 'Reconnect':
      return 'inGame'
    case 'WaitingForStats':
    case 'PreEndOfGame':
    case 'EndOfGame':
      return 'postGame'
    default:
      return 'idle'
  }
}

/** `GET /me`: the signed-in towerdive account (Discord/Google OAuth; never a Riot sign-in). */
export const accountSchema = z.object({
  /** towerdive user id (matches `adminId` on audit rows). */
  id: z.string(),
  displayName: z.string(),
  /** Primary link's icon is preferred by the UI; this is the provider avatar (null = none). */
  avatarUrl: z.url().nullable(),
  providers: z.array(authProviderSchema),
  /** Each connected identity, oldest first (Settings → Sign-in methods). */
  signIns: z.array(signInMethodSchema),
  /** Every linked League account, most recently seen first. */
  linked: z.array(linkedAccountSchema),
  /** The primary linked account ("me"), null when nothing is linked. */
  primary: linkedAccountSchema.nullable(),
  /** The user's manual order (new ones at the bottom), at most FAVOURITES_CAP. */
  favourites: z.array(favouriteSchema).max(FAVOURITES_CAP),
  /** In `ADMIN_USER_IDS`: the web shows the Admin menu item and skips the maintenance screen. */
  isAdmin: z.boolean(),
})
export type Account = z.infer<typeof accountSchema>

/** One search recent as the UI stores it (`towerdive:recent`); `href` is a same-site path. */
export const searchRecentSchema = z.object({
  key: z.string().max(200),
  type: z.enum(['champion', 'item', 'rune', 'shard', 'player']),
  id: z.string().max(200),
  name: z.string().max(200),
  meta: z.string().max(200),
  icon: z.string().max(500),
  href: z
    .string()
    .regex(/^\/(?!\/)/)
    .max(500),
})
export type SearchRecent = z.infer<typeof searchRecentSchema>

/** Synced settings (`user_settings.data`). Every key optional: a missing key falls back to the local value. */
export const userSettingsSchema = z.object({
  /** Theme id from packages/ui themes/registry.ts (the ui validates it; unknown ids fall back to the default). */
  theme: z.string().max(40),
  searchRegion: platformSlugSchema,
  searchRecents: z.array(searchRecentSchema).max(5),
  autoImport: z.boolean(),
  autoOpenLiveGame: z.boolean(),
  /** Desktop: open the end-game summary when a game ends (on by default). */
  autoOpenGameSummary: z.boolean(),
  /** Desktop: open the champ select companion when champ select starts (on by default). */
  autoOpenChampSelect: z.boolean(),
  /** Desktop: paint the region theme of the champion you pick (off by default). */
  autoMatchTheme: z.boolean(),
  /** Desktop spell import: Flash on D, on F, or on whichever key it's on now (default). */
  flashKey: z.enum(['current', 'D', 'F']),
  /** Last one-time defaults reset applied to this account (packages/ui settings/sync.ts `DEFAULTS_VERSION`). */
  defaultsVersion: z.number().int().min(0).max(1000),
})
export const userSettingsPatchSchema = userSettingsSchema.partial()
export type UserSettings = z.infer<typeof userSettingsPatchSchema>
export type FlashKey = z.infer<typeof userSettingsSchema>['flashKey']

/** `POST/DELETE /me/favourites` body. */
export const favouriteInputSchema = z.object({ platform: platformSchema, riotId: riotIdSchema })
export type FavouriteInput = z.infer<typeof favouriteInputSchema>

/** `POST /me/links` body: the League client's current account (desktop only). */
export const linkInputSchema = z.object({
  puuid: z.string().min(1).max(100),
  platform: platformSchema,
  riotId: riotIdSchema,
  profileIconId: z.number().int().min(0).optional(),
})
export type LinkInput = z.infer<typeof linkInputSchema>

/** `POST /me/links` reply: `firstTime` = this puuid had never been linked to this user (the app shows the Undo toast). */
export const linkResultSchema = z.object({ firstTime: z.boolean(), primary: z.boolean() })
export type LinkResult = z.infer<typeof linkResultSchema>

/** `PATCH /me/links/:puuid` body (pick the primary). */
export const linkPatchSchema = z.object({ primary: z.literal(true) })

/** `POST /auth/desktop/exchange` body / reply. */
export const desktopExchangeSchema = z.object({ code: z.string().min(16).max(200) })
export const sessionTokenSchema = z.object({ token: z.string() })

/** `GET /auth/providers`: the sign-in options this server has OAuth keys for (empty = sign-in off). */
export const authProvidersSchema = z.object({ providers: z.array(authProviderSchema) })
