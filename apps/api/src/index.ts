import { serve } from '@hono/node-server'
import {
  addFavourite,
  championPatchStats,
  createDb,
  createSession,
  deleteSession,
  deleteUser,
  findPuuid,
  getAccount,
  getMatchDetail,
  getMatchups,
  getProfile,
  getSettings,
  getTiers,
  getVs,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  linkRiotAccount,
  patchSettings,
  removeFavourite,
  runeChampions,
  runeStats,
  searchProfiles,
  setPrimaryLink,
  unlinkRiotAccount,
  upsertOAuthUser,
  useSession,
  youRows,
} from '@towerdive/db'
import { Redis } from 'ioredis'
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
    upsertOAuthUser: (p) => upsertOAuthUser(db, p),
    createSession: (userId, client) => createSession(db, userId, client),
    useSession: (id) => useSession(db, id),
    deleteSession: (id) => deleteSession(db, id),
    getAccount: (userId) => getAccount(db, userId),
    deleteUser: (userId) => deleteUser(db, userId),
    getSettings: (userId) => getSettings(db, userId),
    patchSettings: (userId, patch) => patchSettings(db, userId, patch),
    addFavourite: (userId, input) => addFavourite(db, userId, input),
    removeFavourite: (userId, input) => removeFavourite(db, userId, input),
    linkRiotAccount: (userId, input) => linkRiotAccount(db, userId, input),
    unlinkRiotAccount: (userId, puuid) => unlinkRiotAccount(db, userId, puuid),
    setPrimaryLink: (userId, puuid) => setPrimaryLink(db, userId, puuid),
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
