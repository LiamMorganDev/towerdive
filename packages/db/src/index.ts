import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.ts'

export function createDb(url: string) {
  return drizzle(postgres(url), { schema })
}
export type Db = ReturnType<typeof createDb>
export { championPatchStats, itemStats, latestMergedBuilds, runeStats, upsertMergedBuild } from './builds.ts'
export {
  getMatchDetail,
  getProfile,
  KEEP_SEASONS,
  type ProfileWrite,
  riotIdKey,
  saveProfile,
  storedMatches,
  toProfile,
} from './profiles.ts'
export { matches, matchParticipants, mergedBuilds, rankHistory, riotAccounts } from './schema.ts'
export { ladderPoints, seasonCard } from './season.ts'
