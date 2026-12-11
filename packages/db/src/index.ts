import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.ts'

export function createDb(url: string) {
  return drizzle(postgres(url), { schema })
}
export type Db = ReturnType<typeof createDb>
export {
  championPatchStats,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  runeChampions,
  runeStats,
  upsertMergedBuild,
} from './builds.ts'
export { championRoleGames, type LiveRecord, liveRecords } from './live.ts'
export {
  getMatchDetail,
  getProfile,
  KEEP_SEASONS,
  type ProfileWrite,
  riotIdKey,
  saveProfile,
  searchProfiles,
  storedMatches,
  toProfile,
} from './profiles.ts'
export {
  matches,
  matchParticipants,
  matchupStats,
  mergedBuilds,
  rankHistory,
  riotAccounts,
  tierStats,
} from './schema.ts'
export { ladderPoints, seasonCard } from './season.ts'
export {
  comparePatch,
  findPuuid,
  getMatchups,
  getTiers,
  getVs,
  KEEP_TIER_PATCHES,
  replaceTierPatch,
  seasonOf,
  TIERS_EVERY_MS,
  tierPatches,
  tierRanks,
  trimTierPatches,
  type YouRow,
  youChampions,
  youMatchups,
  youRows,
  youVs,
} from './tiers.ts'
