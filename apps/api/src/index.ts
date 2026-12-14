import { serve } from '@hono/node-server'
import {
  addFavourite,
  attachOAuthIdentity,
  championPatchStats,
  clearBio,
  countNewUsers,
  countUsers,
  createDb,
  createSession,
  dataCounts,
  deleteSession,
  deleteUser,
  deleteUserSessions,
  findOAuthUser,
  findPuuid,
  getAccount,
  getAdminUser,
  getCustomisation,
  getMatchDetail,
  getMatchups,
  getProfile,
  getSettings,
  getSiteSettings,
  getTiers,
  getVs,
  insertAudit,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  linkRiotAccount,
  listAdminUsers,
  listAudit,
  mergeSide,
  mergeUsers,
  ownerForPuuid,
  patchSettings,
  patchSiteSettings,
  removeFavourite,
  removeOAuthIdentity,
  runeChampions,
  runeStats,
  saveCustomisation,
  searchProfiles,
  setLinkVisibility,
  setPrimaryLink,
  signupsPerDay,
  unlinkRiotAccount,
  upsertOAuthUser,
  useSession,
  youRows,
} from '@towerdive/db'
import { LIVE_QUEUE, PROFILES_QUEUE } from '@towerdive/shared'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { createReleases } from './admin/github-releases.ts'
import { createSystem } from './admin/system.ts'
import { appVersion, startedAt } from './admin/version.ts'
import { createApp } from './app.ts'
import { oauthClients } from './auth.ts'
import { createLiveQueue } from './live-queue.ts'
import { createProfileQueue } from './profile-queue.ts'

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
const redisUrl = process.env.REDIS_URL
if (!redisUrl) throw new Error('REDIS_URL is not set')
const db = createDb(dbUrl)
const redis = new Redis(redisUrl, { maxRetriesPerRequest: null })
const jwtSecret = process.env.AUTH_JWT_SECRET ?? ''
if (Buffer.byteLength(jwtSecret) < 32) throw new Error('AUTH_JWT_SECRET must be 32+ bytes')
const env = (k: string) => process.env[k] || undefined
const pair = (id: string | undefined, secret: string | undefined) => (id && secret ? { id, secret } : undefined)
const adminIds = (env('ADMIN_USER_IDS') ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean)
const queues = {
  builds: new Queue('builds', { connection: redis }),
  tiers: new Queue('tiers', { connection: redis }),
  profiles: new Queue(PROFILES_QUEUE, { connection: redis }),
  live: new Queue(LIVE_QUEUE, { connection: redis }),
}
const publicApiUrl = env('PUBLIC_API_URL') ?? 'http://localhost:3000'
const app = createApp({
  latestMergedBuilds: (key) => latestMergedBuilds(db, key),
  championPatchStats: (key) => championPatchStats(db, key),
  itemStats: () => itemStats(db),
  runeStats: () => runeStats(db),
  itemChampions: (item, slot) => itemChampions(db, item, slot),
  runeChampions: (id, shard) => runeChampions(db, id, shard),
  getProfile: (platform, riotId) => getProfile(db, platform, riotId),
  searchProfiles: (platform, prefix, limit) => searchProfiles(db, platform, prefix, limit),
  getMatchDetail: (platform, riotId, matchId) => getMatchDetail(db, platform, riotId, matchId),
  profiles: createProfileQueue(redis),
  live: createLiveQueue(redis),
  tiers: {
    get: (q) => getTiers(db, q),
    matchups: (key, role, q) => getMatchups(db, key, role, q),
    vs: (a, b, role, q) => getVs(db, a, b, role, q),
    youRows: async (platform, riotId, season) => {
      const puuid = await findPuuid(db, platform, riotId)
      return puuid ? youRows(db, puuid, season) : null
    },
  },
  accounts: {
    findOAuthUser: (provider, id) => findOAuthUser(db, provider, id),
    upsertOAuthUser: (p, allowCreate) => upsertOAuthUser(db, p, new Date(), allowCreate),
    createSession: (userId, client) => createSession(db, userId, client),
    useSession: (id) => useSession(db, id),
    deleteSession: (id) => deleteSession(db, id),
    getAccount: (userId, isAdmin) => getAccount(db, userId, isAdmin),
    deleteUser: (userId) => deleteUser(db, userId),
    getSettings: (userId) => getSettings(db, userId),
    patchSettings: (userId, patch) => patchSettings(db, userId, patch),
    addFavourite: (userId, input) => addFavourite(db, userId, input),
    removeFavourite: (userId, input) => removeFavourite(db, userId, input),
    linkRiotAccount: (userId, input) => linkRiotAccount(db, userId, input),
    unlinkRiotAccount: (userId, puuid) => unlinkRiotAccount(db, userId, puuid),
    setPrimaryLink: (userId, puuid) => setPrimaryLink(db, userId, puuid),
    attachOAuthIdentity: (userId, p) => attachOAuthIdentity(db, userId, p),
    removeOAuthIdentity: (userId, provider) => removeOAuthIdentity(db, userId, provider),
    mergeSide: (userId) => mergeSide(db, userId),
    mergeUsers: (intoId, fromId) => mergeUsers(db, intoId, fromId),
    getCustomisation: (userId) => getCustomisation(db, userId),
    saveCustomisation: (userId, patch) => saveCustomisation(db, userId, patch),
    setLinkVisibility: (userId, puuid, v) => setLinkVisibility(db, userId, puuid, v),
    ownerForPuuid: (puuid, who) => ownerForPuuid(db, puuid, who),
    clearBio: (userId) => clearBio(db, userId),
  },
  admin: {
    ids: adminIds,
    store: {
      listUsers: (q) => listAdminUsers(db, q, adminIds),
      getUser: (id) => getAdminUser(db, id, adminIds),
      countUsers: () => countUsers(db),
      countNewUsers: () => countNewUsers(db),
      signups: () => signupsPerDay(db),
      signOutUser: (id) => deleteUserSessions(db, id),
      insertAudit: async (a) => void (await insertAudit(db, a)),
      listAudit: (q) => listAudit(db, q),
      getSettings: () => getSiteSettings(db),
      patchSettings: (patch, adminId, undo) => patchSiteSettings(db, patch, adminId, new Date(), undo),
      dataCounts: () => dataCounts(db),
    },
    system: createSystem({
      db,
      redis,
      queues,
      riotKeySet: !!env('RIOT_API_KEY'),
      umamiShareUrl: env('UMAMI_SHARE_URL'),
      version: appVersion,
      startedAt,
    }),
    releases: createReleases(),
    umamiShareUrl: env('UMAMI_SHARE_URL'),
    version: { site: appVersion, deployedAt: startedAt.toISOString() },
  },
  auth: {
    secret: new TextEncoder().encode(jwtSecret),
    webUrl: env('WEB_URL') ?? 'http://localhost:3001',
    cookieDomain: env('COOKIE_DOMAIN'),
    secure: process.env.NODE_ENV === 'production',
    providers: oauthClients({
      publicApiUrl,
      discord: pair(env('DISCORD_CLIENT_ID'), env('DISCORD_CLIENT_SECRET')),
      google: pair(env('GOOGLE_CLIENT_ID'), env('GOOGLE_CLIENT_SECRET')),
    }),
  },
  vantage: { key: env('VANTAGE_API_KEY'), commit: env('COMMIT_HASH') },
})

const port = Number(process.env.API_PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`api listening on :${info.port}`))
