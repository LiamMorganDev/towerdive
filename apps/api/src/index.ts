import { serve } from '@hono/node-server'
import {
  championPatchStats,
  createDb,
  getMatchDetail,
  getProfile,
  itemStats,
  latestMergedBuilds,
  runeStats,
} from '@towerdive/db'
import { Redis } from 'ioredis'
import { createApp } from './app.ts'
import { createProfileQueue } from './profile-queue.ts'

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
const redisUrl = process.env.REDIS_URL
if (!redisUrl) throw new Error('REDIS_URL is not set')
const db = createDb(dbUrl)
const app = createApp({
  latestMergedBuilds: (key) => latestMergedBuilds(db, key),
  championPatchStats: (key) => championPatchStats(db, key),
  itemStats: () => itemStats(db),
  runeStats: () => runeStats(db),
  getProfile: (platform, riotId) => getProfile(db, platform, riotId),
  getMatchDetail: (platform, riotId, matchId) => getMatchDetail(db, platform, riotId, matchId),
  profiles: createProfileQueue(new Redis(redisUrl, { maxRetriesPerRequest: null })),
})

const port = Number(process.env.API_PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`api listening on :${info.port}`))
