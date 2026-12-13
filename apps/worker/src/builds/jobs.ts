import { type Db, upsertMergedBuild } from '@towerdive/db'
import type { Job, Queue } from 'bullmq'
import { allSources, type SourceControl } from '../admin.ts'
import { BUILD_SOURCES, championKeys, refreshChampionBuilds } from './refresh.ts'

/** Own queue so its rate limit only throttles scraping (SPEC §2 PoC sources). */
export const BUILDS_QUEUE = 'builds'
/** u.gg's CDN caches 4 h; refreshing more often gains nothing. */
export const BUILDS_EVERY_MS = 4 * 60 * 60 * 1000

export function buildsProcessor(db: Db, queue: Queue, control: SourceControl = allSources) {
  return async (job: Job) => {
    // Settings → Data sources: read at the start of every job, so a switch bites on the next one.
    const sources = await control.enabled(BUILD_SOURCES)
    if (sources.length === 0) return { skipped: 'every build source is switched off' }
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
      return refreshChampionBuilds(
        job.data.championKey,
        (b) => upsertMergedBuild(db, b),
        sources,
        (id, ok) => void control.record(id, ok),
      )
    }
    throw new Error(`unknown builds job ${job.name}`)
  }
}
