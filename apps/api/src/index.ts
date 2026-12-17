import './instrument.ts'
import { serve } from '@hono/node-server'
import {
  addFavourite,
  adminAddSquadMember,
  adminDeleteSquad,
  adminPatchSquad,
  adminRemoveSquadMember,
  attachOAuthIdentity,
  championPatchStats,
  clearBio,
  countNewUsers,
  countUsers,
  createDb,
  createSession,
  createSquad,
  dataCounts,
  deleteSession,
  deleteSquad,
  deleteUser,
  deleteUserSession,
  deleteUserSessions,
  enemyRows,
  favouritePuuids,
  findOAuthUser,
  findPuuid,
  getAccount,
  getAdminSquadDetail,
  getAdminUser,
  getMatchDetail,
  getMatchups,
  getProfile,
  getSettings,
  getSiteSettings,
  getSquadBySlug,
  getSquadMatches,
  getSquadSuggestions,
  getTiers,
  getVs,
  insertAudit,
  insertLpReport,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  leaveSquad,
  linkRiotAccount,
  linkShareStatus,
  listAdminSquads,
  listAdminUsers,
  listAudit,
  listProfileSquads,
  listUserSquads,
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
  seasonOf,
  setFavouriteOrder,
  setLinkVisibility,
  setPrimaryLink,
  signupsPerDay,
  statusPuuid,
  tierPatches,
  unlinkRiotAccount,
  updateSquad,
  upsertOAuthUser,
  useSession,
  youRows,
} from '@towerdive/db'
import { CRAWL_QUEUE, LIVE_QUEUE, PROFILES_QUEUE } from '@towerdive/shared'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { createCrawler } from './admin/crawler.ts'
import { createReleases } from './admin/github-releases.ts'
import { sentryReader } from './admin/sentry.ts'
import { createSystem } from './admin/system.ts'
import { appVersion, startedAt } from './admin/version.ts'
import { createApp } from './app.ts'
import { oauthClients } from './auth.ts'
import { createLiveQueue } from './live-queue.ts'
import { createPresence } from './presence.ts'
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
  insertLpReport: (r) => insertLpReport(db, r, new Date()),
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
    enemyRows: async (platform, riotId) => {
      const [puuid, patches] = await Promise.all([findPuuid(db, platform, riotId), tierPatches(db)])
      return puuid && patches[0] ? enemyRows(db, puuid, seasonOf(patches[0])) : null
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
    setFavouriteOrder: (userId, order) => setFavouriteOrder(db, userId, order),
    favouritePuuids: (userId) => favouritePuuids(db, userId),
    linkShareStatus: (userId, puuid) => linkShareStatus(db, userId, puuid),
    statusPuuid: (platform, riotId) => statusPuuid(db, platform, riotId),
    linkRiotAccount: (userId, input) => linkRiotAccount(db, userId, input),
    unlinkRiotAccount: (userId, puuid) => unlinkRiotAccount(db, userId, puuid),
    setPrimaryLink: (userId, puuid) => setPrimaryLink(db, userId, puuid),
    attachOAuthIdentity: (userId, p) => attachOAuthIdentity(db, userId, p),
    removeOAuthIdentity: (userId, provider) => removeOAuthIdentity(db, userId, provider),
    mergeSide: (userId) => mergeSide(db, userId),
    mergeUsers: (intoId, fromId) => mergeUsers(db, intoId, fromId),
    saveCustomisation: (userId, puuid, patch) => saveCustomisation(db, userId, puuid, patch),
    setLinkVisibility: (userId, puuid, v) => setLinkVisibility(db, userId, puuid, v),
    ownerForPuuid: (puuid, who) => ownerForPuuid(db, puuid, who),
    clearBio: (userId) => clearBio(db, userId),
  },
  presence: createPresence(redis),
  squads: {
    getBySlug: (slug) => getSquadBySlug(db, slug),
    getMatches: (platform, members) => getSquadMatches(db, platform, members),
    listForUser: (userId) => listUserSquads(db, userId),
    listForProfile: (platform, riotId) => listProfileSquads(db, platform, riotId),
    create: (ownerId, input) => createSquad(db, ownerId, input),
    update: (ownerId, squadId, patch) => updateSquad(db, ownerId, squadId, patch),
    delete: (ownerId, squadId) => deleteSquad(db, ownerId, squadId),
    leave: (userId, squadId) => leaveSquad(db, userId, squadId),
    suggestions: (userId, opts) => getSquadSuggestions(db, userId, opts),
    adminList: (q) => listAdminSquads(db, q),
    adminDetail: (id) => getAdminSquadDetail(db, id),
    adminPatch: (id, patch) => adminPatchSquad(db, id, patch),
    adminAddMember: (id, input) => adminAddSquadMember(db, id, input),
    adminRemoveMember: (id, key) => adminRemoveSquadMember(db, id, key),
    adminDelete: (id) => adminDeleteSquad(db, id),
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
      signOutSession: (id, key) => deleteUserSession(db, id, key),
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
    crawler: createCrawler({ db, redis, queue: new Queue(CRAWL_QUEUE, { connection: redis }) }),
    sentry: sentryReader(env('SENTRY_AUTH_TOKEN')),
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
  homepage: { key: env('HOMEPAGE_API_KEY') },
})

const port = Number(process.env.API_PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`api listening on :${info.port}`))
