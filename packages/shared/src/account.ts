import { z } from 'zod'
import { platformSchema, platformSlugSchema, rankSchema, riotIdSchema } from './profile.ts'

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
})
export type LinkedAccount = z.infer<typeof linkedAccountSchema>

/** A saved player. Icon/rank/streak come from the stored profile; a favourite of an unstored profile has none. */
export const favouriteSchema = z.object({
  riotId: riotIdSchema,
  platform: platformSchema,
  profileIconId: z.number().int().min(0).nullable(),
  rank: accountRankSchema.nullable(),
  streak: streakSchema.nullable(),
  addedAt: z.iso.datetime(),
})
export type Favourite = z.infer<typeof favouriteSchema>

/** `GET /me`: the signed-in towerdive account (Discord/Google OAuth; never a Riot sign-in). */
export const accountSchema = z.object({
  /** towerdive user id (matches `adminId` on audit rows). */
  id: z.string(),
  displayName: z.string(),
  /** Primary link's icon is preferred by the UI; this is the provider avatar (null = none). */
  avatarUrl: z.url().nullable(),
  providers: z.array(authProviderSchema),
  /** Every linked League account, most recently seen first. */
  linked: z.array(linkedAccountSchema),
  /** The primary linked account ("me"), null when nothing is linked. */
  primary: linkedAccountSchema.nullable(),
  /** Newest first, at most FAVOURITES_CAP. */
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
  /** Desktop: paint the region theme of the champion you pick (off by default). */
  autoMatchTheme: z.boolean(),
})
export const userSettingsPatchSchema = userSettingsSchema.partial()
export type UserSettings = z.infer<typeof userSettingsPatchSchema>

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
