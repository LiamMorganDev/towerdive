import { type Platform, PROFILES_QUEUE, profileJobId, type RefreshState, type RiotId } from '@towerdive/shared'
import { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { ProfileRefresher } from './app.ts'

/** Enqueue / inspect profile refresh jobs. One job id per player dedupes repeat requests. */
export function createProfileQueue(connection: Redis): ProfileRefresher {
  const queue = new Queue(PROFILES_QUEUE, { connection })
  return {
    async status(platform: Platform, riotId: RiotId): Promise<RefreshState> {
      const job = await queue.getJob(profileJobId(platform, riotId))
      if (!job) return 'idle'
      const state = await job.getState()
      if (state === 'failed') return job.failedReason.startsWith('not found') ? 'not_found' : 'failed'
      return state === 'completed' || state === 'unknown' ? 'idle' : 'queued'
    },
    async enqueue(platform, riotId, renew, history = 'recent') {
      const jobId = profileJobId(platform, riotId)
      const old = await queue.getJob(jobId)
      if (old) {
        const state = await old.getState()
        // A full refresh takes the place of a routine one that hasn't started; a running one finishes first.
        const replace = state === 'completed' || state === 'failed' || (history === 'full' && state !== 'active')
        if (!replace) return
        await old.remove()
      }
      await queue.add(
        'profile:refresh',
        { platform, riotId, renew, history },
        {
          jobId,
          attempts: 2,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: true,
          // Kept briefly so the page can show "not found" / "sources down"; then a view may retry.
          removeOnFail: { age: 120 },
        },
      )
    },
  }
}
