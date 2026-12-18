import { expect, test } from 'vitest'
import { replacesJob } from './profile-queue.ts'

test('a user refresh replaces a waiting light (live-triggered) job, not a running one', () => {
  expect(replacesJob('waiting', 'recent', true)).toBe(true)
  expect(replacesJob('delayed', 'deep', true)).toBe(true)
  expect(replacesJob('active', 'deep', true)).toBe(false)
})

test('routine jobs: only finished ones are replaced, except by a full refresh', () => {
  expect(replacesJob('waiting', 'deep', false)).toBe(false)
  expect(replacesJob('waiting', 'full', false)).toBe(true)
  expect(replacesJob('active', 'full', false)).toBe(false)
  expect(replacesJob('completed', 'recent', false)).toBe(true)
  expect(replacesJob('failed', 'recent', false)).toBe(true)
})
