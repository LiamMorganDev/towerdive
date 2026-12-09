import { expect, test } from 'vitest'
import { healthSchema } from './index.ts'

test('healthSchema rejects a non-ok status', () => {
  expect(healthSchema.safeParse({ status: 'down', service: 'api' }).success).toBe(false)
})
