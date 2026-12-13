import { queueFilterSchema, queueSchema } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { ordinal, QUEUE_FILTER_ORDER, queueFilterLabel, queueLabel, shortDate } from './format.ts'

test('ordinal', () => {
  expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
    '1st',
    '2nd',
    '3rd',
    '4th',
    '10th',
    '11th',
    '12th',
    '13th',
    '21st',
    '22nd',
  ])
})

test('shortDate reads in UTC', () => {
  expect(shortDate('2026-11-14T23:30:00.000Z')).toBe('14 Nov')
})

test('queueLabel, queueFilterLabel and QUEUE_FILTER_ORDER cover every schema value', () => {
  for (const q of queueSchema.options) expect(queueLabel[q]).toBeTruthy()
  for (const f of queueFilterSchema.options) expect(queueFilterLabel[f]).toBeTruthy()
  expect(QUEUE_FILTER_ORDER).toEqual(queueFilterSchema.options)
})
