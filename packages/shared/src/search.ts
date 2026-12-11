import { z } from 'zod'
import { platformSchema, platformSlugSchema, rankSchema } from './profile.ts'

/** One stored profile in the search dropdown (`GET /search/profiles`); built from `riot_accounts`. */
export const profileSuggestionSchema = z.object({
  platform: platformSchema,
  gameName: z.string(),
  tagLine: z.string(),
  profileIconId: z.number().int().min(0),
  summonerLevel: z.number().int().min(1),
  /** Solo/Duo rank and this season's record (win rate = wins / (wins + losses)), null = unranked. */
  rank: rankSchema.omit({ queue: true }).nullable(),
  refreshedAt: z.iso.datetime(),
})
export type ProfileSuggestion = z.infer<typeof profileSuggestionSchema>

/** Query of `GET /search/profiles`: min 2 chars (a Riot ID is at most 16 + `#` + 5). */
export const profileSearchQuerySchema = z.object({
  platform: platformSlugSchema,
  q: z.string().trim().min(2).max(30),
})

/**
 * One static search entry (champions, items, runes, stat shards) sent to the client once.
 * `icon` by type: champion = Data Dragon id (`ChampionIcon`), item = item id (`ItemIcon`),
 * rune / shard = path under Data Dragon `cdn/img/` (rune `icon` from runesReforged, shard `shardIconPath`).
 */
export const searchIndexEntrySchema = z.object({
  type: z.enum(['champion', 'item', 'rune', 'shard']),
  id: z.string(),
  name: z.string(),
  /** Faint second line: champion title, "3,400g · Attack", "Precision · Keystone", "Stat shard". */
  meta: z.string(),
  icon: z.string(),
  /** Items and runes only (`infinity-edge`); the page URL is `<id>-<slug>`. */
  slug: z.string().optional(),
})
export type SearchIndexEntry = z.infer<typeof searchIndexEntrySchema>
