import type { Job } from 'bullmq'
import { expect, test } from 'vitest'
import { processJob } from './jobs.ts'

test('noop job completes', async () => {
  expect(await processJob({ name: 'noop' } as Job)).toEqual({ ok: true, name: 'noop' })
})
