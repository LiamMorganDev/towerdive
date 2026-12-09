import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { processJob, QUEUE } from './jobs.ts'

const url = process.env.REDIS_URL
if (!url) throw new Error('REDIS_URL is not set')
// BullMQ 6 takes a constructed client in ESM; workers need maxRetriesPerRequest: null.
const connection = new Redis(url, { maxRetriesPerRequest: null })

const worker = new Worker(QUEUE, processJob, { connection })
worker.on('completed', (job) => console.log(`job ${job.id} (${job.name}) done`))
worker.on('failed', (job, err) => console.error(`job ${job?.id} failed:`, err))

await new Queue(QUEUE, { connection }).add('noop', {}, { removeOnComplete: true })
console.log(`worker listening on queue "${QUEUE}"`)

const shutdown = async () => {
  await worker.close()
  connection.disconnect()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
