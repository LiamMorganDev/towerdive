import type { Job } from 'bullmq'

export const QUEUE = 'facecheck'

// Placeholder processor: proves the worker boots and consumes jobs.
export async function processJob(job: Job): Promise<{ ok: true; name: string }> {
  return { ok: true, name: job.name }
}
