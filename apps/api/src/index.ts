import { serve } from '@hono/node-server'
import {
  championPatchStats,
  createDb,
  findPuuid,
  getMatchDetail,
  getMatchups,
  getProfile,
  getTiers,
  getVs,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  runeChampions,
  runeStats,
  searchProfiles,
  youRows,
} from '@towerdive/db'
import { Redis } from 'ioredis'
import { createApp } from './app.ts'
import { createLiveQueue } from './live-queue.ts'
import { createProfileQueue } from './profile-queue.ts'

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
const redisUrl = process.env.REDIS_URL
if (!redisUrl) throw new Error('REDIS_URL is not set')
const db = createDb(dbUrl)
const redis = new Redis(redisUrl, { maxRetriesPerRequest: null })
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
})

const port = Number(process.env.API_PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`api listening on :${info.port}`))
