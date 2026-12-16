// Deploy gate: runs before the new api container goes live; a non-zero exit blocks the deploy (docs/DEPLOY.md).
import { fileURLToPath } from 'node:url'
import { startSentry } from '@towerdive/shared/sentry-node'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

startSentry('migration')
const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

const client = postgres(url, { max: 1 })
await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
await client.end()
console.log('migrations applied')
