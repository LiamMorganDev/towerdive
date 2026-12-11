import {
  LIVE_CACHE_MS,
  LIVE_IDLE_CACHE_MS,
  LIVE_QUEUE,
  type LiveResponse,
  liveJobId,
  liveStatusSchema,
  type Platform,
  type RiotId,
} from '@towerdive/shared'
import { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { LiveChecker } from './app.ts'

/**
 * Live game checks through the worker (Riot calls are server-side only). A finished job is the cache: its result
 * answers every request for LIVE_CACHE_MS (LIVE_IDLE_CACHE_MS when not in a game) (profile views, page polls), then the next request queues a new check.
 * A fresh full check (live page) also answers a status check (profile button).
 */
export function createLiveQueue(connection: Redis, now = () => Date.now()): LiveChecker {
  const queue = new Queue(LIVE_QUEUE, { connection })
  const drop = (job: { remove(): Promise<unknown> }) => job.remove().catch(() => undefined)
  return {
    async check(platform: Platform, riotId: RiotId, full: boolean): Promise<LiveResponse> {
      for (const f of full ? [true] : [false, true]) {
        const job = await queue.getJob(liveJobId(platform, riotId, f))
        if (!job) continue
        const state = await job.getState()
        const age = job.finishedOn ? now() - job.finishedOn : Infinity
        const fresh = age < LIVE_CACHE_MS
        if (state === 'completed') {
          const live = liveStatusSchema.safeParse(job.returnvalue)
          // "Not in a game" goes stale sooner: the live page re-checks every LIVE_IDLE_CACHE_MS.
          if (live.success && age < (live.data.inGame ? LIVE_CACHE_MS : LIVE_IDLE_CACHE_MS))
            return { state: 'ready', live: live.data }
          if (f === full) await drop(job)
        } else if (state === 'failed') {
          if (f !== full) continue
          if (fresh) return { state: job.failedReason.startsWith('not found') ? 'not_found' : 'failed', live: null }
          await drop(job)
        } else if (f === full) return { state: 'queued', live: null }
      }
      await queue.add(
        'live:check',
        { platform, riotId, full },
        { jobId: liveJobId(platform, riotId, full), removeOnComplete: { age: 300 }, removeOnFail: { age: 300 } },
      )
      return { state: 'queued', live: null }
    },
  }
}
