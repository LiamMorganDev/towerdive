import { createDb } from '@towerdive/db'
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { BUILDS_EVERY_MS, BUILDS_QUEUE, buildsProcessor } from './builds/jobs.ts'
import { processJob, QUEUE } from './jobs.ts'

const url = process.env.REDIS_URL
if (!url) throw new Error('REDIS_URL is not set')
const dbUrl = process.env.DATABASE_URL
if (!dbUrl) throw new Error('DATABASE_URL is not set')
// BullMQ 6 takes a constructed client in ESM; workers need maxRetriesPerRequest: null.
const connection = new Redis(url, { maxRetriesPerRequest: null })
const db = createDb(dbUrl)

const worker = new Worker(QUEUE, processJob, { connection })
const buildsQueue = new Queue(BUILDS_QUEUE, { connection })
// Scrapers: at most one champion every 2 s (u.gg 1 request + op.gg 1–5) to stay polite.
const buildsWorker = new Worker(BUILDS_QUEUE, buildsProcessor(db, buildsQueue), {
  connection,
  limiter: { max: 1, duration: 2000 },
})
for (const w of [worker, buildsWorker]) {
  w.on('completed', (job) => console.log(`job ${job.id} (${job.name}) done`, job.returnvalue))
  w.on('failed', (job, err) => console.error(`job ${job?.id} (${job?.name}) failed:`, err))
}

await new Queue(QUEUE, { connection }).add('noop', {}, { removeOnComplete: true })
// First run fires immediately, then every 4 h.
await buildsQueue.upsertJobScheduler(
  'builds-all',
  { every: BUILDS_EVERY_MS, immediately: true },
  { name: 'builds:all' },
)
console.log(`worker listening on queues "${QUEUE}", "${BUILDS_QUEUE}"`)

const shutdown = async () => {
  await Promise.all([worker.close(), buildsWorker.close()])
  connection.disconnect()
  await db.$client.end()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
