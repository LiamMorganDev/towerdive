import {
  type Platform,
  PROFILES_QUEUE,
  profileJobId,
  type RefreshHistory,
  type RefreshState,
  type RiotId,
} from '@towerdive/shared'
import { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { ProfileRefresher } from './app.ts'

/**
 * Does a new request take the place of the player's existing job? Finished ones always; a full refresh, or any user
 * refresh over a light (live-triggered) one, replaces a job that hasn't started; a running one finishes first.
 */
export const replacesJob = (state: string, history: RefreshHistory, oldLight: boolean) =>
  state === 'completed' || state === 'failed' || ((history === 'full' || oldLight) && state !== 'active')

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
        if (!replacesJob(await old.getState(), history, old.data?.light === true)) return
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
