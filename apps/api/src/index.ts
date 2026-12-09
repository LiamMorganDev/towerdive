import { serve } from '@hono/node-server'
import { createDb, latestMergedBuilds } from '@towerdive/db'
import { createApp } from './app.ts'

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
const db = createDb(dbUrl)
const app = createApp({ latestMergedBuilds: (key) => latestMergedBuilds(db, key) })

const port = Number(process.env.API_PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`api listening on :${info.port}`))
