import { type Db, upsertMergedBuild } from '@towerdive/db'
import type { Job, Queue } from 'bullmq'
import { championKeys, refreshChampionBuilds } from './refresh.ts'

/** Own queue so its rate limit only throttles scraping (SPEC §2 PoC sources). */
export const BUILDS_QUEUE = 'builds'
/** u.gg's CDN caches 4 h; refreshing more often gains nothing. */
export const BUILDS_EVERY_MS = 4 * 60 * 60 * 1000

export function buildsProcessor(db: Db, queue: Queue) {
  return async (job: Job) => {
    if (job.name === 'builds:all') {
      const keys = await championKeys()
      await queue.addBulk(
        keys.map((championKey) => ({
          name: 'builds:champion',
          data: { championKey },
          opts: {
            jobId: `builds-${championKey}-${Date.now()}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: 500,
            removeOnFail: 500,
          },
        })),
      )
      return { queued: keys.length }
    }
    if (job.name === 'builds:champion') {
      return refreshChampionBuilds(job.data.championKey, (b) => upsertMergedBuild(db, b))
    }
    throw new Error(`unknown builds job ${job.name}`)
  }
}
