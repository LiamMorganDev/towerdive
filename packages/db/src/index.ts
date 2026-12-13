import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.ts'

export function createDb(url: string) {
  return drizzle(postgres(url), { schema })
}
export type Db = ReturnType<typeof createDb>
export {
  addFavourite,
  createSession,
  currentStreaks,
  deleteSession,
  deleteUser,
  findOAuthUser,
  getAccount,
  getSettings,
  linkRiotAccount,
  listFavourites,
  listLinks,
  type OAuthProfile,
  patchSettings,
  removeFavourite,
  SESSION_SLIDE_MS,
  SESSION_TTL_MS,
  setPrimaryLink,
  unlinkRiotAccount,
  upsertOAuthUser,
  useSession,
} from './accounts.ts'
export {
  AUDIT_KEEP_MS,
  type AuditInput,
  countNewUsers,
  countUsers,
  dataCounts,
  deleteUserSessions,
  getAdminUser,
  getSiteSettings,
  insertAudit,
  listAdminUsers,
  listAudit,
  patchSiteSettings,
  pingDb,
  pruneAudit,
  settingsAuditInputs,
  signupsPerDay,
} from './admin.ts'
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
  adminAudit,
  favourites,
  matches,
  matchParticipants,
  matchupStats,
  mergedBuilds,
  oauthAccounts,
  rankHistory,
  riotAccounts,
  sessions,
  siteSettings,
  tierStats,
  userRiotLinkHistory,
  userRiotLinks,
  userSettings,
  users,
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
