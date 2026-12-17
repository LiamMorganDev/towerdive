import { crawledBuildAggregates, type Db, upsertMergedBuild } from '@towerdive/db'
import type { Job, Queue } from 'bullmq'
import { allSources, type SourceControl } from '../admin.ts'
import { championLookup } from '../profiles/champions.ts'
import { livePatches } from '../tiers/jobs.ts'
import { BUILD_SOURCES, championKeys, refreshChampionBuilds } from './refresh.ts'
import { itemKinds, riotBuildCandidates } from './riot.ts'

/** Own queue so its rate limit only throttles scraping (SPEC §2 PoC sources). */
export const BUILDS_QUEUE = 'builds'
/** u.gg's CDN caches 4 h; refreshing more often gains nothing. */
export const BUILDS_EVERY_MS = 4 * 60 * 60 * 1000

export function buildsProcessor(db: Db, queue: Queue, control: SourceControl = allSources) {
  return async (job: Job) => {
    // Settings → Data sources: read at the start of every job, so a switch bites on the next one.
    const sources = await control.enabled(BUILD_SOURCES)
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
      // The crawler's rows are ours: they feed the merge even with every scraper switched off.
      // An error here (Data Dragon, DB) must not lose the scrapers' data: the champion just gets no crawler candidate.
      const riot = async (key: number) => {
        try {
          const [lookup, kinds, patches] = await Promise.all([championLookup(), itemKinds(), livePatches()])
          return riotBuildCandidates(await crawledBuildAggregates(db, lookup(key).id, patches, kinds), key)
        } catch (e) {
          console.error(`builds riot ${key}:`, e)
          return []
        }
      }
      return refreshChampionBuilds(
        job.data.championKey,
        (b) => upsertMergedBuild(db, b),
        sources,
        (id, ok) => void control.record(id, ok),
        riot,
      )
    }
    throw new Error(`unknown builds job ${job.name}`)
  }
}
